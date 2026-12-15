import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getPostgresCandidates, withPgClient } from "@/lib/supabase/pgFallback";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
  backend:
    | "postgres"
    | "supabase_rpc"
    | "supabase_rest"
    | "unconfigured_fail_open"
    | "unmigrated_fail_open"
    | "fail_closed";
}

let warnedMissingRateLimitTable = false;

function warnOnceMissingRateLimit(reason: string): void {
  if (warnedMissingRateLimitTable) return;
  warnedMissingRateLimitTable = true;
  console.warn(
    `[captenly:rate-limit] Shared rate limiter unavailable (${reason}). Apply supabase/migrations/20261215000009_captenly_phase2_auth_otp_ratelimit.sql to enforce persistent rate limits.`
  );
}

/**
 * Extracts best-effort client IP from trusted edge/proxy headers without trusting spoofable host headers.
 * Priority: x-vercel-forwarded-for > cf-connecting-ip > x-real-ip > x-forwarded-for.
 */
export function getClientIp(request: Request): string {
  const vercelFwd = request.headers.get("x-vercel-forwarded-for") || "";
  if (vercelFwd) {
    const first = vercelFwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const cfIp = (request.headers.get("cf-connecting-ip") || "").trim();
  if (cfIp) return cfIp.slice(0, 64);
  const realIp = (request.headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp.slice(0, 64);
  const fwd = request.headers.get("x-forwarded-for") || "";
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "unknown";
}

/**
 * Shared persistent fixed-window rate limiter backed by atomic PostgreSQL RPC / SQL (`captenly_rate_limits`)
 * with Supabase PostgREST fallback. Supports `failClosed: true` for sensitive auth/mutation paths.
 */
export async function enforceRateLimit(options: {
  bucket: string;
  identifier: string;
  limit: number;
  windowSec: number;
  failClosed?: boolean;
}): Promise<RateLimitResult> {
  const limit = Math.max(1, Math.floor(options.limit));
  const windowSec = Math.max(1, Math.floor(options.windowSec));
  const safeBucket = options.bucket.replace(/[^a-z0-9:_-]/gi, "_").slice(0, 60);
  const safeId = options.identifier.replace(/[^a-z0-9.:_@-]/gi, "_").slice(0, 120) || "anon";
  const key = `${safeBucket}:${safeId}`;

  const admin = getSupabaseAdminClient();
  let allowRestFallback = false;

  if (admin) {
    try {
      const rpcFn = (admin as unknown as {
        rpc?: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
      }).rpc;

      if (typeof rpcFn === "function") {
        const { data: rpcData, error: rpcError } = await rpcFn.call(admin, "captenly_check_rate_limit", {
          p_key: key,
          p_limit: limit,
          p_window_sec: windowSec,
        });
        const row = Array.isArray(rpcData)
          ? (rpcData[0] as { allowed?: boolean; remaining?: number; retry_after_sec?: number } | undefined)
          : (rpcData as { allowed?: boolean; remaining?: number; retry_after_sec?: number } | null);
        if (!rpcError && row && typeof row.allowed === "boolean") {
          return {
            allowed: row.allowed,
            remaining: Math.max(0, Number(row.remaining ?? 0)),
            retryAfterSec: Math.max(1, Number(row.retry_after_sec ?? windowSec)),
            backend: "supabase_rpc",
          };
        }
        // Only allow non-atomic REST fallback when RPC hasn't been migrated yet or PG isn't configured
        if (rpcError && (rpcError.code === "42883" || rpcError.code === "PGRST202")) {
          allowRestFallback = true;
        }
      } else {
        allowRestFallback = true;
      }
    } catch {
      allowRestFallback = true;
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `insert into public.captenly_rate_limits (key, hit_count, reset_at, updated_at)
       values ($1, 1, now() + ($2::text || ' seconds')::interval, now())
       on conflict (key) do update set
         hit_count = case
           when public.captenly_rate_limits.reset_at <= now() then 1
           else public.captenly_rate_limits.hit_count + 1
         end,
         reset_at = case
           when public.captenly_rate_limits.reset_at <= now()
             then now() + ($2::text || ' seconds')::interval
           else public.captenly_rate_limits.reset_at
         end,
         updated_at = now()
       returning hit_count, greatest(1, ceil(extract(epoch from (reset_at - now()))))::int as retry_after_sec`,
      [key, String(windowSec)]
    );
    const row = rows[0] as { hit_count?: number; retry_after_sec?: number } | undefined;
    const hitCount = Number(row?.hit_count ?? 1);
    const retryAfterSec = Math.max(1, Number(row?.retry_after_sec ?? windowSec));
    return { hitCount, retryAfterSec };
  });

  if (pgRes.ok) {
    return {
      allowed: pgRes.value.hitCount <= limit,
      remaining: Math.max(0, limit - pgRes.value.hitCount),
      retryAfterSec: pgRes.value.retryAfterSec,
      backend: "postgres",
    };
  }

  if (admin && (allowRestFallback || getPostgresCandidates().length === 0)) {
    try {
      const nowMs = Date.now();
      const { data, error } = await admin
        .from("captenly_rate_limits")
        .select("hit_count, reset_at")
        .eq("key", key)
        .limit(1);

      if (!error) {
        const existing = Array.isArray(data)
          ? (data[0] as { hit_count?: number; reset_at?: string } | undefined)
          : undefined;
        const existingResetMs = existing?.reset_at ? Date.parse(existing.reset_at) : 0;
        const windowExpired = !existing || !Number.isFinite(existingResetMs) || existingResetMs <= nowMs;
        const nextCount = windowExpired ? 1 : Number(existing.hit_count || 0) + 1;
        const nextResetMs = windowExpired ? nowMs + windowSec * 1000 : existingResetMs;
        const nextResetIso = new Date(nextResetMs).toISOString();

        const { error: upsertErr } = await admin.from("captenly_rate_limits").upsert(
          {
            key,
            hit_count: nextCount,
            reset_at: nextResetIso,
            updated_at: new Date(nowMs).toISOString(),
          },
          { onConflict: "key" }
        );

        if (!upsertErr) {
          const retryAfterSec = Math.max(1, Math.ceil((nextResetMs - nowMs) / 1000));
          return {
            allowed: nextCount <= limit,
            remaining: Math.max(0, limit - nextCount),
            retryAfterSec,
            backend: "supabase_rest",
          };
        }
        if (upsertErr.code !== "42P01" && upsertErr.code !== "PGRST205") {
          warnOnceMissingRateLimit(upsertErr.code || "supabase_upsert_error");
        }
      } else if (error.code !== "42P01" && error.code !== "PGRST205") {
        warnOnceMissingRateLimit(error.code || "supabase_read_error");
      }
    } catch {
      // Fall through to fail-closed / fail-open check
    }
  }

  if (options.failClosed) {
    warnOnceMissingRateLimit(pgRes.errorCode || "rate_limit_fail_closed");
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: windowSec,
      backend: "fail_closed",
    };
  }

  if (pgRes.errorCode === "missing_postgres_url") {
    return {
      allowed: true,
      remaining: limit,
      retryAfterSec: windowSec,
      backend: "unconfigured_fail_open",
    };
  }

  warnOnceMissingRateLimit(pgRes.errorCode);
  return {
    allowed: true,
    remaining: limit,
    retryAfterSec: windowSec,
    backend: "unmigrated_fail_open",
  };
}

export function rateLimitExceededResponse(
  retryAfterSec: number,
  messageAr = "تم تجاوز الحد المسموح للطلبات مؤقتاً. يرجى المحاولة بعد قليل."
): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      persisted: false,
      error: "rate_limited",
      retryAfterSec,
      messageAr,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
        "X-RateLimit-Remaining": "0",
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
