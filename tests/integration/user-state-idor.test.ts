import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const pbStore = new Map<string, { id: string; member_code: string; athlete_id: string; payload: unknown }>();
const evalStore = new Map<string, { athlete_id: string; member_code: string; payload: unknown }>();
const minorStore = new Map<string, { id: string; parent_member_code: string; payload: unknown }>();

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    hasFacilityStaffAccess: async () => false,
    sanitizeFilterToken: (raw: string) => raw.replace(/[,()*%'"\\;\r\n]/g, "").trim().slice(0, 120),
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
        const store =
          table === "captenly_pb_records"
            ? pbStore
            : table === "captenly_skill_evaluations"
              ? evalStore
              : table === "captenly_minor_athletes"
                ? minorStore
                : null;
        return {
          select() {
            let eqVal = "";
            return {
              eq(_col: string, val: string) {
                eqVal = val;
                return {
                  async limit() {
                    if (!store) return { data: [], error: null };
                    const hit = store.get(eqVal);
                    return { data: hit ? [hit] : [], error: null };
                  },
                };
              },
            };
          },
          async upsert(row: Record<string, unknown>) {
            if (table === "captenly_pb_records") {
              pbStore.set(String(row.id), row as typeof pbStore extends Map<string, infer V> ? V : never);
            } else if (table === "captenly_skill_evaluations") {
              evalStore.set(
                String(row.athlete_id),
                row as typeof evalStore extends Map<string, infer V> ? V : never
              );
            } else if (table === "captenly_minor_athletes") {
              minorStore.set(
                String(row.id),
                row as typeof minorStore extends Map<string, infer V> ? V : never
              );
            }
            return { error: null };
          },
          async insert() {
            return { error: null };
          },
        };
      },
    }),
  },
});

const { POST } = await import("@/app/api/supabase/user-state/route");

function makePost(body: unknown) {
  return new Request("https://captenly.test/api/supabase/user-state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/supabase/user-state cross-account overwrite prevention (AUD-02)", () => {
  beforeEach(() => {
    pbStore.clear();
    evalStore.clear();
    minorStore.clear();

    pbStore.set("pb-victim-1", {
      id: "pb-victim-1",
      member_code: "CAP-M-VICTIM",
      athlete_id: "ath-victim",
      payload: { id: "pb-victim-1", athleteId: "ath-victim", eventAr: "50م حرة" },
    });
    evalStore.set("ath-victim", {
      athlete_id: "ath-victim",
      member_code: "CAP-M-VICTIM",
      payload: { athleteId: "ath-victim", starLevel: 4 },
    });
    minorStore.set("minor-victim-1", {
      id: "minor-victim-1",
      parent_member_code: "CAP-M-VICTIM",
      payload: { id: "minor-victim-1", fullNameAr: "آدم محمد" },
    });

    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-ATTACKER",
      role: "adult_athlete",
    };
  });

  it("blocks cross-account overwrite of existing pb, skill_eval, and minor_upsert rows (403)", async () => {
    const pbRes = await POST(
      makePost({
        type: "pb",
        memberCode: "CAP-M-ATTACKER",
        pbRecord: { id: "pb-victim-1", athleteId: "ath-attacker" },
      })
    );
    assert.equal(pbRes.status, 403);
    assert.equal(pbStore.get("pb-victim-1")?.member_code, "CAP-M-VICTIM");

    const evalRes = await POST(
      makePost({
        type: "skill_eval",
        memberCode: "CAP-M-ATTACKER",
        skillEvaluation: { athleteId: "ath-victim", starLevel: 1 },
      })
    );
    assert.equal(evalRes.status, 403);
    assert.equal(evalStore.get("ath-victim")?.member_code, "CAP-M-VICTIM");

    const minorRes = await POST(
      makePost({
        type: "minor_upsert",
        memberCode: "CAP-M-ATTACKER",
        minorAthlete: { id: "minor-victim-1", fullNameAr: "تم الاختراق" },
      })
    );
    assert.equal(minorRes.status, 403);
    assert.equal(minorStore.get("minor-victim-1")?.parent_member_code, "CAP-M-VICTIM");
  });

  it("allows creating new records for caller's own memberCode (200)", async () => {
    const okMinor = await POST(
      makePost({
        type: "minor_upsert",
        memberCode: "CAP-M-ATTACKER",
        minorAthlete: { id: "minor-new-1", fullNameAr: "كريم أحمد" },
      })
    );
    assert.equal(okMinor.status, 200);
    assert.equal((await okMinor.json()).persisted, true);
    assert.equal(minorStore.get("minor-new-1")?.parent_member_code, "CAP-M-ATTACKER");
  });
});
