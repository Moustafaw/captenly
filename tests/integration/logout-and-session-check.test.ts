import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
let bumpCalls: string[] = [];

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/auth", {
  exports: {
    getAuthInstance: () => null,
  },
});

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => null,
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    withPgClient: async () => ({ ok: false, errorCode: "disabled_in_mock_test" }),
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({
      allowed: true,
      remaining: 10,
      retryAfterSec: 60,
      backend: "supabase_rpc",
    }),
    getClientIp: () => "198.51.100.55",
    rateLimitExceededResponse: () => new Response("rate_limited", { status: 429 }),
  },
});

const realMemberSession = await import("@/lib/memberSession");

mockModule("@/lib/memberSession", {
  exports: {
    ...realMemberSession,
    getServerCaller: async () => currentCaller,
    bumpMemberSessionVersion: async (memberCode: string) => {
      bumpCalls.push(memberCode);
      return 2;
    },
  },
});

const { GET, POST } = await import("@/app/api/auth/member-auth/route");

function getSetCookieHeaders(headers: Headers): string[] {
  const withHelper = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withHelper.getSetCookie === "function") {
    return withHelper.getSetCookie();
  }
  const combined = headers.get("set-cookie") || "";
  return combined ? [combined] : [];
}

describe("/api/auth/member-auth — GET session status & 1-click full cookie clear logout", () => {
  beforeEach(() => {
    currentCaller = { authenticated: false, isAdmin: false };
    bumpCalls = [];
  });

  it("GET returns authenticated=false with Cache-Control: no-store for guest", async () => {
    const res = await GET();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const json = (await res.json()) as { ok: boolean; authenticated: boolean; memberCode: string | null };
    assert.equal(json.ok, true);
    assert.equal(json.authenticated, false);
    assert.equal(json.memberCode, null);
  });

  it("GET returns memberCode when authenticated", async () => {
    currentCaller = { authenticated: true, isAdmin: false, memberCode: "CAP-M-2026" };
    const res = await GET();
    assert.equal(res.status, 200);
    const json = (await res.json()) as { ok: boolean; authenticated: boolean; memberCode: string | null };
    assert.equal(json.authenticated, true);
    assert.equal(json.memberCode, "CAP-M-2026");
  });

  it("POST logout bumps session version and clears member + all NextAuth cookies", async () => {
    currentCaller = { authenticated: true, isAdmin: false, memberCode: "CAP-M-2026" };
    const req = new Request("https://captenly.vercel.app/api/auth/member-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    const res = await POST(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as { ok: boolean };
    assert.equal(json.ok, true);
    assert.deepEqual(bumpCalls, ["CAP-M-2026"]);

    const cookiesJoined = getSetCookieHeaders(res.headers).join("\n");
    assert.match(cookiesJoined, /captenly_member_session=;/);
    assert.match(cookiesJoined, /authjs\.session-token=;/);
    assert.match(cookiesJoined, /__Secure-authjs\.session-token=;/);
    assert.match(cookiesJoined, /next-auth\.session-token=;/);
    assert.match(cookiesJoined, /__Secure-next-auth\.session-token=;/);
  });
});
