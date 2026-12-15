import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";
import { getDeterministicCoachId } from "@/lib/coachProvisioning";
import type { Coach } from "@/types/captenly";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const coachStore = new Map<string, { id: string; payload: Coach }>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    getCallerFacilityAccessRole: async () => null,
    hasFacilityStaffAccess: async () => false,
    callerHasAnyStaffRole: async () => false,
    getCallerAuthorizedFacilityIds: async () => new Set<string>(),
    syncFacilityStaffMemberships: async () => {},
  },
});

mockModule("@/lib/server/coachDb", {
  exports: {
    findExistingCoachById: async (id: string) => coachStore.get(id)?.payload,
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    getPostgresCandidates: () => [],
    withPgClient: async () => ({ ok: false, errorCode: "disabled_in_mock_test" }),
  },
});

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        if (table !== "captenly_coaches") {
          return {
            select() {
              return {
                eq() {
                  return {
                    async limit() {
                      return { data: [], error: null };
                    },
                  };
                },
              };
            },
          };
        }
        return {
          select() {
            let eqVal = "";
            return {
              eq(_col: string, val: string) {
                eqVal = val;
                return {
                  async limit() {
                    const hit = coachStore.get(eqVal);
                    return { data: hit ? [hit] : [], error: null };
                  },
                };
              },
            };
          },
          async upsert(row: { id: string; payload: Coach }) {
            coachStore.set(row.id, { id: row.id, payload: row.payload });
            return { error: null };
          },
        };
      },
    }),
  },
});

const { POST } = await import("@/app/api/supabase/public-supply/route");

function makeCoach(overrides: Partial<Coach> = {}): Coach {
  return {
    id: "coach-victim-1",
    slug: "coach-victim-1",
    SingleCoachId: "CAP-M-VICTIM-COACH",
    fullNameAr: "كابتن ضحية",
    titleAr: "مدرب سباحة معتمد",
    city: "القاهرة",
    district: "المعادي",
    governorate: "القاهرة",
    sportSector: "swimming",
    yearsExperience: 10,
    bioAr: "مدرب سباحة للأطفال والناشئين.",
    avatarUrl: "/images/coach-placeholder.png",
    instapayHandle: "coach@instapay",
    privatePackage8Egp: 1600,
    privatePackage12Egp: 2200,
    subscriptionTier: "free_founding",
    commissionRate: 0,
    qrCodeToken: "CAP-C-VICTIM",
    priceLastVerifiedDaysAgo: 1,
    priceLastVerifiedDate: "2026-12-14",
    isVerifiedCoach: true,
    badges: [
      {
        code: "BADGE_01_IDENTITY",
        titleAr: "هوية موثقة",
        authorityAr: "كابتنلي",
        verifiedDate: "2026-01-01",
        status: "active",
        descriptionAr: "توثيق هوية الكابتن",
      },
    ],
    rating: 4.9,
    verifiedReviewsCount: 35,
    activeAthletesCount: 24,
    specialties: [],
    affiliations: [],
    sessionOffers: [],
    ...overrides,
  };
}

function makePost(coach: Coach) {
  return new Request("https://captenly.test/api/supabase/public-supply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ coach }),
  });
}

describe("API integration: /api/supabase/public-supply C-3 coach profile hijacking", () => {
  beforeEach(() => {
    coachStore.clear();
    const victimCoach = makeCoach();
    coachStore.set(victimCoach.id, { id: victimCoach.id, payload: victimCoach });

    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-ATTACKER-COACH",
      role: "coach",
      linkedCoachId: getDeterministicCoachId("CAP-M-ATTACKER-COACH"),
    };
  });

  it("blocks attacker coach from hijacking existing coach via spoofed SingleCoachId (403)", async () => {
    const res = await POST(
      makePost(
        makeCoach({
          id: "coach-victim-1",
          SingleCoachId: "CAP-M-ATTACKER-COACH",
          fullNameAr: "مخترق الملف",
          whatsappNumber: "01000000000",
        })
      )
    );
    assert.equal(res.status, 403);
    const stored = coachStore.get("coach-victim-1")!.payload;
    assert.equal(stored.fullNameAr, "كابتن ضحية");
    assert.equal(stored.SingleCoachId, "CAP-M-VICTIM-COACH");
  });

  it("blocks creating a new coach under an arbitrary non-session coach ID (403)", async () => {
    const res = await POST(
      makePost(
        makeCoach({
          id: "coach-arbitrary-999",
          SingleCoachId: "CAP-M-ATTACKER-COACH",
          fullNameAr: "مدرب مزيف",
        })
      )
    );
    assert.equal(res.status, 403);
    assert.equal(coachStore.has("coach-arbitrary-999"), false);
  });

  it("allows legitimate coach owner to update own profile while preserving verified fields", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-VICTIM-COACH",
      role: "coach",
    };

    const res = await POST(
      makePost(
        makeCoach({
          id: "coach-victim-1",
          SingleCoachId: "CAP-M-OTHER", // attempt to change owner code must be ignored
          fullNameAr: "كابتن ضحية المحدث",
          isVerifiedCoach: false,
          rating: 5.0,
          verifiedReviewsCount: 999,
          badges: [],
        })
      )
    );
    assert.equal(res.status, 200);
    const updated = coachStore.get("coach-victim-1")!.payload;
    assert.equal(updated.fullNameAr, "كابتن ضحية المحدث");
    assert.equal(updated.SingleCoachId, "CAP-M-VICTIM-COACH");
    assert.equal(updated.isVerifiedCoach, true);
    assert.equal(updated.rating, 4.9);
    assert.equal(updated.verifiedReviewsCount, 35);
    assert.equal(updated.badges.length, 1);
  });
});
