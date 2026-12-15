import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import workAsyncStorageMod from "next/dist/server/app-render/work-async-storage.external.js";
import workUnitAsyncStorageMod from "next/dist/server/app-render/work-unit-async-storage.external.js";

const { workAsyncStorage } = workAsyncStorageMod;
const { workUnitAsyncStorage } = workUnitAsyncStorageMod;

interface StoredProfile {
  member_code: string;
  role: string;
  email: string;
  phone?: string;
  session_version: number;
  social_links: Record<string, unknown>;
}

const profileStore = new Map<string, StoredProfile>();
const membershipStore: Array<{
  facility_id: string;
  member_code: string;
  role: string;
  invitation_status: string;
  is_active: boolean;
}> = [];
const legacyFacilitiesStore: Array<{ id: string; payload: Record<string, unknown> }> = [];
let simulateDbError = false;
let simulateNoDb = false;
let simulateMembershipTableMissing = false;
let mockGoogleEmail: string | null = null;

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/auth", {
  exports: {
    getAuthInstance: () =>
      mockGoogleEmail ? { auth: async () => ({ user: { email: mockGoogleEmail } }) } : null,
  },
});

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => {
      if (simulateNoDb) return null;
      return {
        from(table: string) {
          if (table === "captenly_facility_staff_memberships") {
            return {
              select() {
                let eqCode = "";
                const chain: Record<string, unknown> = {
                  eq(_col: string, val: string) {
                    eqCode = val.toUpperCase();
                    return chain;
                  },
                  then(res: (v: { data: typeof membershipStore | null; error: { code: string } | null }) => unknown) {
                    if (simulateMembershipTableMissing) {
                      return Promise.resolve({ data: null, error: { code: "42P01" } }).then(res);
                    }
                    const rows = membershipStore.filter((m) => m.member_code.toUpperCase() === eqCode);
                    return Promise.resolve({ data: rows, error: null }).then(res);
                  },
                };
                return chain;
              },
            };
          }
          if (table === "captenly_facilities") {
            return {
              select() {
                const chain: Record<string, unknown> = {
                  limit() { return chain; },
                  then(res: (v: { data: typeof legacyFacilitiesStore; error: null }) => unknown) {
                    return Promise.resolve({ data: legacyFacilitiesStore, error: null }).then(res);
                  },
                };
                return chain;
              },
            };
          }
          return {
            select() {
              let eqVal = "";
              let eqCol = "";
              const chain: Record<string, unknown> = {
                limit() { return chain; },
                eq(col: string, val: string) {
                  eqCol = col;
                  eqVal = val;
                  return chain;
                },
                then(res: (v: { data: StoredProfile[] | null; error: { code: string } | null }) => unknown) {
                  if (simulateDbError) {
                    return Promise.resolve({ data: null, error: { code: "ECONNRESET" } }).then(res);
                  }
                  const found = Array.from(profileStore.values()).filter((r) =>
                    eqCol === "email"
                      ? r.email.toLowerCase() === eqVal.toLowerCase()
                      : r.member_code.toUpperCase() === eqVal.toUpperCase()
                  );
                  return Promise.resolve({ data: found, error: null }).then(res);
                },
              };
              return chain;
            },
            update(patch: Partial<StoredProfile>) {
              let eqVal = "";
              return {
                eq(_col: string, val: string) {
                  eqVal = val.toUpperCase();
                  const existing = profileStore.get(eqVal);
                  if (existing) {
                    profileStore.set(eqVal, { ...existing, ...patch });
                  }
                  return Promise.resolve({ error: null });
                },
              };
            },
          };
        },
      };
    },
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    withPgClient: async () => ({ ok: false, errorCode: "db_not_configured" }),
  },
});

const {
  buildMemberSessionCookieValue,
  bumpMemberSessionVersion,
  callerHasAnyStaffRole,
  getCallerAuthorizedFacilityIds,
  getServerCaller,
  MEMBER_COOKIE_NAME,
} = await import("@/lib/memberSession");

function runWithCookie<T>(cookieValue: string, fn: () => Promise<T>): Promise<T> {
  const headers = new Headers({ cookie: `${MEMBER_COOKIE_NAME}=${cookieValue}` });
  const reqCookies = new NextRequest("https://captenly.test/api/test", { headers }).cookies;
  const workStore = { route: "/api/test", forceStatic: false, dynamicShouldError: false } as unknown as Parameters<typeof workAsyncStorage.run>[0];
  const workUnitStore = {
    type: "request",
    phase: "render",
    cookies: reqCookies,
    mutableCookies: reqCookies,
    userspaceMutableCookies: reqCookies,
    headers,
    implicitTags: { tags: [], expirable: false },
  } as unknown as Parameters<typeof workUnitAsyncStorage.run>[0];

  return workAsyncStorage.run(workStore, () => workUnitAsyncStorage.run(workUnitStore, fn));
}

