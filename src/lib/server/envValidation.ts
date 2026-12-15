export interface EnvValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateProductionEnv(
  env: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (env.NODE_ENV !== "production" || env.NEXT_PHASE === "phase-production-build") {
    return { ok: true, errors, warnings };
  }

  const authSecret = (env.AUTH_SECRET || env.NEXTAUTH_SECRET || "").trim();
  if (!authSecret || authSecret.length < 32) {
    errors.push("AUTH_SECRET (or NEXTAUTH_SECRET) must be configured with at least 32 characters in production.");
  }

  const hasSupabaseRest = Boolean(
    (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "").trim() &&
      (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "").trim()
  );
  const hasPg = Boolean(
    (env.POSTGRES_URL || env.POSTGRES_PRISMA_URL || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL || "").trim()
  );
  if (!hasSupabaseRest && !hasPg) {
    errors.push("Database configuration is missing (Supabase service role or POSTGRES_URL/DATABASE_URL required).");
  }

  if (!(env.RESEND_API_KEY || "").trim()) {
    warnings.push("RESEND_API_KEY is not set; email signup/reset OTP delivery will be unavailable.");
  }
  if (!(env.CRON_SECRET || "").trim()) {
    warnings.push("CRON_SECRET is not set; scheduled reminder cron routes will deny access.");
  }
  if (!(env.CAPTENLY_ADMIN_KEY || "").trim() && !(env.CAPTENLY_ADMIN_EMAILS || "").trim()) {
    warnings.push("Neither CAPTENLY_ADMIN_KEY nor CAPTENLY_ADMIN_EMAILS is configured; /admin will stay locked.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}
