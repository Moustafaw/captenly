export function readTrimmedString(
  value: unknown,
  options?: { maxLength?: number; toLowerCase?: boolean; toUpperCase?: boolean }
): string {
  if (typeof value !== "string") return "";
  let clean = value.trim();
  if (options?.maxLength && clean.length > options.maxLength) {
    clean = clean.slice(0, options.maxLength);
  }
  if (options?.toLowerCase) return clean.toLowerCase();
  if (options?.toUpperCase) return clean.toUpperCase();
  return clean;
}

export function readBoundedNumber(
  value: unknown,
  options: { min: number; max: number; round?: boolean }
): number | null {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const bounded = Math.max(options.min, Math.min(options.max, num));
  return options.round ? Math.round(bounded) : bounded;
}

export function readEnum<T extends string>(
  value: unknown,
  allowed: ReadonlySet<T>,
  fallback: T
): T {
  if (typeof value === "string") {
    const clean = value.trim() as T;
    if (allowed.has(clean)) return clean;
  }
  return fallback;
}

export function countHttpUrls(text: string): number {
  if (!text) return 0;
  return (text.match(/https?:\/\/\S+/gi) || []).length;
}

export async function parseJsonBodyBounded(
  request: Request,
  maxBytes = 2_500_000
): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: 400 | 413; error: string }
> {
  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: "invalid_payload" };
  }
  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return { ok: false, status: 413, error: "payload_too_large" };
  }
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: "invalid_payload" };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: "invalid_payload" };
  }
}
