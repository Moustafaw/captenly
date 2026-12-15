import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";
import type { SessionLedger } from "@/types/captenly";

interface StoredRow {
  id: string;
  ledger_code: string;
  member_code: string | null;
  athlete_id: string;
  athlete_name_ar: string;
  coach_id: string;
  facility_id: string;
  pin_code: string;
  total_sessions: number;
  completed_sessions: number;
  status: string;
  payload: SessionLedger & { _pinHash?: string };
  updated_at: string;
}

const store = new Map<string, StoredRow>();
let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const authorizedFacilityIds = new Set<string>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    getCallerFacilityAccessRole: async () => "owner",
    getCallerAuthorizedFacilityIds: async () => new Set(authorizedFacilityIds),
    sanitizeFilterToken: (raw: string) => raw.replace(/[,()*%'"\\;\r\n]/g, "").trim().slice(0, 120),
  },
});

mockModule("@/lib/server/facilityLinksDb", {
  exports: {
    checkCoachDelegatedQrAccess: async () => ({ governed: false, canScan: true }),
  },
});

mockModule("@/lib/server/whatsappNotifications", {
  exports: {
    dispatchWhatsAppNotification: async () => ({ status: "deferred" }),
    getOneWeekRemainingThreshold: (total: number) => (total >= 24 ? 4 : total >= 12 ? 3 : 2),
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({ allowed: true, remaining: 10, retryAfterSec: 60, backend: "supabase_rpc" }),
    rateLimitExceededResponse: (r: number) => new Response(JSON.stringify({ retry: r }), { status: 429 }),
  },
});

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        if (table !== "captenly_session_ledgers") {
          return {
            select() {
              const chain: Record<string, unknown> = {
                eq() { return chain; },
                limit() { return chain; },
                async maybeSingle() { return { data: null, error: null }; },
                then(res: (v: { data: unknown[]; error: null }) => unknown) {
                  return Promise.resolve({ data: [], error: null }).then(res);
                },
              };
              return chain;
            },
          };
        }
        return {
          select() {
            let eqId = "";
            let eqMember = "";
            let eqFac = "";
            const exec = () => {
              let rows = Array.from(store.values());
              if (eqId) rows = rows.filter((r) => r.id === eqId);
              if (eqMember) rows = rows.filter((r) => (r.member_code || "").toUpperCase() === eqMember.toUpperCase());
              if (eqFac) rows = rows.filter((r) => r.facility_id === eqFac);
              return { data: rows, error: null };
            };
            const chain: Record<string, unknown> = {
              eq(col: string, val: string) {
                if (col === "id") eqId = val;
                if (col === "member_code") eqMember = val;
                if (col === "facility_id") eqFac = val;
                return chain;
              },
              in() { return chain; },
              order() { return chain; },
              limit() { return chain; },
              range() { return Promise.resolve(exec()); },
              async maybeSingle() { return { data: eqId ? store.get(eqId) || null : null, error: null }; },
              then(res: (v: { data: StoredRow[]; error: null }) => unknown) {
                return Promise.resolve(exec()).then(res);
              },
            };
            return chain;
          },
          update(patch: Partial<StoredRow>) {
            let eqId = "";
            let expected = -1;
            const chain = {
              eq(col: string, val: string | number) {
                if (col === "id") eqId = String(val);
                if (col === "completed_sessions") expected = Number(val);
                return chain;
              },
              select() {
                const cur = store.get(eqId);
                if (!cur || (expected >= 0 && cur.completed_sessions !== expected)) {
                  return Promise.resolve({ data: [], error: null });
                }
                const next = { ...cur, ...patch };
                store.set(eqId, next);
                return Promise.resolve({ data: [{ id: next.id }], error: null });
              },
            };
            return chain;
          },
          async upsert(row: StoredRow) {
            store.set(row.id, row);
            return { error: null };
          },
        };
      },
    }),
  },
});

const { GET, POST } = await import("@/app/api/supabase/session-ledgers/route");

describe("API integration: /api/supabase/session-ledgers H-9 hashed PIN storage & verification", () => {
  beforeEach(() => {
    store.clear();
    authorizedFacilityIds.clear();
  });

  it("stores HMAC-hashed PIN on creation, reveals plaintext once, masks GET, and verifies hashed PIN on gate check-in", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-SWIM1",
      role: "adult_athlete",
    };

    const createRes = await POST(
      new Request("https://captenly.test/api/supabase/session-ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ledger: {
            id: "led-hash-1",
            ledgerCode: "SUB-HASH-0001",
            subscriptionCode: "SUB-HASH-0001",
            memberCode: "CAP-M-SWIM1",
            athleteId: "ath-swim1",
            athleteNameAr: "سباح تجريبي",
            isMinor: false,
            coachId: "coach-1",
            coachNameAr: "كابتن 1",
            facilityId: "fac-1",
            facilityNameAr: "نادي 1",
            sportSector: "swimming",
            packageTitleAr: "8 حصص",
            totalSessions: 8,
            completedSessions: 0,
            pinCode: "7391",
            status: "active",
            isCodeExpired: false,
            startedDateAr: "اليوم",
            checkins: [],
            receipts: [],
          },
        }),
      })
    );
    assert.equal(createRes.status, 200);
    const createdBody = (await createRes.json()) as { ledger: SessionLedger };
    // Plaintext returned once upon creation to swimmer owner
    assert.equal(createdBody.ledger.pinCode, "7391");

    // Stored row must NEVER contain plaintext "7391"
    const storedRow = store.get("led-hash-1")!;
    assert.ok(storedRow.pin_code.startsWith("v1:"));
    assert.notEqual(storedRow.pin_code, "7391");
    assert.equal(storedRow.payload.pinCode, "****");
    assert.ok(storedRow.payload._pinHash?.startsWith("v1:"));

    // Subsequent GET masks PIN and omits _pinHash even for owner
    const getRes = await GET(new Request("https://captenly.test/api/supabase/session-ledgers?memberCode=CAP-M-SWIM1"));
    assert.equal(getRes.status, 200);
    const getBody = (await getRes.json()) as { ledgers: Array<SessionLedger & { _pinHash?: string }> };
    assert.equal(getBody.ledgers[0].pinCode, "****");
    assert.equal(getBody.ledgers[0]._pinHash, undefined);

    // Facility gate PIN check-in verifies plaintext 7391 against stored HMAC hash
    authorizedFacilityIds.add("fac-1");
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-GATE1",
      role: "facility_manager",
      linkedFacilityId: "fac-1",
    };

    const badPinRes = await POST(
      new Request("https://captenly.test/api/supabase/session-ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pin_checkin",
          facilityId: "fac-1",
          ledgerId: "led-hash-1",
          pinCode: "1111",
        }),
      })
    );
    assert.equal(badPinRes.status, 403);

    const goodPinRes = await POST(
      new Request("https://captenly.test/api/supabase/session-ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pin_checkin",
          facilityId: "fac-1",
          ledgerId: "led-hash-1",
          pinCode: "7391",
          clientEventId: "evt-pin-hash-1",
        }),
      })
    );
    assert.equal(goodPinRes.status, 200);
    const goodBody = (await goodPinRes.json()) as { ledger: SessionLedger };
    assert.equal(goodBody.ledger.completedSessions, 1);
    assert.equal(goodBody.ledger.pinCode, "****");
  });
});
