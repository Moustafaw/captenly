import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const facilityStore = new Map<string, Record<string, unknown>>();
const claimStore = new Map<string, Record<string, unknown>>();
const profileUpdates: Array<Record<string, unknown>> = [];
const attachedCookies: Array<Record<string, unknown>> = [];
const rateCounters = new Map<string, number>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    attachMemberSessionCookie: (res: Response, payload: Record<string, unknown>) => {
      attachedCookies.push(payload);
      return res;
    },
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async (opts: { bucket: string; identifier: string; limit: number; windowSec: number }) => {
      const k = `${opts.bucket}:${opts.identifier}`;
      const next = (rateCounters.get(k) || 0) + 1;
      rateCounters.set(k, next);
      return {
        allowed: next <= opts.limit,
        remaining: Math.max(0, opts.limit - next),
        retryAfterSec: opts.windowSec,
        backend: "supabase_rpc",
      };
    },
    getClientIp: () => "198.51.100.55",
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

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        if (table === "captenly_facilities") {
          return {
            select() {
              let eqCol = "";
              let eqVal = "";
              const chain = {
                eq(col: string, val: string) {
                  eqCol = col;
                  eqVal = val;
                  return chain;
                },
                async limit() {
                  const rows = Array.from(facilityStore.values()).filter((r) => {
                    if (!eqCol) return true;
                    return String(r[eqCol] || "").toLowerCase() === eqVal.toLowerCase();
                  });
                  return { data: rows, error: null };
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
        if (table === "captenly_profiles") {
          return {
            update(patch: Record<string, unknown>) {
              profileUpdates.push(patch);
              return {
                async eq() {
                  return { error: null };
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

const { POST } = await import("@/app/api/supabase/register-facility/route");

function makePost(overrides: Record<string, unknown> = {}) {
  return new Request("https://captenly.test/api/supabase/register-facility", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nameAr: "أكاديمية الدلتا للسباحة",
      phone: "01055555555",
      locations: [
        {
          city: "طنطا",
          governorate: "الغربية",
          district: "شارع البحر",
          coordinates: { lat: 30.7865, lng: 31.0004 },
          googlePlaceId: "place-delta-1",
        },
      ],
      ...overrides,
    }),
  });
}

describe("API integration: /api/supabase/register-facility H-6 pending approval, duplicate & rate-limit", () => {
  beforeEach(() => {
    facilityStore.clear();
    claimStore.clear();
    profileUpdates.length = 0;
    attachedCookies.length = 0;
    rateCounters.clear();
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-NEWUSER",
      role: "adult_athlete",
      email: "owner@example.com",
    };
  });

  it("creates facility as self_listed_pending without promoting user or attaching elevated cookie (H-6)", async () => {
    const res = await POST(makePost());
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      pendingApproval: boolean;
      role: string;
      facility: { id: string; supplyStatus: string };
      optionalClaim: { status: string; claimType: string } | null;
    };
    assert.equal(body.ok, true);
    assert.equal(body.pendingApproval, true);
    assert.equal(body.role, "adult_athlete");
    assert.equal(body.facility.supplyStatus, "self_listed_pending");
    assert.equal(body.optionalClaim?.status, "pending_review");
    assert.equal(body.optionalClaim?.claimType, "facility");

    const dbFac = facilityStore.get(body.facility.id)!;
    assert.equal(dbFac.supply_status, "self_listed_pending");
    assert.equal(claimStore.size, 1);
    assert.equal(profileUpdates.length, 0);
    assert.equal(attachedCookies.length, 0);
  });

  it("blocks duplicate facility submissions (409) and enforces rate limit (429)", async () => {
    const first = await POST(makePost());
    assert.equal(first.status, 200);

    // Same name/city -> 409 duplicate_facility
    const dup = await POST(makePost());
    assert.equal(dup.status, 409);
    assert.equal((await dup.json()).error, "duplicate_facility");

    // Rate limit (limit=3 per hour): first (1) + dup (2) + second (3), then third (4) returns 429
    const second = await POST(makePost({ nameAr: "أكاديمية 2", locations: [{ city: "المنصورة", coordinates: { lat: 31.04, lng: 31.37 } }] }));
    assert.equal(second.status, 200);
    const third = await POST(makePost({ nameAr: "أكاديمية 3", locations: [{ city: "الإسكندرية", coordinates: { lat: 31.2, lng: 29.9 } }] }));
    assert.equal(third.status, 429);
  });
});
