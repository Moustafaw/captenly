import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";

let rateCount = 0;

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/server/rateLimit", {
  exports: {
    getClientIp: () => "203.0.113.10",
    enforceRateLimit: async () => {
      rateCount += 1;
      return {
        allowed: rateCount <= 40,
        remaining: Math.max(0, 40 - rateCount),
        retryAfterSec: 60,
        backend: "supabase_rpc",
      };
    },
    rateLimitExceededResponse: (retry: number) =>
      new Response(JSON.stringify({ ok: false, error: "rate_limited", retryAfterSec: retry }), {
        status: 429,
      }),
  },
});

const { GET } = await import("@/app/api/places/photo/route");

describe("API integration: /api/places/photo H-7 SSRF & allowlist hardening", () => {
  it("blocks HTTP, private IPs, and untrusted hosts for both img and website params", async () => {
    rateCount = 0;

    const httpImg = await GET(new Request("https://captenly.test/api/places/photo?img=http://upload.wikimedia.org/a.png"));
    assert.equal(httpImg.status, 400);

    const evilImg = await GET(new Request("https://captenly.test/api/places/photo?img=https://evil.example.com/x.png"));
    assert.equal(evilImg.status, 400);

    const privSite = await GET(new Request("https://captenly.test/api/places/photo?website=https://127.0.0.1/admin"));
    assert.equal(privSite.status, 400);

    const httpSite = await GET(new Request("https://captenly.test/api/places/photo?website=http://example.com"));
    assert.equal(httpSite.status, 400);
  });

  it("redirects trusted allowlisted HTTPS image URL and enforces 40/min rate limit", async () => {
    rateCount = 0;
    const okRes = await GET(
      new Request("https://captenly.test/api/places/photo?img=https://upload.wikimedia.org/wikipedia/commons/test.png")
    );
    assert.equal(okRes.status, 302);
    assert.equal(okRes.headers.get("location"), "https://upload.wikimedia.org/wikipedia/commons/test.png");

    // Exhaust limit
    for (let i = 0; i < 39; i += 1) {
      await GET(new Request("https://captenly.test/api/places/photo?img=https://upload.wikimedia.org/a.png"));
    }
    const blocked = await GET(new Request("https://captenly.test/api/places/photo?img=https://upload.wikimedia.org/a.png"));
    assert.equal(blocked.status, 429);
  });
});
