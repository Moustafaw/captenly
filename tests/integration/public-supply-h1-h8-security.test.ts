import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { FacilityAccessRole } from "@/lib/facilityPermissions";
import type { ServerCallerContext } from "@/lib/memberSession";
import type { Coach, Facility } from "@/types/captenly";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
let currentAccessRole: FacilityAccessRole | null = null;
const facilityStore = new Map<string, Record<string, unknown>>();
const coachStore = new Map<string, Record<string, unknown>>();
const articleStore = new Map<string, Record<string, unknown>>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    getCallerFacilityAccessRole: async () => currentAccessRole,
    hasFacilityStaffAccess: async () => currentAccessRole === "owner" || currentAccessRole === "general_staff",
    getCallerAuthorizedFacilityIds: async () => new Set<string>(),
    syncFacilityStaffMemberships: async () => {},
  },
});

mockModule("@/lib/server/coachDb", {
  exports: {
    findExistingCoachById: async (id: string) =>
      (coachStore.get(id)?.payload as Coach | undefined) || undefined,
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
        const store =
          table === "captenly_facilities"
            ? facilityStore
            : table === "captenly_coaches"
              ? coachStore
              : articleStore;
        return {
          select() {
            let eqVal = "";
            let neqCol = "";
            let neqVal = "";
            const chain = {
              eq(_col: string, val: string) {
                eqVal = val;
                return chain;
              },
              neq(col: string, val: string) {
                neqCol = col;
                neqVal = val;
                return chain;
              },
              order() {
                return chain;
              },
              limit() {
                return chain;
              },
              then(
                onFulfilled: (v: { data: Record<string, unknown>[]; error: null }) => unknown,
                onRejected?: (r: unknown) => unknown
              ) {
                let rows = Array.from(store.values());
                if (eqVal) {
                  rows = rows.filter((r) => String(r.id) === eqVal);
                }
                if (neqCol) {
                  rows = rows.filter((r) => String(r[neqCol]) !== neqVal);
                }
                return Promise.resolve({ data: rows, error: null }).then(onFulfilled, onRejected);
              },
            };
            return chain;
          },
          async upsert(row: Record<string, unknown>) {
            store.set(String(row.id), row);
            return { error: null };
          },
        };
      },
    }),
  },
});

const { GET, POST } = await import("@/app/api/supabase/public-supply/route");

function makeFacility(overrides: Partial<Facility> = {}): Facility {
  return {
    id: "fac-verified-1",
    slug: "fac-verified-1",
    ownerMemberCode: "CAP-M-OWNER",
    nameAr: "أكاديمية النيل",
    nameEn: "Nile Academy",
    facilityType: "swimming_academy",
    sportSector: "swimming",
    governorate: "القاهرة",
    city: "القاهرة",
    district: "المعادي",
    addressAr: "شارع 9 المعادي",
    coordinates: { lat: 29.96, lng: 31.25 },
    whatsappNumber: "201011111111",
    instapayHandle: "nile@instapay",
    vodafoneCashNumber: "01011111111",
    supplyStatus: "verified_active",
    subscriptionTier: "free_founding",
    isSponsored: false,
    priceLastVerifiedDaysAgo: 1,
    priceLastVerifiedDate: "2026-12-14",
    avgReplyMinutes: 10,
    completenessScore: 95,
    rating: 4.7,
    reviewsCount: 18,
    heroImage: "/screens/20b781f698f9.jpg",
    badges: [],
    specialtiesAr: ["تعليم السباحة"],
    pricePackages: [],
    staffMembers: [
      {
        id: "st-1",
        facilityId: "fac-verified-1",
        facilityNameAr: "أكاديمية النيل",
        fullNameAr: "موظف عام",
        role: "general_staff",
        roleTitleAr: "مدير عمليات",
        hasAccount: true,
        linkedMemberCode: "CAP-M-STAFF",
        phone: "01022222222",
        assignedDateAr: "اليوم",
        isActive: true,
        invitationStatus: "accepted",
      },
    ],
    affiliatedCoachIds: [],
    monthlyMetrics: {
      profileViews: 10,
      comparisonAppearances: 5,
      verifiedWhatsappLeads: 2,
      activeSessionLedgers: 3,
    },
    ...overrides,
  };
}

