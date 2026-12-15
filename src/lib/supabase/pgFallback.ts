export function sanitizePgConnectionString(raw: string): string {
  return raw.trim();
}

export function buildPgSslConfig(
  connectionString: string
): boolean | { rejectUnauthorized: true; ca?: string } {
  let sslMode = "";
  try {
    const parsed = new URL(connectionString);
    sslMode = (parsed.searchParams.get("sslmode") || "").trim().toLowerCase();
  } catch {
    const match = connectionString.match(/[?&]sslmode=([^&]*)/i);
    sslMode = match?.[1] ? match[1].trim().toLowerCase() : "";
  }

  if (sslMode === "disable" && process.env.NODE_ENV !== "production") {
    return false;
  }

  const caCert = (process.env.SUPABASE_DB_CA_CERT || process.env.PG_CA_CERT || "")
    .trim()
    .replace(/\\n/g, "\n");
  if (caCert) {
    return { ca: caCert, rejectUnauthorized: true };
  }
  return { rejectUnauthorized: true };
}

export function getPostgresCandidates(): string[] {
  const raw = [
    process.env.POSTGRES_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URL,
  ]
    .map((v) => (v || "").trim())
    .filter(Boolean)
    .map(sanitizePgConnectionString);
  return Array.from(new Set(raw));
}

const globalForPgPools = globalThis as unknown as {
  __captenlyPgPools?: Map<string, import("pg").Pool>;
};

function getPoolStore(): Map<string, import("pg").Pool> {
  if (!globalForPgPools.__captenlyPgPools) {
    globalForPgPools.__captenlyPgPools = new Map();
  }
  return globalForPgPools.__captenlyPgPools;
}

export async function closePgPools(): Promise<void> {
  const store = globalForPgPools.__captenlyPgPools;
  if (!store) return;
  const pools = Array.from(store.values());
  store.clear();
  await Promise.all(pools.map((p) => p.end().catch(() => {})));
}

export async function withPgClient<T>(
  fn: (client: import("pg").Client) => Promise<T>
): Promise<{ ok: true; value: T } | { ok: false; errorCode: string }> {
  const candidates = getPostgresCandidates();
  if (candidates.length === 0) {
    return { ok: false, errorCode: "missing_postgres_url" };
  }
  const { Pool } = await import("pg");
  const poolStore = getPoolStore();
  let lastErrorCode = "pg_connect_failed";

  for (const connStr of candidates) {
    let pool = poolStore.get(connStr);
    if (!pool) {
      pool = new Pool({
        connectionString: connStr,
        ssl: buildPgSslConfig(connStr),
        max: 5,
        idleTimeoutMillis: 15_000,
        connectionTimeoutMillis: 6_000,
        allowExitOnIdle: true,
      });
      poolStore.set(connStr, pool);
    }

    let client: import("pg").PoolClient | null = null;
    let shouldDestroy = false;
    try {
      client = await pool.connect();
      const value = await fn(client as unknown as import("pg").Client);
      return { ok: true, value };
    } catch (err) {
      const e = err as { code?: string; message?: string };
      lastErrorCode = e?.code || (e?.message ? e.message.slice(0, 48) : "pg_error");
      // Evict broken pooled connections (network/reset errors, not query/table errors)
      if (!e?.code || !/^[0-9A-Z]{5}$/.test(e.code)) {
        shouldDestroy = true;
      }
    } finally {
      if (client) {
        try {
          client.release(shouldDestroy);
        } catch {
          // ignore release error
        }
      }
    }
  }
  return { ok: false, errorCode: lastErrorCode };
}
