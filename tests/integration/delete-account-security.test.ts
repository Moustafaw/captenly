import crypto from "node:crypto";
import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

interface ProfileRow {
  id: string;
  member_code: string;
  email: string | null;
  full_name_ar: string;
  role: string;
  phone: string | null;
  auth_provider: string;
  password_hash?: string | null;
  otp_code_hash?: string | null;
  otp_expires_at?: string | null;
  social_links?: Record<string, unknown>;
}

function makeScryptHash(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
let currentOAuthSession: { user?: { email?: string } } | null = null;
let cookieClearedCount = 0;

const profiles = new Map<string, ProfileRow>();
const minors = new Map<string, { id: string; parent_member_code: string }>();
const pbs = new Map<string, { id: string; member_code: string; athlete_id: string }>();
const evals = new Map<string, { athlete_id: string; member_code: string }>();
const ledgers = new Map<string, { id: string; member_code: string; athlete_id: string }>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/auth", {
  exports: {
    getAuthInstance: () => ({
      auth: async () => currentOAuthSession,
    }),
  },
});

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    attachMemberSessionCookie: (res: Response) => res,
    clearMemberSessionCookie: (res: Response) => {
      cookieClearedCount += 1;
      return res;
    },
    bumpMemberSessionVersion: async () => 2,
  },
});

mockModule("@/lib/server/coachDb", {
  exports: {
    deleteCoachByMemberOrIdInDb: async () => {},
    ensureSelfRegisteredCoachInDb: async () => {},
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({
      allowed: true,
      remaining: 25,
      retryAfterSec: 60,
      backend: "supabase_rest",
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

function getStoreForTable(table: string): Map<string, Record<string, unknown>> | null {
  if (table === "captenly_profiles") return profiles as unknown as Map<string, Record<string, unknown>>;
  if (table === "captenly_minor_athletes") return minors as unknown as Map<string, Record<string, unknown>>;
  if (table === "captenly_pb_records") return pbs as unknown as Map<string, Record<string, unknown>>;
  if (table === "captenly_skill_evaluations") return evals as unknown as Map<string, Record<string, unknown>>;
  if (table === "captenly_session_ledgers") return ledgers as unknown as Map<string, Record<string, unknown>>;
  return null;
}

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        const store = getStoreForTable(table);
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
              limit() {
                return chain;
              },
              then(
                onFulfilled: (v: { data: Record<string, unknown>[]; error: null }) => unknown,
                onRejected?: (r: unknown) => unknown
              ) {
                const rows = store
                  ? Array.from(store.values()).filter((r) => {
                      if (!eqCol) return true;
                      return String(r[eqCol] ?? "").toLowerCase() === eqVal.toLowerCase();
                    })
                  : [];
                return Promise.resolve({ data: rows, error: null }).then(onFulfilled, onRejected);
              },
            };
            return chain;
          },
          delete() {
            return {
              async eq(col: string, val: string) {
                if (!store) return { error: null };
                for (const [k, r] of store.entries()) {
                  if (String(r[col] ?? "").toLowerCase() === val.toLowerCase()) {
                    store.delete(k);
                  }
                }
                return { error: null };
              },
              async in(col: string, vals: string[]) {
                if (!store) return { error: null };
                const set = new Set(vals);
                for (const [k, r] of store.entries()) {
                  if (set.has(String(r[col] ?? ""))) {
                    store.delete(k);
                  }
                }
                return { error: null };
              },
            };
          },
        };
      },
    }),
  },
});

const { POST } = await import("@/app/api/auth/member-auth/route");

