const SUB_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function getWebCrypto(): Crypto {
  if (typeof globalThis !== "undefined" && globalThis.crypto) {
    return globalThis.crypto;
  }
  throw new Error("CRYPTO_UNAVAILABLE");
}

export function generateLedgerId(): string {
  const c = getWebCrypto();
  if (typeof c.randomUUID === "function") {
    return `ledger-${c.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `ledger-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateSubscriptionCode(): string {
  const c = getWebCrypto();
  const bytes = new Uint8Array(8);
  c.getRandomValues(bytes);
  // SUB_CODE_ALPHABET has length 32 (power of 2) so byte & 31 has zero modulo bias
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i += 1) {
    part1 += SUB_CODE_ALPHABET[bytes[i] & 31];
  }
  for (let i = 4; i < 8; i += 1) {
    part2 += SUB_CODE_ALPHABET[bytes[i] & 31];
  }
  return `SUB-${part1}-${part2}`;
}

export function generateSecurePin4(): string {
  const c = getWebCrypto();
  const buf = new Uint32Array(1);
  const range = 9000;
  const limit = Math.floor(0x100000000 / range) * range;
  while (true) {
    c.getRandomValues(buf);
    if (buf[0] < limit) {
      return String(1000 + (buf[0] % range));
    }
  }
}
