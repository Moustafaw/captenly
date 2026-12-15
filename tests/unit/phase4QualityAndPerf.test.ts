import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  countHttpUrls,
  parseJsonBodyBounded,
  readBoundedNumber,
  readEnum,
  readTrimmedString,
} from "@/lib/server/apiValidation";
import {
  isMissingColumnError,
  isMissingRelationError,
  isUniqueViolationError,
  runRestThenPg,
} from "@/lib/server/dbHelpers";
import { closePgPools } from "@/lib/supabase/pgFallback";

describe("Phase 4 Q-1 & Q-2: shared validation, DB helpers & PG pool lifecycle", () => {
  it("apiValidation trims, bounds numbers, validates enums, counts URLs, and rejects oversized JSON (413)", async () => {
    assert.equal(readTrimmedString("  Hello World  ", { maxLength: 5, toLowerCase: true }), "hello");
    assert.equal(readTrimmedString(123), "");

    assert.equal(readBoundedNumber("1500000", { min: 0, max: 1000, round: true }), 1000);
    assert.equal(readBoundedNumber(-5.4, { min: 0, max: 100 }), 0);
    assert.equal(readBoundedNumber("nan", { min: 0, max: 10 }), null);

    const sports = new Set(["swimming", "fitness"] as const);
    assert.equal(readEnum("fitness", sports, "swimming"), "fitness");
    assert.equal(readEnum("evil", sports, "swimming"), "swimming");

    assert.equal(countHttpUrls("visit https://a.test and http://b.test/x"), 2);

    const bigReq = new Request("https://captenly.test/api/test", {
      method: "POST",
      body: JSON.stringify({ data: "x".repeat(512) }),
    });
    const tooLarge = await parseJsonBodyBounded(bigReq, 128);
    assert.equal(tooLarge.ok, false);
    if (!tooLarge.ok) assert.equal(tooLarge.status, 413);

    const okReq = new Request("https://captenly.test/api/test", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    });
    const parsed = await parseJsonBodyBounded(okReq, 1024);
    assert.equal(parsed.ok, true);
  });

  it("dbHelpers classifies Postgres/PostgREST error codes and falls back from REST to PG cleanly", async () => {
    assert.equal(isMissingRelationError({ code: "42P01" }), true);
    assert.equal(isMissingRelationError({ code: "PGRST205" }), true);
    assert.equal(isMissingColumnError({ code: "42703" }), true);
    assert.equal(isMissingColumnError({ code: "PGRST204" }), true);
    assert.equal(isUniqueViolationError({ code: "23505" }), true);

    const fallbackRes = await runRestThenPg({
      tryRest: async () => ({ ok: false, errorCode: "PGRST205" }),
      tryPg: async () => ({ ok: true, value: "from_pg" }),
    });
    assert.equal(fallbackRes.ok, true);
    if (fallbackRes.ok) {
      assert.equal(fallbackRes.via, "pg");
      assert.equal(fallbackRes.value, "from_pg");
    }

    await closePgPools();
  });
});