describe("session-h4: DB-authoritative claims, sessionVersion revocation & fail-closed DB checks", () => {
  const origSecret = process.env.AUTH_SECRET;
  const origEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.AUTH_SECRET = "test-phase3-session-secret-min-32-chars!";
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    profileStore.clear();
    simulateDbError = false;
    simulateNoDb = false;
    mockGoogleEmail = null;
    profileStore.set("CAP-M-USER1", {
      member_code: "CAP-M-USER1",
      role: "adult_athlete",
      email: "user1@example.com",
      session_version: 2,
      social_links: {},
    });
  });

  afterEach(() => {
    if (origSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = origSecret;
    (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
  });

  it("reads authoritative role from DB instead of stale cookie and revokes session when session_version bumps", async () => {
    // Attacker holds a cookie claiming elevated linkedFacilityId & role, signed at sv=2
    const token = buildMemberSessionCookieValue({
      memberCode: "CAP-M-USER1",
      role: "facility_manager",
      sv: 2,
      linkedFacilityId: "fac-stale",
    });

    const caller = await runWithCookie(token, () => getServerCaller());
    assert.equal(caller.authenticated, true);
    assert.equal(caller.role, "adult_athlete");
    assert.equal(caller.linkedFacilityId, undefined);

    // Logout / password reset bumps session_version -> old cookie (sv=2) is immediately rejected
    const nextSv = await bumpMemberSessionVersion("CAP-M-USER1");
    assert.equal(nextSv, 3);
    const revokedCaller = await runWithCookie(token, () => getServerCaller());
    assert.equal(revokedCaller.authenticated, false);
  });

  it("fails closed when profile is deleted or DB errors/unconfigured in production", async () => {
    const token = buildMemberSessionCookieValue({
      memberCode: "CAP-M-USER1",
      role: "adult_athlete",
      sv: 2,
    });

    // Deleted profile -> fail closed
    profileStore.delete("CAP-M-USER1");
    const deletedCaller = await runWithCookie(token, () => getServerCaller());
    assert.equal(deletedCaller.authenticated, false);

    // DB error -> fail closed
    profileStore.set("CAP-M-USER1", {
      member_code: "CAP-M-USER1",
      role: "adult_athlete",
      email: "user1@example.com",
      session_version: 2,
      social_links: {},
    });
    simulateDbError = true;
    const errCaller = await runWithCookie(token, () => getServerCaller());
    assert.equal(errCaller.authenticated, false);

    // Production DB unconfigured -> fail closed
    simulateDbError = false;
    simulateNoDb = true;
    const noDbCaller = await runWithCookie(token, () => getServerCaller());
    assert.equal(noDbCaller.authenticated, false);
  });

  it("uses indexed captenly_facility_staff_memberships and falls back gracefully on 42P01 (Q-2)", async () => {
    membershipStore.length = 0;
    legacyFacilitiesStore.length = 0;
    simulateMembershipTableMissing = false;

    membershipStore.push({
      facility_id: "fac-indexed-1",
      member_code: "CAP-M-USER1",
      role: "subscriptions_manager",
      invitation_status: "accepted",
      is_active: true,
    });

    const callerCtx = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-USER1",
      role: "adult_athlete" as const,
    };

    assert.equal(await callerHasAnyStaffRole(callerCtx, ["subscriptions_manager"]), true);
    assert.equal(await callerHasAnyStaffRole(callerCtx, ["accounts_manager"]), false);
    const facIds = await getCallerAuthorizedFacilityIds(callerCtx);
    assert.equal(facIds.has("fac-indexed-1"), true);

    // Pre-migration 42P01 fallback reads captenly_facilities
    simulateMembershipTableMissing = true;
    legacyFacilitiesStore.push({
      id: "fac-legacy-2",
      payload: { ownerMemberCode: "CAP-M-USER1", staffMembers: [] },
    });
    const legacyIds = await getCallerAuthorizedFacilityIds(callerCtx);
    assert.equal(legacyIds.has("fac-legacy-2"), true);
  });

  it("allows verified Google OAuth onboarding to fall through even if an unpersisted cookie exists, while non-Google deleted cookies fail closed", async () => {
    const newGoogleCookie = buildMemberSessionCookieValue({
      memberCode: "CAP-M-NEWGGL",
      role: "adult_athlete",
      email: "newgoogle@example.com",
    });

    // Without Google OAuth session: deleted/missing DB row fails closed
    mockGoogleEmail = null;
    const withoutGoogle = await runWithCookie(newGoogleCookie, () => getServerCaller());
    assert.equal(withoutGoogle.authenticated, false);

    // With verified matching Google OAuth session: falls through for onboarding
    mockGoogleEmail = "newgoogle@example.com";
    const withGoogle = await runWithCookie(newGoogleCookie, () => getServerCaller());
    assert.equal(withGoogle.authenticated, true);
    assert.equal(withGoogle.email, "newgoogle@example.com");
    assert.equal(withGoogle.role, "adult_athlete");
  });
});
