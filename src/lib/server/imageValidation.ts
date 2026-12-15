export type DetectedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif"
  | "image/avif"
  | "image/x-icon";

/**
 * Verifies raw file header magic bytes rather than trusting client-declared MIME strings.
 */
export function detectImageMagicBytes(
  bytes: Uint8Array,
  options?: { allowIco?: boolean }
): DetectedImageMime | null {
  if (!bytes || bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // GIF87a / GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif";
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  // AVIF: ....ftypavif / avis / mif1
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (brand === "avif" || brand === "avis" || brand === "mif1") {
      return "image/avif";
    }
  }

  // ICO (optional, used only for upstream favicon responses)
  if (
    options?.allowIco &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return "image/x-icon";
  }

  return null;
}

const ALLOWED_DATA_URL_MIMES = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
]);

export function parseAndValidateDataUrlImage(
  dataUrl: unknown,
  maxBytes = 2 * 1024 * 1024
): { mime: DetectedImageMime; bytes: Buffer } | null {
  if (typeof dataUrl !== "string") return null;
  const trimmed = dataUrl.trim();
  const match = trimmed.match(/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;

  const rawDeclared = match[1].toLowerCase();
  if (!ALLOWED_DATA_URL_MIMES.has(rawDeclared)) return null;

  const cleaned = match[2].replace(/\s+/g, "");
  if (!cleaned) return null;
  const estimatedBytes = Math.ceil((cleaned.length * 3) / 4);
  if (estimatedBytes > maxBytes + 128) return null;

  const bytes = Buffer.from(cleaned, "base64");
  if (bytes.length === 0 || bytes.length > maxBytes) return null;

  const detected = detectImageMagicBytes(bytes);
  if (!detected) return null;

  const normalizedDeclared = rawDeclared === "image/jpg" ? "image/jpeg" : rawDeclared;
  if (detected !== normalizedDeclared) return null;

  return { mime: detected, bytes };
}

export function validateImageInput(
  raw: unknown,
  options?: { maxBytes?: number; maxUrlLength?: number }
): { ok: true; value: string } | { ok: false; reason: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, value: "" };
  }
  if (typeof raw !== "string") {
    return { ok: false, reason: "invalid_image_type" };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: "" };
  }

  if (trimmed.startsWith("data:")) {
    const parsed = parseAndValidateDataUrlImage(trimmed, options?.maxBytes ?? 1_500_000);
    if (!parsed) {
      return { ok: false, reason: "invalid_data_url_image" };
    }
    return { ok: true, value: trimmed };
  }

  const maxUrlLength = options?.maxUrlLength ?? 2048;
  if (trimmed.length > maxUrlLength) {
    return { ok: false, reason: "image_url_too_long" };
  }

  // Relative same-origin path (e.g. /api/supabase/media?..., /images/...)
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return { ok: true, value: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const allowHttp = process.env.NODE_ENV !== "production";
    if (parsed.protocol === "https:" || (allowHttp && parsed.protocol === "http:")) {
      return { ok: true, value: trimmed };
    }
  } catch {
    // invalid URL
  }

  return { ok: false, reason: "invalid_image_url" };
}