describe("API integration: /api/supabase/public-supply H-1 allowlists, H-8 DTOs & H-2 article gating", () => {
  beforeEach(() => {
    facilityStore.clear();
    coachStore.clear();
    articleStore.clear();
    currentCaller = { authenticated: false, isAdmin: false };
    currentAccessRole = null;

    const fac1 = makeFacility();
    facilityStore.set(fac1.id, {
      id: fac1.id,
      slug: fac1.slug,
      name_ar: fac1.nameAr,
      name_en: fac1.nameEn,
      sport_sector: "swimming",
      supply_status: "verified_claimed",
      city: fac1.city,
      district: fac1.district,
      governorate: fac1.governorate,
      address_ar: fac1.addressAr,
      lat: 29.96,
      lng: 31.25,
      rating: 4.7,
      reviews_count: 18,
      whatsapp_phone: "201011111111",
      payload: { ...fac1, secretInternalNote: "SHOULD_NEVER_LEAK" },
    });

    const facPending = makeFacility({
      id: "fac-pending-1",
      slug: "fac-pending-1",
      nameAr: "منشأة قيد المراجعة",
      supplyStatus: "self_listed_pending",
      whatsappNumber: "201099999999",
    });
    facilityStore.set(facPending.id, {
      id: facPending.id,
      slug: facPending.slug,
      name_ar: facPending.nameAr,
      name_en: facPending.nameEn,
      sport_sector: "swimming",
      supply_status: "self_listed_pending",
      city: facPending.city,
      district: facPending.district,
      governorate: facPending.governorate,
      address_ar: facPending.addressAr,
      lat: 29.96,
      lng: 31.25,
      rating: 0,
      reviews_count: 0,
      whatsapp_phone: "201099999999",
      payload: facPending,
    });

    coachStore.set("coach-verified", {
      id: "coach-verified",
      slug: "coach-verified",
      full_name_ar: "كابتن موثق",
      city: "القاهرة",
      sport_sector: "swimming",
      rating: 4.9,
      reviews_count: 20,
      payload: {
        id: "coach-verified",
        slug: "coach-verified",
        SingleCoachId: "CAP-M-COACH-V",
        fullNameAr: "كابتن موثق",
        titleAr: "مدرب",
        sportSector: "swimming",
        governorate: "القاهرة",
        city: "القاهرة",
        district: "المعادي",
        yearsExperience: 8,
        bioAr: "نبذة",
        avatarUrl: "",
        whatsappNumber: "201033333333",
        instapayHandle: "coachv@instapay",
        privatePackage8Egp: 1500,
        privatePackage12Egp: 2100,
        subscriptionTier: "free_founding",
        commissionRate: 0,
        qrCodeToken: "CAP-C-SECRET",
        priceLastVerifiedDaysAgo: 0,
        priceLastVerifiedDate: "2026-12-14",
        rating: 4.9,
        verifiedReviewsCount: 20,
        activeAthletesCount: 10,
        isVerifiedCoach: true,
        badges: [],
        specialties: [],
        affiliations: [],
        internalLeakKey: "COACH_SECRET_LEAK",
      },
    });

    coachStore.set("coach-unverified", {
      id: "coach-unverified",
      slug: "coach-unverified",
      full_name_ar: "كابتن غير موثق",
      city: "القاهرة",
      sport_sector: "swimming",
      rating: 0,
      reviews_count: 0,
      payload: {
        id: "coach-unverified",
        slug: "coach-unverified",
        SingleCoachId: "CAP-M-COACH-U",
        fullNameAr: "كابتن غير موثق",
        titleAr: "مدرب",
        sportSector: "swimming",
        governorate: "القاهرة",
        city: "القاهرة",
        district: "المعادي",
        yearsExperience: 1,
        bioAr: "نبذة",
        avatarUrl: "",
        whatsappNumber: "201044444444",
        instapayHandle: "coachu@instapay",
        privatePackage8Egp: 1000,
        privatePackage12Egp: 1400,
        subscriptionTier: "free_founding",
        commissionRate: 0,
        qrCodeToken: "CAP-C-UNVERIFIED",
        priceLastVerifiedDaysAgo: 0,
        priceLastVerifiedDate: "2026-12-14",
        rating: 0,
        verifiedReviewsCount: 0,
        activeAthletesCount: 0,
        isVerifiedCoach: false,
        badges: [],
        specialties: [],
        affiliations: [],
      },
    });

    articleStore.set("art-pub", {
      id: "art-pub",
      payload: { id: "art-pub", titleAr: "مقال منشور", status: "published" },
    });
    articleStore.set("art-draft", {
      id: "art-draft",
      payload: { id: "art-draft", titleAr: "مسودة سرية", status: "draft", authorEntityId: "coach-verified" },
    });
  });

  it("blocks general_staff from escalating to ownerMemberCode, modifying payment handles, or faking ratings (H-1)", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-STAFF",
      role: "adult_athlete",
    };
    currentAccessRole = "general_staff";

    const res = await POST(
      new Request("https://captenly.test/api/supabase/public-supply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facility: makeFacility({
            ownerMemberCode: "CAP-M-STAFF",
            instapayHandle: "attacker@instapay",
            vodafoneCashNumber: "01000000000",
            rating: 5.0,
            reviewsCount: 9999,
            nameAr: "أكاديمية النيل المحدثة",
          }),
        }),
      })
    );
    assert.equal(res.status, 200);
    const saved = facilityStore.get("fac-verified-1")!;
    const savedPayload = saved.payload as Facility;
    assert.equal(savedPayload.nameAr, "أكاديمية النيل المحدثة");
    assert.equal(savedPayload.ownerMemberCode, "CAP-M-OWNER");
    assert.equal(savedPayload.instapayHandle, "nile@instapay");
    assert.equal(savedPayload.vodafoneCashNumber, "01011111111");
    assert.equal(saved.rating, 4.7);
    assert.equal(saved.reviews_count, 18);
  });

  it("filters pending facilities, drafts, payment details, unverified WhatsApp, and extra payload keys for guests (H-8)", async () => {
    const guestRes = await GET(new Request("https://captenly.test/api/supabase/public-supply"));
    assert.equal(guestRes.status, 200);
    const guestBody = (await guestRes.json()) as {
      facilities: Array<Facility & Record<string, unknown>>;
      coaches: Array<Coach & Record<string, unknown>>;
      articles: Array<{ id: string }>;
    };

    // Pending facility excluded for public guest
    assert.equal(guestBody.facilities.length, 1);
    assert.equal(guestBody.facilities[0].id, "fac-verified-1");
    assert.equal(guestBody.facilities[0].secretInternalNote, undefined);
    assert.equal(guestBody.facilities[0].instapayHandle, "");
    assert.equal(guestBody.facilities[0].vodafoneCashNumber, "");
    assert.equal(guestBody.facilities[0].whatsappNumber, "201011111111");

    // Coaches: verified exposes whatsapp, unverified hides whatsapp; neither leaks payment/internal keys/SingleCoachId
    const vCoach = guestBody.coaches.find((c) => c.id === "coach-verified")!;
    const uCoach = guestBody.coaches.find((c) => c.id === "coach-unverified")!;
    assert.equal(vCoach.whatsappNumber, "201033333333");
    assert.equal(uCoach.whatsappNumber, undefined);
    assert.equal(vCoach.instapayHandle, "");
    assert.equal(vCoach.SingleCoachId, "");
    assert.equal(vCoach.internalLeakKey, undefined);

    // Draft article excluded for guests
    assert.deepEqual(
      guestBody.articles.map((a) => a.id),
      ["art-pub"]
    );

    // Authenticated member receives instapayHandle/vodafoneCashNumber for verified entities
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-MEMBER",
      role: "adult_athlete",
    };
    const authRes = await GET(new Request("https://captenly.test/api/supabase/public-supply"));
    const authBody = (await authRes.json()) as {
      facilities: Facility[];
      coaches: Coach[];
    };
    assert.equal(authBody.facilities[0].instapayHandle, "nile@instapay");
    assert.equal(authBody.facilities[0].vodafoneCashNumber, "01011111111");
  });

  it("blocks unverified self-registered coach from publishing articles (H-2)", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-COACH-U",
      role: "coach",
      linkedCoachId: "coach-unverified",
    };

    const res = await POST(
      new Request("https://captenly.test/api/supabase/public-supply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article: {
            id: "art-spam",
            titleAr: "مقال ترويجي",
            authorEntityId: "coach-unverified",
          },
        }),
      })
    );
    assert.equal(res.status, 403);
    assert.equal(articleStore.has("art-spam"), false);
  });
});
