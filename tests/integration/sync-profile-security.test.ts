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
  city: string | null;
  governorate: string | null;
  avatar_url: string | null;
  auth_provider: string;
  has_parent_supervision: boolean;
  needs_onboarding: boolean;
  bio_ar: string | null;
  social_links: Record<string, unknown>;
}

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const profiles = new Map<string, ProfileRow>();
const attachedSessions: Array<Record<string, unknown>> = [];
const ilikeCalls: Array<{ col: string; val: string }> = [];

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    attachMemberSessionCookie: (res: Response, payload: Record<string, unknown>) => {
      attachedSessions.push(payload);
      return res;
    },
  },
});

mockModule("@/lib/server/coachDb", {
  exports: {
    ensureSelfRegisteredCoachInDb: async () => {},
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
          throw new Error(`Unexpected table: ${table}`);
        }
        return {
          select() {
            let eqCol = "";
            let eqVal = "";
            let ilikeCol = "";
            let ilikeVal = "";
            const chain = {
              eq(col: string, val: string) {
                eqCol = col;
                eqVal = val;
                return chain;
              },
              ilike(col: string, val: string) {
                ilikeCol = col;
                ilikeVal = val;
                ilikeCalls.push({ col, val });
                return chain;
              },
              async limit() {
                const all = Array.from(profiles.values());
                if (eqCol === "member_code") {
                  const hit = all.find((r) => r.member_code.toUpperCase() === eqVal.toUpperCase());
                  return { data: hit ? [hit] : [], error: null };
                }
                if (eqCol === "email") {
                  const hit = all.find((r) => (r.email || "").toLowerCase() === eqVal.toLowerCase());
                  return { data: hit ? [hit] : [], error: null };
                }
                if (ilikeCol === "email") {
                  const regex = new RegExp(
                    `^${ilikeVal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`,
                    "i"
                  );
                  const hit = all.find((r) => Boolean(r.email && regex.test(r.email)));
                  return { data: hit ? [hit] : [], error: null };
                }
                return { data: [], error: null };
              },
            };
            return chain;
          },
          update(patch: Partial<ProfileRow>) {
            return {
              async eq(col: string, val: string) {
                if (col === "member_code") {
                  const existing = profiles.get(val.toUpperCase());
                  if (existing) {
                    profiles.set(val.toUpperCase(), { ...existing, ...patch });
                  }
                }
                return { error: null };
              },
            };
          },
          async insert(row: ProfileRow) {
            const code = String(row.member_code).toUpperCase();
            const email = row.email ? String(row.email).toLowerCase() : null;
            for (const p of profiles.values()) {
              if (p.member_code.toUpperCase() === code || (email && p.email?.toLowerCase() === email)) {
                return { error: { code: "23505", message: "duplicate" } };
              }
            }
            profiles.set(code, { ...row, member_code: code, email });
            return { error: null };
          },
        };
      },
    }),
  },
});

const { GET, POST } = await import("@/app/api/supabase/sync-profile/route");

