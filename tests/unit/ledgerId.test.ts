import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  generateLedgerId,
  generateSecurePin4,
  generateSubscriptionCode,
} from "@/lib/ledgerId";
import { parseCaptenlyQr } from "@/lib/qrPayload";

describe("ledgerId: cryptographic IDs, subscription codes & 4-digit PINs (C-4)", () => {
  it("generates UUID-backed ledger IDs without collisions", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const id = generateLedgerId();
      assert.match(
        id,
        /^ledger-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      ids.add(id);
    }
    assert.equal(ids.size, 200);
  });

  it("generates high-entropy SUB-XXXX-XXXX codes accepted by parseCaptenlyQr", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const code = generateSubscriptionCode();
      assert.match(code, /^SUB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
      assert.deepEqual(parseCaptenlyQr(code), {
        kind: "subscription_qr",
        subscriptionCode: code,
      });
      assert.deepEqual(parseCaptenlyQr(`CAP-SUB:${code}`), {
        kind: "subscription_qr",
        subscriptionCode: code,
      });
      codes.add(code);
    }
    assert.equal(codes.size, 200);
  });

  it("generates valid 4-digit PINs in range 1000..9999", () => {
    for (let i = 0; i < 200; i += 1) {
      const pin = generateSecurePin4();
      assert.match(pin, /^\d{4}$/);
      const num = Number(pin);
      assert.ok(num >= 1000 && num <= 9999);
    }
  });
});
