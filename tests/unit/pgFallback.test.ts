import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPgSslConfig, sanitizePgConnectionString } from "@/lib/supabase/pgFallback";

describe("pgFallback: TLS certificate verification & connection string handling (H-3)", () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origCa = process.env.SUPABASE_DB_CA_CERT;

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
    if (origCa === undefined) delete process.env.SUPABASE_DB_CA_CERT;
    else process.env.SUPABASE_DB_CA_CERT = origCa;
  });

  it("preserves sslmode and uselibpqcompat query parameters instead of stripping them", () => {
    const raw =
      "postgresql://postgres:pass@db.example.supabase.co:5432/postgres?sslmode=verify-full&uselibpqcompat=true";
    assert.equal(sanitizePgConnectionString(raw), raw);
  });

  it("always enforces rejectUnauthorized: true in production even when sslmode=disable is supplied", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const sslProd = buildPgSslConfig("postgresql://user:pass@host:5432/db?sslmode=disable");
    assert.deepEqual(sslProd, { rejectUnauthorized: true });

    const sslDefault = buildPgSslConfig("postgresql://user:pass@host:5432/db");
    assert.deepEqual(sslDefault, { rejectUnauthorized: true });
  });

  it("attaches custom CA certificate with rejectUnauthorized: true when SUPABASE_DB_CA_CERT is configured", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.SUPABASE_DB_CA_CERT = "-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----";
    const sslWithCa = buildPgSslConfig("postgresql://user:pass@host:5432/db?sslmode=verify-full");
    assert.deepEqual(sslWithCa, {
      ca: "-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----",
      rejectUnauthorized: true,
    });
  });

  it("allows sslmode=disable only outside production", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    assert.equal(
      buildPgSslConfig("postgresql://localhost:5432/db?sslmode=disable"),
      false
    );
    assert.deepEqual(buildPgSslConfig("postgresql://localhost:5432/db"), {
      rejectUnauthorized: true,
    });
  });
});
