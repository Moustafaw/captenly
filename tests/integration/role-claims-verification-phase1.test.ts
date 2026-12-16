import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

const PNG_1X1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const facilityStore = new Map<string, Record<string, unknown>>();
const claimStore = new Map<string, Record<string, unknown>>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    attachMemberSessionCookie: (res: Response) => res,
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({
      allowed: true,
      remaining: 9,
      retryAfterSec: 60,
      backend: "supabase_rpc",
    }),
    getClientIp: () => "198.51.100.77",
    rateLimitExceededResponse: (retryAfterSec: number) =>
      new Response(JSON.stringify({ ok: false, error: "rate_limited", retryAfterSec }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      }),
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    withPgClient: async () => ({ ok: false, errorCode: "disabled_in_mock_test" }),
  },
});

mockModule("@/lib/server/adminAuditLog", {
  exports: {
    recordAdminAuditEvent: async () => undefined,
  },
});

mockModule("@/lib/server/coachDb", {
  exports: {
    findExistingCoachById: async () => null,
  },
});

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        if (table === "captenly_facilities") {
          return {
            select() {
              const chain = {
                eq() {
                  return chain;
                },
                async limit() {
                  return { data: [], error: null };
                },
              };
              return chain;
            },
            async upsert(row: Record<string, unknown>) {
              facilityStore.set(String(row.id), row);
              return { error: null };
            },
          };
        }
        if (table === "captenly_role_claims") {
          return {
            select() {
              const chain = {
                eq() {
                  return chain;
                },
                order() {
                  return chain;
                },
                async limit() {
                  return { data: [], error: null };
                },
              };
              return chain;
            },
            upsert(row: Record<string, unknown>) {
              claimStore.set(String(row.id), row);
              return {
                select() {
                  return {
                    async limit() {
                      return { data: [row], error: null };
                    },
                  };
                },
              };
            },
          };
        }
        return {};
      },
    }),
  },
});

const roleClaimsRoute = await import("@/app/api/supabase/role-claims/route");
const registerFacilityRoute = await import("@/app/api/supabase/register-facility/route");

describe("Phase 1 verification: front/back coach photos & 4-way entity kinds without law citations", () => {
  beforeEach(() => {
    facilityStore.clear();
    claimStore.clear();
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-VERIF1",
      role: "adult_athlete",
      email: "coach@example.com",
      phone: "01012345678",
    };
  });

  it("rejects coach role-claim when front or back ID photo is missing", async () => {
    const req = new Request("https://captenly.test/api/supabase/role-claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        claimType: "coach",
        applicantNameAr: "كابتن مالك",
        proofDocumentUrl: PNG_1X1,
        proposedPayload: { fullNameAr: "كابتن مالك", titleAr: "مدرب سباحة", bioAr: "تعليم سباحة" },
      }),
    });
    const res = await roleClaimsRoute.POST(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error?: string };
    assert.equal(body.error, "missing_coach_id_photos");
  });

  it("rejects invalid or javascript: proof document URLs", async () => {
    const req = new Request("https://captenly.test/api/supabase/role-claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        claimType: "coach",
        applicantNameAr: "كابتن مالك",
        proofDocumentUrl: "javascript:alert(1)",
        proofBackDocumentUrl: PNG_1X1,
      }),
    });
    const res = await roleClaimsRoute.POST(req);
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error?: string };
    assert.equal(body.error, "invalid_proof_document");
  });

  it("accepts coach verification with front+back photos and zero syndicate/certificate text numbers", async () => {
    const req = new Request("https://captenly.test/api/supabase/role-claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        claimType: "coach",
        applicantNameAr: "كابتن طارق",
        proofDocumentUrl: PNG_1X1,
        proofBackDocumentUrl: PNG_1X1,
        certFrontDocumentUrl: PNG_1X1,
        proposedPayload: {
          fullNameAr: "كابتن طارق",
          titleAr: "مدرب سباحة وإنقاذ",
          bioAr: "خبرة 6 سنوات في تدريب السباحة.",
        },
      }),
    });
    const res = await roleClaimsRoute.POST(req);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      claim: { proposedPayload?: Record<string, unknown> };
    };
    assert.equal(body.ok, true);
    assert.equal(body.claim.proposedPayload?.proofFrontUrl, PNG_1X1);
    assert.equal(body.claim.proposedPayload?.proofBackUrl, PNG_1X1);
    assert.equal(body.claim.proposedPayload?.certFrontUrl, PNG_1X1);
    assert.equal(body.claim.proposedPayload?.syndicateCardRef, undefined);
  });

  it("persists all 4 verificationEntityKind options while keeping proof photos private in claims only", async () => {
    const kinds = [
      { kind: "sports_club", expectedType: "club_pool" },
      { kind: "private_facility", expectedType: "club_pool" },
      { kind: "academy_in_host_club", expectedType: "swimming_academy" },
      { kind: "educational_school", expectedType: "educational_school" },
    ] as const;

    for (let i = 0; i < kinds.length; i++) {
      const item = kinds[i];
      const req = new Request("https://captenly.test/api/supabase/register-facility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nameAr: `منشأة اختبار ${i + 1}`,
          verificationEntityKind: item.kind,
          isAcademyInHostClubs: item.kind === "academy_in_host_club",
          phone: "01055551111",
          proofDocumentUrl: PNG_1X1,
          proofBackDocumentUrl: PNG_1X1,
          locations: [
            {
              city: "القاهرة",
              governorate: "القاهرة",
              district: "المعادي",
              coordinates: { lat: 29.96 + i * 0.01, lng: 31.25 },
            },
          ],
        }),
      });
      const res = await registerFacilityRoute.POST(req);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        ok: boolean;
        facility: Record<string, unknown>;
      };
      assert.equal(body.ok, true);
      assert.equal(body.facility.verificationEntityKind, item.kind);
      assert.equal(body.facility.facilityType, item.expectedType);
      // Security: proof images must NEVER appear on public facility payload
      assert.equal("proofDocumentUrl" in body.facility, false);
      assert.equal("proofFrontUrl" in body.facility, false);
      assert.equal("proofBackUrl" in body.facility, false);
    }

    assert.equal(claimStore.size, 4);
    for (const storedClaim of claimStore.values()) {
      const pp = storedClaim.proposed_payload as Record<string, unknown>;
      assert.equal(pp.proofFrontUrl, PNG_1X1);
      assert.equal(pp.proofBackUrl, PNG_1X1);
    }
  });
});