function makePost(body: unknown) {
  return new Request("https://captenly.test/api/supabase/sync-profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/supabase/sync-profile C-1 takeover & ilike prevention", () => {
  beforeEach(() => {
    profiles.clear();
    attachedSessions.length = 0;
    ilikeCalls.length = 0;

    profiles.set("CAP-M-1111", {
      id: "user-attacker",
      member_code: "CAP-M-1111",
      email: "attacker@gmail.com",
      full_name_ar: "المهاجم",
      role: "adult_athlete",
      phone: "01000000001",
      city: "القاهرة",
      governorate: "القاهرة",
      avatar_url: null,
      auth_provider: "captenly",
      has_parent_supervision: false,
      needs_onboarding: false,
      bio_ar: null,
      social_links: {},
    });

    profiles.set("CAP-M-9999", {
      id: "user-victim",
      member_code: "CAP-M-9999",
      email: "victim@gmail.com",
      full_name_ar: "الضحية المدير",
      role: "facility_manager",
      phone: "01099999999",
      city: "الجيزة",
      governorate: "الجيزة",
      avatar_url: null,
      auth_provider: "google",
      has_parent_supervision: false,
      needs_onboarding: false,
      bio_ar: null,
      social_links: { _linkedFacilityId: "fac-victim-1" },
    });

    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-1111",
      email: "attacker@gmail.com",
      phone: "01000000001",
      role: "adult_athlete",
    };
  });

  it("blocks POST takeover when attacker sends own memberCode + victim email or wildcard ilike", async () => {
    const resVictimEmail = await POST(
      makePost({
        memberCode: "CAP-M-1111",
        email: "victim@gmail.com",
        fullNameAr: "تم الاستيلاء",
        role: "facility_manager",
      })
    );
    assert.equal(resVictimEmail.status, 403);

    const resWildcard = await POST(
      makePost({
        memberCode: "CAP-M-1111",
        email: "%@gmail.com",
        fullNameAr: "اختراق وايلدكارد",
      })
    );
    assert.equal(resWildcard.status, 403);

    assert.equal(attachedSessions.length, 0);
    assert.equal(ilikeCalls.length, 0);
    const victim = profiles.get("CAP-M-9999")!;
    assert.equal(victim.full_name_ar, "الضحية المدير");
    assert.equal(victim.role, "facility_manager");
  });

  it("blocks GET PII leak when attacker sends own memberCode + victim email or wildcard", async () => {
    const res1 = await GET(
      new Request("https://captenly.test/api/supabase/sync-profile?memberCode=CAP-M-1111&email=victim@gmail.com")
    );
    assert.equal(res1.status, 403);

    const res2 = await GET(
      new Request("https://captenly.test/api/supabase/sync-profile?memberCode=CAP-M-1111&email=%25@gmail.com")
    );
    assert.equal(res2.status, 403);
    assert.equal(ilikeCalls.length, 0);
  });

  it("blocks phone-only user from claiming or overwriting victim's existing email (409)", async () => {
    profiles.set("CAP-M-2222", {
      id: "user-phone-only",
      member_code: "CAP-M-2222",
      email: null,
      full_name_ar: "عضو هاتف فقط",
      role: "adult_athlete",
      phone: "01022222222",
      city: "القاهرة",
      governorate: "القاهرة",
      avatar_url: null,
      auth_provider: "phone_otp",
      has_parent_supervision: false,
      needs_onboarding: false,
      bio_ar: null,
      social_links: {},
    });
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-2222",
      phone: "01022222222",
      role: "adult_athlete",
    };

    const res = await POST(
      makePost({
        memberCode: "CAP-M-2222",
        email: "victim@gmail.com",
        fullNameAr: "محاولة سرقة إيميل",
      })
    );
    assert.equal(res.status, 409);
    assert.equal(attachedSessions.length, 0);
    assert.equal(profiles.get("CAP-M-9999")?.full_name_ar, "الضحية المدير");
  });

  it("allows legitimate self GET/POST and pre-onboarding Google POST for own identity only", async () => {
    const getRes = await GET(
      new Request("https://captenly.test/api/supabase/sync-profile?memberCode=CAP-M-1111&email=attacker@gmail.com")
    );
    assert.equal(getRes.status, 200);
    const getBody = (await getRes.json()) as { found: boolean; profile: { memberCode: string } };
    assert.equal(getBody.found, true);
    assert.equal(getBody.profile.memberCode, "CAP-M-1111");

    const postRes = await POST(
      makePost({
        memberCode: "CAP-M-1111",
        email: "attacker@gmail.com",
        fullNameAr: "اسم محدث",
        role: "adult_athlete",
      })
    );
    assert.equal(postRes.status, 200);
    assert.equal(profiles.get("CAP-M-1111")?.full_name_ar, "اسم محدث");
    assert.equal(attachedSessions.length, 1);
    assert.equal(attachedSessions[0].memberCode, "CAP-M-1111");

    // Pre-onboarding Google user with email in session and no memberCode yet
    attachedSessions.length = 0;
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      email: "newgoogle@gmail.com",
      role: "adult_athlete",
    };
    const onboardRes = await POST(
      makePost({
        memberCode: "CAP-M-9999", // collides with victim code, server must allocate fresh code instead of overwriting victim
        email: "newgoogle@gmail.com",
        fullNameAr: "عضو جوجل جديد",
        role: "parent",
      })
    );
    assert.equal(onboardRes.status, 200);
    const onboardJson = (await onboardRes.json()) as { memberCode: string };
    assert.notEqual(onboardJson.memberCode, "CAP-M-9999");
    assert.equal(profiles.get("CAP-M-9999")?.full_name_ar, "الضحية المدير");
    assert.equal(profiles.get(onboardJson.memberCode)?.email, "newgoogle@gmail.com");
  });
});
