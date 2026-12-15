export function isMissingRelationError(err: { code?: string | null } | null | undefined): boolean {
  return err?.code === "42P01" || err?.code === "PGRST205";
}

export function isMissingColumnError(err: { code?: string | null } | null | undefined): boolean {
  return err?.code === "42703" || err?.code === "PGRST204";
}

export function isUniqueViolationError(err: { code?: string | null } | null | undefined): boolean {
  return err?.code === "23505";
}

/**
 * Shared Supabase REST -> PostgreSQL fallback execution helper (Q-1).
 */
export async function runRestThenPg<T>(options: {
  tryRest: () => Promise<{ ok: true; value: T } | { ok: false; errorCode?: string }>;
  tryPg: () => Promise<{ ok: true; value: T } | { ok: false; errorCode?: string }>;
}): Promise<{ ok: true; value: T; via: "rest" | "pg" } | { ok: false; errorCode: string }> {
  let restCode = "rest_failed";
  try {
    const rest = await options.tryRest();
    if (rest.ok) {
      return { ok: true, value: rest.value, via: "rest" };
    }
    if (rest.errorCode) restCode = rest.errorCode;
  } catch {
    // fall through to PG
  }

  const pg = await options.tryPg();
  if (pg.ok) {
    return { ok: true, value: pg.value, via: "pg" };
  }
  return { ok: false, errorCode: pg.errorCode || restCode };
}
