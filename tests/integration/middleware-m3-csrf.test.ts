import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

describe("Middleware M-3: explicit production origins & CSRF mutation checks", () => {
  const origEnv = process.env.NODE_ENV;
  const origAuthUrl = process.env.AUTH_URL;

  beforeEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.AUTH_URL = "https://captenly.com";
  });

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
    if (origAuthUrl === undefined) delete process.env.AUTH_URL;
    else process.env.AUTH_URL = origAuthUrl;
  });

  it("ignores spoofed req.nextUrl.origin / Host in production and blocks untrusted Origin & Referer", () => {
    const reqSpoofedHost = new NextRequest("https://attacker-host.evil/api/supabase/sync-profile", {
      method: "POST",
      headers: {
        origin: "https://attacker-host.evil",
      },
    });
    const res = middleware(reqSpoofedHost);
    assert.equal(res.status, 403);

    const badReferer = new NextRequest("https://captenly.com/api/supabase/sync-profile", {
      method: "POST",
      headers: {
        referer: "https://evil.phish.test/form.html",
      },
    });
    assert.equal(middleware(badReferer).status, 403);

    const crossSiteFetch = new NextRequest("https://captenly.com/api/supabase/sync-profile", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
      },
    });
    assert.equal(middleware(crossSiteFetch).status, 403);
  });

  it("blocks cookie-authenticated mutations lacking Origin/Referer unless Sec-Fetch-Site is same-origin", () => {
    const missingOrigin = new NextRequest("https://captenly.com/api/supabase/sync-profile", {
      method: "POST",
      headers: {
        cookie: "captenly_member_session=abc.def",
      },
    });
    assert.equal(middleware(missingOrigin).status, 403);

    const trustedOrigin = new NextRequest("https://captenly.com/api/supabase/sync-profile", {
      method: "POST",
      headers: {
        origin: "https://captenly.com",
        cookie: "captenly_member_session=abc.def",
      },
    });
    assert.equal(middleware(trustedOrigin).status, 200);
  });
});
