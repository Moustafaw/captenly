import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import type { ServerCallerContext } from "@/lib/memberSession";
import { getDeterministicCoachId } from "@/lib/coachProvisioning";
import type { SessionLedger } from "@/types/captenly";

interface StoredLedgerRow {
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
  payload: SessionLedger;
  updated_at: string;
}

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const ledgerStore = new Map<string, StoredLedgerRow>();

function makeLedger(overrides: Partial<SessionLedger> = {}): SessionLedger {
  const id = overrides.id || "led-victim-1";
  const ledgerCode = overrides.ledgerCode || "SUB-ABCD-EFGH";
  return {
    id,
    ledgerCode,
    subscriptionCode: overrides.subscriptionCode || ledgerCode,
    memberCode: "CAP-M-SWIMMER",
    athleteId: "ath-swimmer-1",
    athleteNameAr: "سباح الضحية",
    isMinor: false,
    coachId: "coach-victim-owner",
    coachNameAr: "كابتن مالك الدفتر",
    facilityId: "fac-public-1",
    facilityNameAr: "نادي عام",
    sportSector: "swimming",
    packageTitleAr: "باقة 8 حصص",
    totalSessions: 8,
    completedSessions: 2,
    pinCode: "5432",
    status: "active",
    isCodeExpired: false,
    startedDateAr: "اليوم",
    checkins: [],
    receipts: [],
    ...overrides,
  };
}

function seedLedger(ledger: SessionLedger) {
  ledgerStore.set(ledger.id, {
    id: ledger.id,
    ledger_code: ledger.ledgerCode.toUpperCase(),
    member_code: ledger.memberCode ? ledger.memberCode.toUpperCase() : null,
    athlete_id: ledger.athleteId,
    athlete_name_ar: ledger.athleteNameAr,
    coach_id: ledger.coachId,
    facility_id: ledger.facilityId,
    pin_code: ledger.pinCode,
    total_sessions: ledger.totalSessions,
    completed_sessions: ledger.completedSessions,
    status: ledger.status,
    payload: ledger,
    updated_at: "2026-12-14T10:00:00.000Z",
  });
}

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    getCallerFacilityAccessRole: async () => null,
    getCallerAuthorizedFacilityIds: async () => new Set<string>(),
    sanitizeFilterToken: (raw: string) => raw,
  },
});

mockModule("@/lib/server/facilityLinksDb", {
  exports: {
    checkCoachDelegatedQrAccess: async () => ({ governed: false, canScan: true }),
  },
});

mockModule("@/lib/server/whatsappNotifications", {
  exports: {
    dispatchWhatsAppNotification: async () => {},
    getOneWeekRemainingThreshold: (total: number) => (total >= 12 ? 3 : 2),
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
        if (table !== "captenly_session_ledgers") {
          return {
            select() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      return { data: null, error: null };
                    },
                  };
                },
              };
            },
            async insert() {
              return { error: null };
            },
          };
        }
        return {
          select() {
            let eqId = "";
            const chain = {
              eq(col: string, val: string) {
                if (col === "id") eqId = val;
                return chain;
              },
              async maybeSingle() {
                return { data: ledgerStore.get(eqId) || null, error: null };
              },
            };
            return chain;
          },
          update(patch: Partial<StoredLedgerRow>) {
            let eqId = "";
            let expectedCompleted: number | undefined;
            const chain = {
              eq(col: string, val: string | number) {
                if (col === "id") eqId = String(val);
                if (col === "completed_sessions") expectedCompleted = Number(val);
                return chain;
              },
              select() {
                const existing = ledgerStore.get(eqId);
                if (
                  !existing ||
                  (expectedCompleted !== undefined &&
                    existing.completed_sessions !== expectedCompleted)
                ) {
                  return Promise.resolve({ data: [], error: null });
                }
                const updated: StoredLedgerRow = { ...existing, ...patch };
                ledgerStore.set(eqId, updated);
                return Promise.resolve({ data: [{ id: updated.id }], error: null });
              },
            };
            return chain;
          },
          async upsert(row: StoredLedgerRow) {
            ledgerStore.set(row.id, row);
            return { error: null };
          },
        };
      },
    }),
  },
});