function makePost(body: unknown) {
  return new Request("https://captenly.test/api/auth/member-auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/auth/member-auth C-2 delete_account & H-10 purge removal", () => {
  beforeEach(() => {
    profiles.clear();
    minors.clear();
    pbs.clear();
    evals.clear();
    ledgers.clear();
    currentOAuthSession = null;
    cookieClearedCount = 0;

    profiles.set("CAP-M-ATTACKER", {
      id: "user-attacker",
      member_code: "CAP-M-ATTACKER",
      email: "attacker@example.com",
      full_name_ar: "المهاجم",
      role: "adult_athlete",
      phone: "01000000001",
      auth_provider: "phone_otp",
      password_hash: makeScryptHash("SecretPass123!"),
      social_links: {},
    });
    minors.set("minor-attacker-1", {
      id: "minor-attacker-1",
      parent_member_code: "CAP-M-ATTACKER",
    });
    pbs.set("pb-attacker-1", {
      id: "pb-attacker-1",
      member_code: "CAP-M-ATTACKER",
      athlete_id: "user-attacker",
    });

    profiles.set("CAP-M-VICTIM", {
      id: "user-victim",
      member_code: "CAP-M-VICTIM",
      email: "victim@example.com",
      full_name_ar: "الضحية",
      role: "parent",
      phone: "01099999999",
      auth_provider: "google",
      social_links: {},
    });
    minors.set("minor-victim-1", {
      id: "minor-victim-1",
      parent_member_code: "CAP-M-VICTIM",
    });
    pbs.set("pb-victim-1", {
      id: "pb-victim-1",
      member_code: "CAP-M-VICTIM",
      athlete_id: "minor-victim-1",
    });
    evals.set("minor-victim-1", {
      athlete_id: "minor-victim-1",
      member_code: "CAP-M-VICTIM",
    });
    ledgers.set("led-victim-1", {
      id: "led-victim-1",
      member_code: "CAP-M-VICTIM",
      athlete_id: "minor-victim-1",
    });
  });

  it("blocks pre-onboarding Google user from deleting victim account via body memberCode/email (403)", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      email: "new-attacker@example.com",
      role: "adult_athlete",
    };

    const res = await POST(
      makePost({
        action: "delete_account",
        confirmDelete: true,
        memberCode: "CAP-M-VICTIM",
        email: "victim@example.com",
        athleteId: "minor-victim-1",
      })
    );
    assert.equal(res.status, 403);
    assert.ok(profiles.has("CAP-M-VICTIM"));
    assert.ok(minors.has("minor-victim-1"));
    assert.ok(ledgers.has("led-victim-1"));
  });

  it("requires explicit confirmation (400) and valid re-authentication (401) before deleting own account", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-ATTACKER",
      email: "attacker@example.com",
      role: "adult_athlete",
    };

    const noConfirm = await POST(
      makePost({
        action: "delete_account",
        password: "SecretPass123!",
      })
    );
    assert.equal(noConfirm.status, 400);
    assert.ok(profiles.has("CAP-M-ATTACKER"));

    const wrongPass = await POST(
      makePost({
        action: "delete_account",
        confirmDelete: true,
        password: "WrongPassword",
      })
    );
    assert.equal(wrongPass.status, 401);
    assert.equal((await wrongPass.json()).error, "reauth_required");
    assert.ok(profiles.has("CAP-M-ATTACKER"));
  });

  it("ignores body athleteId and deletes ONLY caller's own records when re-authenticated with password", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-ATTACKER",
      email: "attacker@example.com",
      role: "adult_athlete",
    };

    const res = await POST(
      makePost({
        action: "delete_account",
        confirmDelete: true,
        password: "SecretPass123!",
        athleteId: "minor-victim-1",
      })
    );
    assert.equal(res.status, 200);
    assert.equal(cookieClearedCount, 1);
    assert.equal(profiles.has("CAP-M-ATTACKER"), false);
    assert.equal(minors.has("minor-attacker-1"), false);
    assert.equal(pbs.has("pb-attacker-1"), false);

    // Victim and child data must remain completely untouched
    assert.ok(profiles.has("CAP-M-VICTIM"));
    assert.ok(minors.has("minor-victim-1"));
    assert.ok(pbs.has("pb-victim-1"));
    assert.ok(evals.has("minor-victim-1"));
    assert.ok(ledgers.has("led-victim-1"));
  });

  it("requires matching Google OAuth session (or OTP) for Google-only account deletion", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-VICTIM",
      email: "victim@example.com",
      role: "parent",
    };

    // Missing OAuth session -> 401 reauth_required
    currentOAuthSession = null;
    const noOAuth = await POST(makePost({ action: "delete_account", confirmDelete: true }));
    assert.equal(noOAuth.status, 401);
    assert.ok(profiles.has("CAP-M-VICTIM"));

    // Matching OAuth session -> 200
    currentOAuthSession = { user: { email: "victim@example.com" } };
    const okOAuth = await POST(makePost({ action: "delete_account", confirmDelete: true }));
    assert.equal(okOAuth.status, 200);
    assert.equal(profiles.has("CAP-M-VICTIM"), false);
    assert.equal(minors.has("minor-victim-1"), false);
  });

  it("permanently blocks purge_non_owner_accounts even for admins (H-10)", async () => {
    process.env.CAPTENLY_ENABLE_OWNER_PURGE = "true";
    currentCaller = {
      authenticated: true,
      isAdmin: true,
      email: "admin@example.com",
      role: "super_admin",
    };

    const res = await POST(makePost({ action: "purge_non_owner_accounts" }));
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, "endpoint_removed");
    assert.ok(profiles.has("CAP-M-ATTACKER"));
    assert.ok(profiles.has("CAP-M-VICTIM"));
    delete process.env.CAPTENLY_ENABLE_OWNER_PURGE;
  });
});
