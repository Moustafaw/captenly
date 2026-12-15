import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
let authorizedFacilities = new Set<string>();
const ledgers: Array<{ facility_id: string; coach_id: string; member_code: string }> = [];
const insertedNotifications: Array<Record<string, unknown>> = [];

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    getCallerAuthorizedFacilityIds: async () => new Set(authorizedFacilities),
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({
      allowed: true,
      remaining: 29,
      retryAfterSec: 300,
      backend: "supabase_rpc",
    }),
    getClientIp: () => "127.0.0.1",
    rateLimitExceededResponse: () => new Response(null, { status: 429 }),
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    withPgClient: async () => ({ ok: false, errorCode: "disabled_in_mock_test" }),
  },
});

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        if (table === "captenly_notifications") {
          return {
            async insert(row: Record<string, unknown>) {
              insertedNotifications.push(row);
              return { error: null };
            },
          };
        }
        if (table === "captenly_session_ledgers") {
          return {
            select() {
              let eqCode = "";
              const chain = {
                eq(_col: string, val: string) {
                  eqCode = val;
                  return chain;
                },
                async limit() {
                  return {
                    data: ledgers.filter((l) => l.member_code.toUpperCase() === eqCode.toUpperCase()),
                    error: null,
                  };
                },
              };
              return chain;
            },
          };
        }
        return {
          select() {
            const chain = {
              eq() {
                return chain;
              },
              in() {
                return chain;
              },
              async limit() {
                return { data: [], error: null };
              },
            };
            return chain;
          },
        };
      },
    }),
  },
});

const { POST } = await import("@/app/api/supabase/notifications/route");

function makePost(body: unknown) {
  return new Request("https://captenly.test/api/supabase/notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/supabase/notifications H-2 relationship gating", () => {
  beforeEach(() => {
    ledgers.length = 0;
    insertedNotifications.length = 0;
    authorizedFacilities = new Set();
    ledgers.push({
      facility_id: "fac-1",
      coach_id: "coach-legit",
      member_code: "CAP-M-SWIMMER-1",
    });
  });

  it("blocks self-registered coach or unrelated facility from spamming an unlinked member (403)", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-SELF-COACH",
      role: "coach",
      linkedCoachId: "coach-attacker",
    };

    const res = await POST(
      makePost({
        memberCode: "CAP-M-VICTIM",
        titleAr: "رسالة تصيد",
        messageAr: "ادخل على الرابط",
      })
    );
    assert.equal(res.status, 403);
    assert.equal((await res.json()).reason, "forbidden_no_relationship");
    assert.equal(insertedNotifications.length, 0);
  });

  it("allows coach/facility with active ledger relationship and allows self/admin notifications (200)", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-LEGIT-COACH",
      role: "coach",
      linkedCoachId: "coach-legit",
    };
    const coachRes = await POST(
      makePost({
        memberCode: "CAP-M-SWIMMER-1",
        titleAr: "تذكير حصة",
        messageAr: "موعد التدريب غداً",
      })
    );
    assert.equal(coachRes.status, 200);
    assert.equal(insertedNotifications.length, 1);

    // Self-notification
    const selfRes = await POST(
      makePost({
        memberCode: "CAP-M-LEGIT-COACH",
        titleAr: "تنبيه شخصي",
      })
    );
    assert.equal(selfRes.status, 200);
    assert.equal(insertedNotifications.length, 2);
  });
});
