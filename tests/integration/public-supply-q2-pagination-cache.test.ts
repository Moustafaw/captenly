import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
let lastSelectedFacilityCols = "";
let lastRangeArgs: [number, number] | null = null;

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    getCallerFacilityAccessRole: async () => null,
    hasFacilityStaffAccess: async () => false,
    getCallerAuthorizedFacilityIds: async () => new Set<string>(),
    syncFacilityStaffMemberships: async () => {},
  },
});

mockModule("@/lib/server/coachDb", {
  exports: { findExistingCoachById: async () => undefined },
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
        return {
          select(cols: string) {
            if (table === "captenly_facilities") lastSelectedFacilityCols = cols;
            const chain: Record<string, unknown> = {
              neq() { return chain; },
              order() { return chain; },
              limit() { return chain; },
              range(from: number, to: number) {
                if (table === "captenly_facilities") lastRangeArgs = [from, to];
                return chain;
              },
              then(res: (v: { data: unknown[]; error: null }) => unknown) {
                return Promise.resolve({ data: [], error: null }).then(res);
              },
            };
            return chain;
          },
        };
      },
    }),
  },
});

const { GET } = await import("@/app/api/supabase/public-supply/route");

describe("API integration: /api/supabase/public-supply Q-2 projection, pagination & caching", () => {
  beforeEach(() => {
    lastSelectedFacilityCols = "";
    lastRangeArgs = null;
  });

  it("uses explicit column projection, clamps limit/offset pagination, and sets public cache headers for guests", async () => {
    currentCaller = { authenticated: false, isAdmin: false };
    const res = await GET(new Request("https://captenly.test/api/supabase/public-supply?limit=25&offset=10"));
    assert.equal(res.status, 200);
    assert.equal(lastSelectedFacilityCols.includes("*"), false);
    assert.deepEqual(lastRangeArgs, [10, 34]);
    assert.ok((res.headers.get("cache-control") || "").includes("public"));
    assert.equal(res.headers.get("vary"), "Cookie");

    const body = (await res.json()) as { pagination?: { limit: number; offset: number } };
    assert.deepEqual(body.pagination, { limit: 25, offset: 10 });
  });

  it("switches to no-store cache headers for authenticated callers", async () => {
    currentCaller = { authenticated: true, isAdmin: false, memberCode: "CAP-M-USER" };
    const res = await GET(new Request("https://captenly.test/api/supabase/public-supply?limit=999"));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(res.headers.get("vary"), "Cookie");
    const body = (await res.json()) as { pagination?: { limit: number; offset: number } };
    assert.deepEqual(body.pagination, { limit: 100, offset: 0 });
  });
});
