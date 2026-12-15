import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { ServerCallerContext } from "@/lib/memberSession";

interface ProfileRow {
  id: string;
  member_code: string;
  email: string | null;
  phone: string | null;
  full_name_ar: string;
  role: string;
  city?: string;
  governorate?: string;
  auth_provider: string;
  password_hash?: string | null;
  otp_code_hash?: string | null;
  otp_expires_at?: string | null;
  otp_purpose?: string | null;
  otp_attempts?: number;
  email_verified?: boolean;
  email_verified_at?: string | null;
  needs_onboarding?: boolean;
  social_links?: Record<string, unknown>;
}

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
let currentOAuthSession: { user?: { email?: string; name?: string } } | null = null;
const attachedCookies: Array<Record<string, unknown>> = [];
const profiles = new Map<string, ProfileRow>();
const rateCounters = new Map<string, number>();
const originalFetch = globalThis.fetch;
const origAuthSecret = process.env.AUTH_SECRET;
const origResendKey = process.env.RESEND_API_KEY;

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
    attachMemberSessionCookie: (res: Response, payload: Record<string, unknown>) => {
      attachedCookies.push(payload);
      return res;
    },
    clearMemberSessionCookie: (res: Response) => res,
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
    getClientIp: () => "198.51.100.10",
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
        if (table !== "captenly_profiles") {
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
            let eqCol = "";
            let eqVal = "";
            const execSelect = () => {
              const hit = Array.from(profiles.values()).find((r) => {
                if (!eqCol) return true;
                const raw = String((r as unknown as Record<string, unknown>)[eqCol] || "");
                return raw.toLowerCase() === eqVal.toLowerCase();
              });
              return { data: hit ? [hit] : [], error: null };
            };
            const chain = {
              eq(col: string, val: string) {
                eqCol = col;
                eqVal = val;
                return chain;
              },
              ilike(col: string, val: string) {
                eqCol = col;
                eqVal = val.replace(/%/g, "");
                return chain;
              },
              limit() {
                return chain;
              },
              then(
                onFulfilled: (v: { data: ProfileRow[]; error: null }) => unknown,
                onRejected?: (r: unknown) => unknown
              ) {
                return Promise.resolve(execSelect()).then(onFulfilled, onRejected);
              },
            };
            return chain;
          },
          insert(row: ProfileRow) {
            const code = String(row.member_code).toUpperCase();
            profiles.set(code, { ...row, id: row.id || `prof-${code}`, member_code: code });
            return {
              select() {
                return {
                  async limit() {
                    return { data: [profiles.get(code)!], error: null };
                  },
                };
              },
              then(
                onFulfilled: (v: { error: null }) => unknown,
                onRejected?: (r: unknown) => unknown
              ) {
                return Promise.resolve({ error: null }).then(onFulfilled, onRejected);
              },
            };
          },
          update(patch: Partial<ProfileRow>) {
            return {
              async eq(col: string, val: string) {
                for (const [k, row] of profiles.entries()) {
                  const raw = String((row as unknown as Record<string, unknown>)[col] || "");
                  if (raw.toLowerCase() === val.toLowerCase()) {
                    profiles.set(k, { ...row, ...patch });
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

describe("API integration: /api/auth/member-auth C-5 pre-hijack, role restriction & H-5 OTP/password/enumeration", () => {
  let lastSentOtp = "";

  beforeEach(() => {
    profiles.clear();
    rateCounters.clear();
    attachedCookies.length = 0;
    currentCaller = { authenticated: false, isAdmin: false };
    currentOAuthSession = null;
    lastSentOtp = "";
    process.env.AUTH_SECRET = "phase2-test-secret-32-chars-min!";
    process.env.RESEND_API_KEY = "re_test_key_phase2";

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === "https://api.resend.com/emails") {
        const payload = JSON.parse(String(init?.body || "{}")) as { html: string };
        const m = payload.html.match(/>(\d{6})</);
        lastSentOtp = m?.[1] || "";
        return new Response(JSON.stringify({ id: "mail-1" }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (origAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = origAuthSecret;
    if (origResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = origResendKey;
  });

  it("requires email, enforces password bounds, blocks self-assigned coach/facility roles, and requires email OTP before session", async () => {
    // Missing email -> 400
    const noEmail = await POST(
      makePost({
        action: "register",
        fullNameAr: "سباح جديد",
        phone: "01012345678",
        password: "Password123!",
      })
    );
    assert.equal(noEmail.status, 400);

    // Weak password (<8) & huge password (>128) -> 400
    const shortPw = await POST(
      makePost({
        action: "register",
        fullNameAr: "سباح جديد",
        email: "newuser@example.com",
        password: "short",
      })
    );
    assert.equal(shortPw.status, 400);

    const hugePw = await POST(
      makePost({
        action: "register",
        fullNameAr: "سباح جديد",
        email: "newuser@example.com",
        password: "a".repeat(200),
      })
    );
    assert.equal(hugePw.status, 400);

    // Attempted self-signup as coach + custom memberCode must be coerced & unverified
    const regRes = await POST(
      makePost({
        action: "register",
        fullNameAr: "مدرب مزعوم",
        email: "victim@example.com",
        password: "AttackerPassword1!",
        role: "coach",
        memberCode: "CAP-M-0001",
      })
    );
    assert.equal(regRes.status, 201);
    const regJson = (await regRes.json()) as {
      ok: boolean;
      verificationRequired: boolean;
      memberCode: string;
    };
    assert.equal(regJson.ok, true);
    assert.equal(regJson.verificationRequired, true);
    assert.notEqual(regJson.memberCode, "CAP-M-0001");
    assert.match(regJson.memberCode, /^CAP-M-[A-Z0-9]{6}$/);
    assert.equal(attachedCookies.length, 0);

    const stored = profiles.get(regJson.memberCode)!;
    assert.equal(stored.role, "adult_athlete");
    assert.equal(stored.email_verified, false);
    assert.equal(stored.otp_purpose, "email_verify");
    assert.match(lastSentOtp, /^\d{6}$/);

    // Login before verification -> 403 email_not_verified
    const unverifiedLogin = await POST(
      makePost({
        action: "login",
        query: "victim@example.com",
        password: "AttackerPassword1!",
      })
    );
    assert.equal(unverifiedLogin.status, 403);
    assert.equal((await unverifiedLogin.json()).reason, "email_not_verified");
    assert.equal(attachedCookies.length, 0);
  });

  it("prevents C-5 Google pre-hijacking by wiping attacker password on unverified row", async () => {
    // Attacker pre-registers victim@example.com with attacker's password without verifying OTP
    const regRes = await POST(
      makePost({
        action: "register",
        fullNameAr: "مهاجم",
        email: "victim@example.com",
        password: "AttackerPassword1!",
        role: "facility_manager",
      })
    );
    assert.equal(regRes.status, 201);
    const { memberCode } = (await regRes.json()) as { memberCode: string };

    // Victim signs in via Google OAuth
    currentOAuthSession = { user: { email: "victim@example.com", name: "الضحية الحقيقية" } };
    const googleRes = await POST(makePost({ action: "google_login" }));
    assert.equal(googleRes.status, 200);
    const googleJson = (await googleRes.json()) as {
      ok: boolean;
      passwordClearedForSecurity: boolean;
      profile: { role: string; hasPassword: boolean };
    };
    assert.equal(googleJson.ok, true);
    assert.equal(googleJson.passwordClearedForSecurity, true);
    assert.equal(googleJson.profile.hasPassword, false);
    assert.equal(googleJson.profile.role, "adult_athlete");

    const storedAfter = profiles.get(memberCode)!;
    assert.equal(storedAfter.password_hash, null);
    assert.equal(storedAfter.email_verified, true);

    // Attacker's pre-set password must now fail with invalid_credentials
    const attackerLogin = await POST(
      makePost({
        action: "login",
        query: "victim@example.com",
        password: "AttackerPassword1!",
      })
    );
    assert.equal(attackerLogin.status, 401);
    assert.equal((await attackerLogin.json()).reason, "invalid_credentials");
  });

  it("enforces OTP purpose binding, 5-attempt lockout, single-use clearing, and anti-enumeration", async () => {
    // Register & get email_verify OTP
    const regRes = await POST(
      makePost({
        action: "register",
        fullNameAr: "يوسف",
        email: "youssef@example.com",
        password: "ValidPassword1!",
      })
    );
    const { memberCode } = (await regRes.json()) as { memberCode: string };
    const verifyOtp = lastSentOtp;

    // Cannot pass purpose: password_reset to verify_otp (400)
    const wrongPurposeCall = await POST(
      makePost({
        action: "verify_otp",
        query: "youssef@example.com",
        otpCode: verifyOtp,
        purpose: "password_reset",
      })
    );
    assert.equal(wrongPurposeCall.status, 400);

    // Valid email_verify OTP activates account and clears OTP immediately (even without clearOtp flag)
    const verifyOk = await POST(
      makePost({
        action: "verify_otp",
        query: "youssef@example.com",
        otpCode: verifyOtp,
        purpose: "email_verify",
      })
    );
    assert.equal(verifyOk.status, 200);
    assert.equal(profiles.get(memberCode)?.email_verified, true);
    assert.equal(profiles.get(memberCode)?.otp_code_hash, null);

    // Replaying the same OTP fails (401)
    const replay = await POST(
      makePost({
        action: "verify_otp",
        query: "youssef@example.com",
        otpCode: verifyOtp,
        purpose: "email_verify",
      })
    );
    assert.equal(replay.status, 401);

    // Request password_reset OTP
    const reqReset = await POST(
      makePost({
        action: "request_otp",
        query: "youssef@example.com",
        purpose: "password_reset",
      })
    );
    assert.equal(reqReset.status, 200);
    const resetOtp = lastSentOtp;

    // Cannot use password_reset OTP to log in via verify_otp(purpose: "login")
    const crossPurpose = await POST(
      makePost({
        action: "verify_otp",
        query: "youssef@example.com",
        otpCode: resetOtp,
        purpose: "login",
      })
    );
    assert.equal(crossPurpose.status, 401);

    // 4 more failed attempts -> 5th invalidates OTP and returns 429
    for (let i = 0; i < 3; i += 1) {
      const bad = await POST(
        makePost({
          action: "reset_password",
          query: "youssef@example.com",
          otpCode: "000000",
          newPassword: "NewValidPassword1!",
        })
      );
      assert.equal(bad.status, 401);
    }
    const fifthAttempt = await POST(
      makePost({
        action: "reset_password",
        query: "youssef@example.com",
        otpCode: "000000",
        newPassword: "NewValidPassword1!",
      })
    );
    assert.equal(fifthAttempt.status, 429);
    assert.equal((await fifthAttempt.json()).error, "otp_attempts_exceeded");
    assert.equal(profiles.get(memberCode)?.otp_code_hash, null);

    // Anti-enumeration: unknown email on login returns 401 invalid_credentials; request_otp returns generic 200
    const unknownLogin = await POST(
      makePost({ action: "login", query: "nonexistent@example.com", password: "SomePassword1!" })
    );
    assert.equal(unknownLogin.status, 401);
    assert.equal((await unknownLogin.json()).reason, "invalid_credentials");

    const unknownOtp = await POST(
      makePost({ action: "request_otp", query: "nonexistent@example.com", purpose: "password_reset" })
    );
    assert.equal(unknownOtp.status, 200);
  });

  it("does not attach a pre-DB session cookie on new Google signup and allows legacy phone-only completed accounts to log in", async () => {
    currentOAuthSession = { user: { email: "brandnew-google@example.com", name: "سباح جوجل" } };
    const googleRes = await POST(makePost({ action: "google_login" }));
    assert.equal(googleRes.status, 200);
    const googleJson = (await googleRes.json()) as {
      ok: boolean;
      persisted: boolean;
      isNewUser: boolean;
    };
    assert.equal(googleJson.ok, true);
    assert.equal(googleJson.persisted, false);
    assert.equal(googleJson.isNewUser, true);
    assert.equal(attachedCookies.length, 0);

    const salt = "11223344556677889900aabbccddeeff";
    const derived = crypto.scryptSync("LegacyPass123", salt, 64).toString("hex");
    profiles.set("CAP-M-LEGACY", {
      id: "prof-legacy",
      member_code: "CAP-M-LEGACY",
      email: null,
      phone: "01055556666",
      full_name_ar: "عضو قديم",
      role: "adult_athlete",
      auth_provider: "phone",
      password_hash: `scrypt$${salt}$${derived}`,
      email_verified: false,
      needs_onboarding: false,
      social_links: {},
    });

    const legacyLogin = await POST(
      makePost({
        action: "login",
        query: "CAP-M-LEGACY",
        password: "LegacyPass123",
      })
    );
    assert.equal(legacyLogin.status, 200);
    assert.equal((await legacyLogin.json()).ok, true);
    assert.equal(attachedCookies.length, 1);
  });
});