const { POST } = await import("@/app/api/supabase/session-ledgers/route");

function makePost(body: unknown) {
  return new Request("https://captenly.test/api/supabase/session-ledgers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("API integration: /api/supabase/session-ledgers C-4 stored-row authz & state transitions", () => {
  beforeEach(() => {
    ledgerStore.clear();
    seedLedger(makeLedger());
  });

  it("blocks attacker coach from overwriting victim ledger by spoofing coachId in body (403)", async () => {
    const attackerCoachId = getDeterministicCoachId("CAP-M-ATTACKER-COACH");
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-ATTACKER-COACH",
      role: "coach",
      linkedCoachId: attackerCoachId,
    };

    const res = await POST(
      makePost({
        ledger: makeLedger({
          id: "led-victim-1",
          facilityId: "fac-public-1",
          coachId: attackerCoachId,
          totalSessions: 24,
          completedSessions: 0,
          pinCode: "0000",
          memberCode: "CAP-M-ATTACKER",
        }),
      })
    );
    assert.equal(res.status, 403);
    const stored = ledgerStore.get("led-victim-1")!;
    assert.equal(stored.coach_id, "coach-victim-owner");
    assert.equal(stored.total_sessions, 8);
    assert.equal(stored.completed_sessions, 2);
    assert.equal(stored.pin_code, "5432");
    assert.equal(stored.member_code, "CAP-M-SWIMMER");
  });

  it("blocks coach owner from tampering with memberCode, totalSessions, pinCode, or jumping sessions", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-VICTIM-COACH",
      role: "coach",
      linkedCoachId: "coach-victim-owner",
    };

    const swapMember = await POST(
      makePost({
        ledger: makeLedger({ memberCode: "CAP-M-OTHER" }),
      })
    );
    assert.equal(swapMember.status, 403);

    const jumpSessions = await POST(
      makePost({
        ledger: makeLedger({ completedSessions: 7 }),
      })
    );
    assert.equal(jumpSessions.status, 400);
    assert.equal((await jumpSessions.json()).error, "invalid_session_transition");

    // Inflating totalSessions & pinCode in a +0 update must keep stored totalSessions & pinCode intact
    const tamperRes = await POST(
      makePost({
        ledger: makeLedger({
          totalSessions: 24,
          pinCode: "9999",
          completedSessions: 2,
          providerNotesAr: [
            {
              id: "note-1",
              textAr: "ملاحظة كابتن صالحة",
              authorAr: "كابتن مالك الدفتر",
              createdAtIso: "2026-12-14T10:00:00.000Z",
            },
          ],
        }),
      })
    );
    assert.equal(tamperRes.status, 200);
    const storedAfter = ledgerStore.get("led-victim-1")!;
    assert.equal(storedAfter.total_sessions, 8);
    assert.equal(storedAfter.pin_code, "5432");
    assert.equal(storedAfter.payload.providerNotesAr?.[0]?.textAr, "ملاحظة كابتن صالحة");
  });

  it("allows legitimate single (+1) check-in by stored coach owner and keeps PIN masked", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-M-VICTIM-COACH",
      role: "coach",
      linkedCoachId: "coach-victim-owner",
    };

    const res = await POST(
      makePost({
        ledger: makeLedger({
          completedSessions: 3,
          checkins: [
            {
              sessionNumber: 3,
              dateAr: "اليوم",
              method: "qr_scan",
              verifiedByAr: "كابتن مالك الدفتر",
              coachNoteAr: "",
              wasOffline: false,
              clientEventId: "evt-ok-3",
              scannedAtIso: new Date().toISOString(),
            },
          ],
        }),
        expectedCompletedSessions: 2,
        clientEventId: "evt-ok-3",
      })
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; ledger: SessionLedger };
    assert.equal(body.ok, true);
    assert.equal(body.ledger.completedSessions, 3);
    assert.equal(body.ledger.pinCode, "****");
    assert.equal(ledgerStore.get("led-victim-1")?.completed_sessions, 3);
  });
});
