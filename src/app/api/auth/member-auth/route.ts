import { NextResponse } from "next/server";
import crypto from "crypto";
import type { AccountRole, UserSocialLinks } from "@/types/captenly";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getAuthInstance } from "@/auth";
import {
  attachMemberSessionCookie,
  bumpMemberSessionVersion,
  clearMemberSessionCookie,
  getServerCaller,
} from "@/lib/memberSession";
import { recordAdminAuditEvent } from "@/lib/server/adminAuditLog";
import { getDeterministicCoachId } from "@/lib/coachProvisioning";
import { deleteCoachByMemberOrIdInDb, ensureSelfRegisteredCoachInDb } from "@/lib/server/coachDb";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

type OtpPurpose = "email_verify" | "login" | "password_reset";

const MIN_PASSWORD_LEN = 8;
const MAX_PASSWORD_LEN = 128;
const OTP_MAX_ATTEMPTS = 5;
const MEMBER_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateServerMemberCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += MEMBER_CODE_ALPHABET[bytes[i] & 31];
  }
  return `CAP-M-${suffix}`;
}

function isValidSignupEmail(raw: string): boolean {
  return /^[^\s@%]+@[^\s@%]+\.[^\s@%]+$/.test(raw) && raw.length <= 254;
}

function validatePasswordPolicy(pw: string): { ok: boolean; messageAr?: string } {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD_LEN) {
    return {
      ok: false,
      messageAr: `كلمة المرور يجب أن لا تقل عن ${MIN_PASSWORD_LEN} أحرف.`,
    };
  }
  if (pw.length > MAX_PASSWORD_LEN) {
    return {
      ok: false,
      messageAr: `كلمة المرور يجب أن لا تتجاوز ${MAX_PASSWORD_LEN} حرفاً.`,
    };
  }
  return { ok: true };
}

function isRowEmailVerified(row: Record<string, unknown> | null | undefined): boolean {
  if (!row) return false;
  const social = row.social_links as Record<string, unknown> | undefined;
  if (social && social._emailVerified === false) return false;
  const hasEmail = typeof row.email === "string" && row.email.trim().length > 0;
  if (!hasEmail && row.needs_onboarding === false) return true;
  if (row.email_verified === false) return false;
  return true;
}

function normalizePhoneDigits(phone?: string | null): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain: string, storedHash?: string | null): boolean {
  if (!storedHash || !plain || plain.length > MAX_PASSWORD_LEN) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hexKey, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const globalForOtpSecret = globalThis as unknown as { __captenlyOtpDevSecret?: string };

function getOtpHmacSecret(): string | null {
  const configured = (process.env.AUTH_SECRET || process.env.CAPTENLY_OTP_SECRET || "").trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return null;
  if (!globalForOtpSecret.__captenlyOtpDevSecret) {
    globalForOtpSecret.__captenlyOtpDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return globalForOtpSecret.__captenlyOtpDevSecret;
}

function hashOtp(
  otp: string,
  targetKey: string,
  purpose: OtpPurpose = "password_reset"
): string | null {
  const secret = getOtpHmacSecret();
  if (!secret) return null;
  return crypto
    .createHmac("sha256", secret)
    .update(`${purpose}:${targetKey}:${otp}`)
    .digest("hex");
}

function hashLegacyOtp(otp: string, targetKey: string): string | null {
  const secret = getOtpHmacSecret();
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update(`${targetKey}:${otp}`).digest("hex");
}

async function clearOtpInDb(
  memberCode: string,
  extra?: { markEmailVerified?: boolean; existingSocialLinks?: Record<string, unknown> }
): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const fullPatch: Record<string, unknown> = {
    otp_code_hash: null,
    otp_expires_at: null,
    otp_purpose: null,
    otp_attempts: 0,
    updated_at: nowIso,
  };
  const fallbackPatch: Record<string, unknown> = {
    otp_code_hash: null,
    otp_expires_at: null,
    updated_at: nowIso,
  };

  if (extra?.markEmailVerified) {
    const cleanedSocial = { ...(extra.existingSocialLinks || {}) };
    delete cleanedSocial._emailVerified;
    fullPatch.email_verified = true;
    fullPatch.email_verified_at = nowIso;
    fullPatch.social_links = cleanedSocial;
    fallbackPatch.social_links = cleanedSocial;
  }

  if (admin) {
    const { error } = await admin
      .from("captenly_profiles")
      .update(fullPatch)
      .eq("member_code", memberCode);
    if (!error) return true;
    if (error.code === "42703" || error.code === "PGRST204") {
      const retry = await admin
        .from("captenly_profiles")
        .update(fallbackPatch)
        .eq("member_code", memberCode);
      if (!retry.error) return true;
    }
  }

  const pgRes = await withPgClient(async (client) => {
    try {
      if (extra?.markEmailVerified) {
        await client.query(
          `update public.captenly_profiles
              set otp_code_hash = null,
                  otp_expires_at = null,
                  otp_purpose = null,
                  otp_attempts = 0,
                  email_verified = true,
                  email_verified_at = now(),
                  social_links = $2::jsonb,
                  updated_at = now()
            where member_code = $1`,
          [memberCode, JSON.stringify(fullPatch.social_links || {})]
        );
      } else {
        await client.query(
          `update public.captenly_profiles
              set otp_code_hash = null,
                  otp_expires_at = null,
                  otp_purpose = null,
                  otp_attempts = 0,
                  updated_at = now()
            where member_code = $1`,
          [memberCode]
        );
      }
      return true;
    } catch {
      await client.query(
        `update public.captenly_profiles
            set otp_code_hash = null,
                otp_expires_at = null,
                updated_at = now()
          where member_code = $1`,
        [memberCode]
      );
      return true;
    }
  });
  return pgRes.ok;
}

async function recordFailedOtpAttempt(
  memberCode: string,
  currentAttempts: number
): Promise<{ invalidated: boolean }> {
  const nextAttempts = Math.max(0, Number(currentAttempts || 0)) + 1;
  if (nextAttempts >= OTP_MAX_ATTEMPTS) {
    await clearOtpInDb(memberCode);
    return { invalidated: true };
  }

  const admin = getSupabaseAdminClient();
  if (admin) {
    const { error } = await admin
      .from("captenly_profiles")
      .update({ otp_attempts: nextAttempts })
      .eq("member_code", memberCode);
    if (!error) return { invalidated: false };
    if (error.code === "42703" || error.code === "PGRST204") {
      // Legacy schema without otp_attempts column: fail safe by clearing OTP on first mismatch
      await clearOtpInDb(memberCode);
      return { invalidated: true };
    }
  }

  const pgRes = await withPgClient(async (client) => {
    await client.query(
      `update public.captenly_profiles set otp_attempts = $2 where member_code = $1`,
      [memberCode, nextAttempts]
    );
    return true;
  });
  if (!pgRes.ok) {
    await clearOtpInDb(memberCode);
    return { invalidated: true };
  }
  return { invalidated: false };
}

function constantTimeStrEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function stripInternalSocialKeys(raw?: Record<string, unknown> | null): UserSocialLinks {
  const clean: UserSocialLinks = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const [k, v] of Object.entries(raw)) {
    if (!k.startsWith("_") && typeof v === "string" && v.trim()) {
      (clean as Record<string, string>)[k] = v;
    }
  }
  return clean;
}

function sanitizeProfileRow(row: Record<string, unknown>) {
  const socialLinks = (row.social_links || {}) as Record<string, unknown>;
  const roleStr = String(row.role || "adult_athlete");
  const linkedFacilityId =
    typeof socialLinks._linkedFacilityId === "string" ? socialLinks._linkedFacilityId : undefined;
  const linkedCoachId =
    typeof socialLinks._linkedCoachId === "string"
      ? socialLinks._linkedCoachId
      : roleStr === "coach" && row.member_code
        ? getDeterministicCoachId(String(row.member_code))
        : undefined;

  return {
    id: String(row.id || `user-${row.member_code || "member"}`),
    memberCode: String(row.member_code || ""),
    email: typeof row.email === "string" ? row.email : undefined,
    fullNameAr: String(row.full_name_ar || "عضو كابتنلي"),
    role: roleStr,
    phone: typeof row.phone === "string" ? row.phone : "",
    city: typeof row.city === "string" && row.city.trim() ? row.city : "كل مصر",
    governorate: typeof row.governorate === "string" ? row.governorate : "مصر",
    avatarUrl: typeof row.avatar_url === "string" ? row.avatar_url : undefined,
    authProvider: (row.auth_provider === "google" ? "google" : "phone_otp") as "google" | "phone_otp",
    hasParentSupervision: Boolean(row.has_parent_supervision),
    needsOnboarding: Boolean(row.needs_onboarding),
    bioAr: typeof row.bio_ar === "string" ? row.bio_ar : undefined,
    socialLinks,
    linkedFacilityId,
    linkedCoachId,
    hasPassword: Boolean(row.password_hash),
  };
}

async function findProfileByQuery(queryRaw: string): Promise<{
  row: Record<string, unknown> | null;
  dbAvailable: boolean;
}> {
  const q = queryRaw.trim();
  const isEmail = q.includes("@");
  const isCode = /^CAP-/i.test(q);
  const phoneTail = normalizePhoneDigits(q);
  const admin = getSupabaseAdminClient();

  if (admin) {
    try {
      let dbQuery = admin.from("captenly_profiles").select("*").limit(1);
      if (isEmail) {
        dbQuery = dbQuery.eq("email", q.toLowerCase());
      } else if (isCode) {
        dbQuery = dbQuery.eq("member_code", q.toUpperCase());
      } else if (/^\d{8,10}$/.test(phoneTail)) {
        dbQuery = dbQuery.ilike("phone", `%${phoneTail}`);
      } else {
        dbQuery = dbQuery.eq("member_code", q.toUpperCase());
      }
      const { data, error } = await dbQuery;
      if (!error) {
        return {
          row: Array.isArray(data) && data.length > 0 ? (data[0] as Record<string, unknown>) : null,
          dbAvailable: true,
        };
      }
    } catch {
      // Fall through to pg
    }
  }

  const pgRes = await withPgClient(async (client) => {
    if (isEmail) {
      const { rows } = await client.query(
        `select * from public.captenly_profiles where lower(email) = $1 limit 1`,
        [q.toLowerCase()]
      );
      return (rows[0] as Record<string, unknown>) || null;
    }
    if (isCode) {
      const { rows } = await client.query(
        `select * from public.captenly_profiles where upper(member_code) = $1 limit 1`,
        [q.toUpperCase()]
      );
      return (rows[0] as Record<string, unknown>) || null;
    }
    if (phoneTail.length >= 8) {
      const { rows } = await client.query(
        `select * from public.captenly_profiles where regexp_replace(coalesce(phone, ''), '\\D', '', 'g') like $1 order by updated_at desc limit 1`,
        [`%${phoneTail}`]
      );
      return (rows[0] as Record<string, unknown>) || null;
    }
    return null;
  });

  if (pgRes.ok) {
    return { row: pgRes.value, dbAvailable: true };
  }
  return { row: null, dbAvailable: false };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendExternalOtpIfConfigured(params: {
  email?: string;
  phone?: string;
  fullNameAr: string;
  otp: string;
  purpose?: OtpPurpose;
  emailOnly?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<{ delivered: boolean; channel?: "email" | "sms"; detailAr?: string }> {
  const fetchImpl = params.fetchImpl || fetch;
  const timeoutMs = params.timeoutMs ?? 8000;
  const resendKey = process.env.RESEND_API_KEY;
  const purpose = params.purpose || "password_reset";
  const subjectText =
    purpose === "email_verify"
      ? "تأكيد البريد الإلكتروني لحساب كابتنلي — Captenly"
      : purpose === "login"
        ? "رمز تسجيل الدخول إلى كابتنلي — Captenly"
        : "رمز التحقق لاستعادة حساب كابتنلي — Captenly";
  const introText =
    purpose === "email_verify"
      ? "رمز تأكيد بريدك الإلكتروني وتفعيل حسابك في كابتنلي هو:"
      : purpose === "login"
        ? "رمز تسجيل الدخول الخاص بحسابك في كابتنلي هو:"
        : "رمز التحقق الخاص باستعادة حسابك في كابتنلي هو:";

  if (resendKey && params.email && params.email.includes("@")) {
    try {
      const fromEmail = process.env.RESEND_FROM_EMAIL || "Captenly <no-reply@captenly.com>";
      const safeName = escapeHtml(params.fullNameAr);
      const res = await fetchWithTimeout(
        "https://api.resend.com/emails",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [params.email],
            subject: subjectText,
            html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.8">
            <h2>مرحباً ${safeName}</h2>
            <p>${introText}</p>
            <p style="font-size:28px;font-weight:900;letter-spacing:4px">${params.otp}</p>
            <p>صلاحية الرمز 10 دقائق فقط. لا تشاركه مع أي شخص.</p>
          </div>`,
          }),
        },
        fetchImpl,
        timeoutMs
      );
      if (res.ok) {
        return {
          delivered: true,
          channel: "email",
          detailAr: `تم إرسال رمز التحقق بنجاح إلى بريدك الإلكتروني (${params.email}).`,
        };
      }
    } catch {
      // fall through
    }
  }

  if (params.emailOnly) {
    return { delivered: false };
  }

  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_FROM_NUMBER;
  if (twilioSid && twilioToken && twilioFrom && params.phone) {
    const cleanPhone = params.phone.replace(/\D/g, "");
    const e164 = cleanPhone.startsWith("20") ? `+${cleanPhone}` : cleanPhone.startsWith("0") ? `+2${cleanPhone}` : `+${cleanPhone}`;
    try {
      const form = new URLSearchParams({
        To: e164,
        From: twilioFrom,
        Body: `رمز التحقق الخاص بحسابك في كابتنلي (Captenly): ${params.otp} — صالح لمدة 10 دقائق.`,
      });
      const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");
      const res = await fetchWithTimeout(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${authHeader}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: form.toString(),
        },
        fetchImpl,
        timeoutMs
      );
      if (res.ok) {
        return {
          delivered: true,
          channel: "sms",
          detailAr: "تم إرسال رسالة SMS تحتوي على رمز التحقق إلى رقم هاتفك.",
        };
      }
    } catch {
      // fall through
    }
  }

  return { delivered: false };
}

export async function GET() {
  const caller = await getServerCaller().catch(() => ({ authenticated: false, isAdmin: false, memberCode: undefined }));
  const enforced = process.env.NODE_ENV === "production" || Boolean(getSupabaseAdminClient());
  return NextResponse.json(
    {
      ok: true,
      authenticated: Boolean(caller.authenticated),
      memberCode: caller.authenticated && caller.memberCode ? caller.memberCode : null,
      enforced,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action || "");

    const ipLimitMap: Record<string, { limit: number; windowSec: number }> = {
      login: { limit: 10, windowSec: 60 },
      register: { limit: 5, windowSec: 600 },
      request_otp: { limit: 5, windowSec: 300 },
      verify_otp: { limit: 10, windowSec: 300 },
      reset_password: { limit: 5, windowSec: 300 },
    };
    const ipPolicy = ipLimitMap[action] || { limit: 20, windowSec: 60 };
    const rl = await enforceRateLimit({
      bucket: `auth:member:${action || "unknown"}`,
      identifier: getClientIp(request),
      limit: ipPolicy.limit,
      windowSec: ipPolicy.windowSec,
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSec);
    }

    if (action === "purge_non_owner_accounts") {
      await recordAdminAuditEvent({
        actorIp: getClientIp(request),
        action: "purge_non_owner_accounts_blocked",
        targetType: "system",
      });
      return NextResponse.json(
        {
          ok: false,
          error: "endpoint_removed",
          messageAr: "تمت إزالة نقطة تصفية الحسابات من تطبيق الإنتاج لأسباب أمنية.",
        },
        { status: 403 }
      );
    }

    if (action === "register") {
      const fullNameAr = String(body.fullNameAr || "").trim();
      const phone = String(body.phone || "").trim();
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = String(body.password || "");
      const city = String(body.city || "").trim() || "كل مصر";
      const governorate = String(body.governorate || "").trim() || "مصر";
      const rawRole = String(body.role || "adult_athlete");
      // C-5: Self-signup only allows standard member roles; coach/facility_manager require verified role-claims approval.
      const role: AccountRole = rawRole === "parent" ? "parent" : "adult_athlete";
      const hasParentSupervision = Boolean(body.hasParentSupervision) || role === "parent";

      if (!fullNameAr) {
        return NextResponse.json(
          { ok: false, reason: "invalid_input", messageAr: "يرجى إدخال الاسم بالكامل." },
          { status: 400 }
        );
      }
      if (!email || !isValidSignupEmail(email)) {
        return NextResponse.json(
          {
            ok: false,
            reason: "missing_email",
            messageAr: "البريد الإلكتروني مطلوب بصيغة صحيحة لتأكيد وتفعيل الحساب.",
          },
          { status: 400 }
        );
      }
      const pwCheck = validatePasswordPolicy(password);
      if (!pwCheck.ok) {
        return NextResponse.json(
          { ok: false, reason: "invalid_password", messageAr: pwCheck.messageAr },
          { status: 400 }
        );
      }

      const acctRl = await enforceRateLimit({
        bucket: "auth:register:email",
        identifier: email,
        limit: 5,
        windowSec: 600,
        failClosed: true,
      });
      if (!acctRl.allowed) {
        return rateLimitExceededResponse(acctRl.retryAfterSec);
      }

      const existingEmail = await findProfileByQuery(email);
      if (!existingEmail.dbAvailable) {
        return NextResponse.json(
          {
            ok: false,
            persisted: false,
            reason: "database_not_configured",
            messageAr: "قاعدة البيانات غير متصلة حالياً لتسجيل الحسابات.",
          },
          { status: 503 }
        );
      }
      if (existingEmail.row && isRowEmailVerified(existingEmail.row)) {
        return NextResponse.json(
          {
            ok: false,
            reason: "already_exists",
            messageAr: "هذا البريد الإلكتروني مسجل بالفعل على كابتنلي. استخدم صفحة تسجيل الدخول.",
          },
          { status: 409 }
        );
      }

      // Server-generated high-entropy memberCode; never trust client-supplied memberCode on signup
      let memberCode =
        existingEmail.row && typeof existingEmail.row.member_code === "string"
          ? existingEmail.row.member_code.trim().toUpperCase()
          : generateServerMemberCode();
      if (!existingEmail.row) {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const existingCode = await findProfileByQuery(memberCode);
          if (!existingCode.row) break;
          memberCode = generateServerMemberCode();
        }
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const otpHash = hashOtp(otp, memberCode, "email_verify");
      if (!otpHash) {
        return NextResponse.json(
          {
            ok: false,
            deliveryUnavailable: true,
            messageAr: "مفتاح تشفير OTP غير مضبوط في بيئة الإنتاج.",
          },
          { status: 503 }
        );
      }
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const delivery = await sendExternalOtpIfConfigured({
        email,
        fullNameAr,
        otp,
        purpose: "email_verify",
        emailOnly: true,
      });

      if (!delivery.delivered) {
        return NextResponse.json(
          {
            ok: false,
            deliveryUnavailable: true,
            hasGoogleOption: true,
            messageAr:
              "تعذر إرسال رمز تأكيد البريد الإلكتروني حالياً. يرجى المحاولة لاحقاً أو التسجيل عبر حساب Google.",
          },
          { status: 503 }
        );
      }

      const passwordHash = hashPassword(password);
      const existingSocial =
        existingEmail.row?.social_links && typeof existingEmail.row.social_links === "object"
          ? ({ ...(existingEmail.row.social_links as Record<string, unknown>) })
          : {};
      delete existingSocial._linkedCoachId;
      delete existingSocial._linkedFacilityId;
      const initialSocialLinks: Record<string, unknown> = {
        ...existingSocial,
        _emailVerified: false,
      };
      const nowIso = new Date().toISOString();

      const admin = getSupabaseAdminClient();
      let persisted = false;
      if (admin) {
        const baseFields = {
          member_code: memberCode,
          email,
          full_name_ar: fullNameAr,
          role,
          phone: phone || null,
          city,
          governorate,
          auth_provider: "phone_otp",
          has_parent_supervision: hasParentSupervision,
          needs_onboarding: false,
          social_links: initialSocialLinks,
          password_hash: passwordHash,
          otp_code_hash: otpHash,
          otp_expires_at: expiresAt,
          updated_at: nowIso,
        };
        const fullFields = {
          ...baseFields,
          email_verified: false,
          email_verified_at: null,
          otp_purpose: "email_verify",
          otp_attempts: 0,
        };

        if (existingEmail.row) {
          const upd = await admin
            .from("captenly_profiles")
            .update(fullFields)
            .eq("member_code", memberCode);
          if (!upd.error) {
            persisted = true;
          } else if (upd.error.code === "42703" || upd.error.code === "PGRST204") {
            const retry = await admin
              .from("captenly_profiles")
              .update(baseFields)
              .eq("member_code", memberCode);
            persisted = !retry.error;
          }
        } else {
          const ins = await admin.from("captenly_profiles").insert(fullFields);
          if (!ins.error) {
            persisted = true;
          } else if (ins.error.code === "42703" || ins.error.code === "PGRST204") {
            const retry = await admin.from("captenly_profiles").insert(baseFields);
            if (!retry.error) persisted = true;
            else if (
              retry.error.code === "23505" ||
              String(retry.error.message || "").toLowerCase().includes("duplicate")
            ) {
              return NextResponse.json(
                { ok: false, reason: "already_exists", messageAr: "الحساب مسجل بالفعل." },
                { status: 409 }
              );
            }
          } else if (
            ins.error.code === "23505" ||
            String(ins.error.message || "").toLowerCase().includes("duplicate")
          ) {
            return NextResponse.json(
              { ok: false, reason: "already_exists", messageAr: "الحساب مسجل بالفعل." },
              { status: 409 }
            );
          }
        }
      }

      if (!persisted) {
        const pgRes = await withPgClient(async (client) => {
          try {
            if (existingEmail.row) {
              await client.query(
                `update public.captenly_profiles
                    set full_name_ar = $2,
                        role = $3,
                        phone = $4,
                        city = $5,
                        governorate = $6,
                        auth_provider = 'phone_otp',
                        has_parent_supervision = $7,
                        needs_onboarding = false,
                        social_links = $8::jsonb,
                        password_hash = $9,
                        otp_code_hash = $10,
                        otp_expires_at = $11,
                        email_verified = false,
                        email_verified_at = null,
                        otp_purpose = 'email_verify',
                        otp_attempts = 0,
                        updated_at = now()
                  where member_code = $1`,
                [
                  memberCode,
                  fullNameAr,
                  role,
                  phone || null,
                  city,
                  governorate,
                  hasParentSupervision,
                  JSON.stringify(initialSocialLinks),
                  passwordHash,
                  otpHash,
                  expiresAt,
                ]
              );
              return true;
            }
            const { rowCount } = await client.query(
              `insert into public.captenly_profiles
                (member_code, email, full_name_ar, role, phone, city, governorate, auth_provider, has_parent_supervision, needs_onboarding, social_links, password_hash, otp_code_hash, otp_expires_at, email_verified, otp_purpose, otp_attempts, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,'phone_otp',$8,false,$9::jsonb,$10,$11,$12,false,'email_verify',0,now())
               on conflict (member_code) do nothing`,
              [
                memberCode,
                email,
                fullNameAr,
                role,
                phone || null,
                city,
                governorate,
                hasParentSupervision,
                JSON.stringify(initialSocialLinks),
                passwordHash,
                otpHash,
                expiresAt,
              ]
            );
            return (rowCount ?? 0) > 0;
          } catch {
            if (existingEmail.row) {
              await client.query(
                `update public.captenly_profiles
                    set full_name_ar = $2,
                        role = $3,
                        phone = $4,
                        city = $5,
                        governorate = $6,
                        auth_provider = 'phone_otp',
                        has_parent_supervision = $7,
                        needs_onboarding = false,
                        social_links = $8::jsonb,
                        password_hash = $9,
                        otp_code_hash = $10,
                        otp_expires_at = $11,
                        updated_at = now()
                  where member_code = $1`,
                [
                  memberCode,
                  fullNameAr,
                  role,
                  phone || null,
                  city,
                  governorate,
                  hasParentSupervision,
                  JSON.stringify(initialSocialLinks),
                  passwordHash,
                  otpHash,
                  expiresAt,
                ]
              );
              return true;
            }
            const { rowCount } = await client.query(
              `insert into public.captenly_profiles
                (member_code, email, full_name_ar, role, phone, city, governorate, auth_provider, has_parent_supervision, needs_onboarding, social_links, password_hash, otp_code_hash, otp_expires_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,'phone_otp',$8,false,$9::jsonb,$10,$11,$12,now())
               on conflict (member_code) do nothing`,
              [
                memberCode,
                email,
                fullNameAr,
                role,
                phone || null,
                city,
                governorate,
                hasParentSupervision,
                JSON.stringify(initialSocialLinks),
                passwordHash,
                otpHash,
                expiresAt,
              ]
            );
            return (rowCount ?? 0) > 0;
          }
        });
        persisted = pgRes.ok && Boolean(pgRes.value);
      }

      if (!persisted) {
        return NextResponse.json(
          {
            ok: false,
            persisted: false,
            reason: "persist_failed",
            messageAr: "تعذر حفظ الحساب المبدئي في قاعدة البيانات حالياً.",
          },
          { status: 503 }
        );
      }

      // C-5: Never issue session cookie before email OTP verification!
      return NextResponse.json(
        {
          ok: true,
          persisted: true,
          verificationRequired: true,
          channel: "email",
          email,
          memberCode,
          messageAr: `تم إرسال رمز تأكيد مكون من 6 أرقام إلى بريدك الإلكتروني (${email}). أدخله لتفعيل حسابك.`,
        },
        { status: 201 }
      );
    }

    if (action === "login") {
      const query = String(body.query || "").trim();
      const password = String(body.password || "");
      if (!query || !password) {
        return NextResponse.json(
          { ok: false, reason: "missing_credentials", messageAr: "يرجى إدخال كود العضوية أو الهاتف أو البريد وكلمة المرور." },
          { status: 400 }
        );
      }

      const acctRl = await enforceRateLimit({
        bucket: "auth:login:account",
        identifier: query.toLowerCase().slice(0, 100),
        limit: 8,
        windowSec: 300,
        failClosed: true,
      });
      if (!acctRl.allowed) {
        return rateLimitExceededResponse(acctRl.retryAfterSec);
      }

      if (password.length > MAX_PASSWORD_LEN) {
        return NextResponse.json(
          { ok: false, reason: "invalid_credentials", messageAr: "بيانات الدخول غير صحيحة." },
          { status: 401 }
        );
      }

      const found = await findProfileByQuery(query);
      if (!found.dbAvailable) {
        return NextResponse.json(
          {
            ok: false,
            reason: "database_not_configured",
            messageAr: "قاعدة البيانات غير متصلة حالياً للتحقق من كلمة المرور.",
          },
          { status: 503 }
        );
      }

      const storedHash =
        found.row && typeof found.row.password_hash === "string" ? found.row.password_hash : "";
      if (!found.row || !storedHash || !verifyPassword(password, storedHash)) {
        return NextResponse.json(
          { ok: false, reason: "invalid_credentials", messageAr: "بيانات الدخول غير صحيحة." },
          { status: 401 }
        );
      }

      if (!isRowEmailVerified(found.row)) {
        return NextResponse.json(
          {
            ok: false,
            reason: "email_not_verified",
            verificationRequired: true,
            messageAr: "يرجى تأكيد بريدك الإلكتروني أولاً باستخدام رمز التحقق المرسل إليك.",
          },
          { status: 403 }
        );
      }

      const profile = sanitizeProfileRow(found.row);
      if (profile.role === "coach") {
        await ensureSelfRegisteredCoachInDb({
          memberCode: profile.memberCode,
          fullNameAr: profile.fullNameAr,
          city: profile.city,
          governorate: profile.governorate,
          phone: profile.phone,
          email: profile.email,
          avatarUrl: profile.avatarUrl,
          bioAr: profile.bioAr,
          socialLinks: stripInternalSocialKeys(profile.socialLinks),
          linkedCoachId: profile.linkedCoachId,
        }).catch(() => {});
      }
      const foundSv =
        Number(found.row.session_version ?? (found.row.social_links as Record<string, unknown> | undefined)?._sessionVersion ?? 1) || 1;
      const res = NextResponse.json({
        ok: true,
        profile,
      });
      return attachMemberSessionCookie(res, {
        memberCode: profile.memberCode,
        role: (profile.role as AccountRole) || "adult_athlete",
        sv: foundSv,
        email: profile.email,
        phone: profile.phone,
        linkedFacilityId: profile.linkedFacilityId,
        linkedCoachId: profile.linkedCoachId,
      });
    }

    if (action === "google_login") {
      // Security remediation (F-001): never trust client-supplied body.email or simulated preview flag.
      if (body.isSimulatedPreview === true) {
        return NextResponse.json(
          {
            ok: false,
            reason: "preview_disabled",
            messageAr: "وضع المعاينة غير مصرح به لتسجيل الدخول عبر Google.",
          },
          { status: 401 }
        );
      }

      const authInstance = getAuthInstance();
      const session = authInstance ? await authInstance.auth() : null;
      const sessionEmail = session?.user?.email?.trim().toLowerCase();
      if (!sessionEmail || !sessionEmail.includes("@")) {
        return NextResponse.json(
          {
            ok: false,
            reason: "oauth_session_required",
            messageAr: "تسجيل الدخول عبر Google يتطلب جلسة OAuth موثقة من الخادم.",
          },
          { status: 401 }
        );
      }
      const cleanEmail = sessionEmail;

      const incomingName =
        (typeof body.fullNameAr === "string" ? body.fullNameAr.trim() : "") ||
        session?.user?.name?.trim() ||
        cleanEmail.split("@")[0] ||
        "عضو كابتنلي";
      const incomingAvatar =
        (typeof body.avatarUrl === "string" ? body.avatarUrl.trim() : "") ||
        session?.user?.image?.trim() ||
        null;

      const existing = await findProfileByQuery(cleanEmail);
      if (!existing.dbAvailable) {
        return NextResponse.json(
          { ok: false, reason: "database_not_configured" },
          { status: 503 }
        );
      }

      if (existing.row && !Boolean(existing.row.needs_onboarding)) {
        const existingCode = String(existing.row.member_code || "").trim().toUpperCase();
        const wasUnverified = !isRowEmailVerified(existing.row);
        const existingRole = String(existing.row.role || "adult_athlete");
        const existingSocial = (existing.row.social_links || {}) as Record<string, unknown>;
        const needsAvatarBackfill = !existing.row.avatar_url && Boolean(incomingAvatar);
        const needsCoachLinkBackfill =
          !wasUnverified &&
          existingRole === "coach" &&
          typeof existingSocial._linkedCoachId !== "string" &&
          Boolean(existingCode);
        const derivedCoachId = needsCoachLinkBackfill ? getDeterministicCoachId(existingCode) : undefined;
        let nextSocialLinks: Record<string, unknown> = derivedCoachId
          ? { ...existingSocial, _linkedCoachId: derivedCoachId }
          : { ...existingSocial };
        let effectiveRole = existingRole;

        if (wasUnverified) {
          // C-5 pre-hijacking defense: clear attacker-set password, OTP, and unverified role
          delete nextSocialLinks._emailVerified;
          if (existingRole !== "super_admin") {
            effectiveRole = existingRole === "parent" ? "parent" : "adult_athlete";
            delete nextSocialLinks._linkedCoachId;
            delete nextSocialLinks._linkedFacilityId;
          }
        }

        const needsVerificationBackfill = existing.row.email_verified !== true;

        if (
          (wasUnverified || needsAvatarBackfill || needsCoachLinkBackfill || needsVerificationBackfill) &&
          existingCode
        ) {
          const nowIso = new Date().toISOString();
          const patchPayload: Record<string, unknown> = {
            updated_at: nowIso,
          };
          const fallbackPatch: Record<string, unknown> = {
            updated_at: nowIso,
          };
          if (needsAvatarBackfill) {
            patchPayload.avatar_url = incomingAvatar;
            fallbackPatch.avatar_url = incomingAvatar;
          }
          if (needsCoachLinkBackfill || wasUnverified) {
            patchPayload.social_links = nextSocialLinks;
            fallbackPatch.social_links = nextSocialLinks;
          }
          if (wasUnverified) {
            patchPayload.password_hash = null;
            patchPayload.otp_code_hash = null;
            patchPayload.otp_expires_at = null;
            patchPayload.otp_purpose = null;
            patchPayload.otp_attempts = 0;
            patchPayload.auth_provider = "google";
            patchPayload.role = effectiveRole;
            patchPayload.email_verified = true;
            patchPayload.email_verified_at = nowIso;

            fallbackPatch.password_hash = null;
            fallbackPatch.otp_code_hash = null;
            fallbackPatch.otp_expires_at = null;
            fallbackPatch.auth_provider = "google";
            fallbackPatch.role = effectiveRole;
          } else if (needsVerificationBackfill) {
            patchPayload.email_verified = true;
            patchPayload.email_verified_at = nowIso;
          }

          const admin = getSupabaseAdminClient();
          let updated = false;
          if (admin) {
            const { error } = await admin
              .from("captenly_profiles")
              .update(patchPayload)
              .eq("member_code", existingCode);
            if (!error) {
              updated = true;
            } else if (error.code === "42703" || error.code === "PGRST204") {
              const retry = await admin
                .from("captenly_profiles")
                .update(fallbackPatch)
              .eq("member_code", existingCode);
              updated = !retry.error;
            }
          }
          if (!updated) {
            await withPgClient(async (client) => {
              try {
                if (wasUnverified) {
                  await client.query(
                    `update public.captenly_profiles
                        set avatar_url = coalesce(avatar_url, $2),
                            social_links = $3::jsonb,
                            password_hash = null,
                            otp_code_hash = null,
                            otp_expires_at = null,
                            otp_purpose = null,
                            otp_attempts = 0,
                            auth_provider = 'google',
                            role = $4,
                            email_verified = true,
                            email_verified_at = now(),
                            updated_at = now()
                      where upper(member_code) = upper($1)`,
                    [existingCode, incomingAvatar, JSON.stringify(nextSocialLinks), effectiveRole]
                  );
                } else {
                  await client.query(
                    `update public.captenly_profiles
                        set avatar_url = coalesce(avatar_url, $2),
                            social_links = $3::jsonb,
                            email_verified = true,
                            email_verified_at = coalesce(email_verified_at, now()),
                            updated_at = now()
                      where upper(member_code) = upper($1)`,
                    [existingCode, incomingAvatar, JSON.stringify(nextSocialLinks)]
                  );
                }
              } catch {
                await client.query(
                  `update public.captenly_profiles
                      set avatar_url = coalesce(avatar_url, $2),
                          social_links = $3::jsonb,
                          ${wasUnverified ? "password_hash = null, otp_code_hash = null, otp_expires_at = null, auth_provider = 'google', role = $4," : ""}
                          updated_at = now()
                    where upper(member_code) = upper($1)`,
                  wasUnverified
                    ? [existingCode, incomingAvatar, JSON.stringify(nextSocialLinks), effectiveRole]
                    : [existingCode, incomingAvatar, JSON.stringify(nextSocialLinks)]
                );
              }
              return true;
            });
          }
        }

        const profile = sanitizeProfileRow({
          ...existing.row,
          role: effectiveRole,
          ...(wasUnverified ? { password_hash: null, auth_provider: "google" } : {}),
          social_links: nextSocialLinks,
          avatar_url: existing.row.avatar_url || incomingAvatar || undefined,
        });
        if (profile.role === "coach") {
          await ensureSelfRegisteredCoachInDb({
            memberCode: profile.memberCode,
            fullNameAr: profile.fullNameAr,
            city: profile.city,
            governorate: profile.governorate,
            phone: profile.phone,
            email: profile.email || cleanEmail,
            avatarUrl: profile.avatarUrl,
            bioAr: profile.bioAr,
            socialLinks: stripInternalSocialKeys(profile.socialLinks),
            linkedCoachId: profile.linkedCoachId,
          }).catch(() => {});
        }
        const existingSv =
          Number(existing.row.session_version ?? (existing.row.social_links as Record<string, unknown> | undefined)?._sessionVersion ?? 1) || 1;
        const res = NextResponse.json({
          ok: true,
          persisted: true,
          isNewUser: false,
          ...(wasUnverified ? { passwordClearedForSecurity: true } : {}),
          profile,
        });
        return attachMemberSessionCookie(res, {
          memberCode: profile.memberCode,
          role: (profile.role as AccountRole) || "adult_athlete",
          sv: existingSv,
          email: profile.email || cleanEmail,
          phone: profile.phone,
          linkedFacilityId: profile.linkedFacilityId,
          linkedCoachId: profile.linkedCoachId,
        });
      }

      // First-time Google user (or user who has not completed onboarding yet):
      // Do NOT insert into captenly_profiles until /auth/onboarding submits role selection.
      const staleRowCode =
        existing.row && typeof existing.row.member_code === "string"
          ? existing.row.member_code.trim().toUpperCase()
          : "";
      const staleWasUnverified = Boolean(existing.row && !isRowEmailVerified(existing.row));
      if (staleWasUnverified && staleRowCode) {
        const admin = getSupabaseAdminClient();
        if (admin) {
          await admin
            .from("captenly_profiles")
            .update({ password_hash: null, otp_code_hash: null, otp_expires_at: null })
            .eq("member_code", staleRowCode);
        }
      }
      let chosenCode = staleRowCode || generateServerMemberCode();
      if (!staleRowCode) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const codeCheck = await findProfileByQuery(chosenCode);
          if (!codeCheck.row) break;
          chosenCode = generateServerMemberCode();
        }
      }

      const pendingProfile = {
        id: existing.row?.id
          ? String(existing.row.id)
          : `google-${cleanEmail.replace(/[^a-z0-9]/g, "-")}`,
        memberCode: chosenCode,
        email: cleanEmail,
        fullNameAr: incomingName,
        role: "adult_athlete",
        phone: typeof existing.row?.phone === "string" ? existing.row.phone : "",
        city: "كل مصر",
        governorate: "مصر",
        avatarUrl: incomingAvatar || undefined,
        authProvider: "google" as const,
        hasParentSupervision: false,
        needsOnboarding: true,
        socialLinks: {},
        hasPassword: staleWasUnverified ? false : Boolean(existing.row?.password_hash),
      };

      return NextResponse.json({
        ok: true,
        persisted: false,
        isNewUser: true,
        ...(staleWasUnverified ? { passwordClearedForSecurity: true } : {}),
        profile: pendingProfile,
      });
    }

    if (action === "delete_account") {
      const caller = await getServerCaller();
      if (!caller.authenticated) {
        return NextResponse.json(
          { ok: false, error: "unauthorized", messageAr: "يرجى تسجيل الدخول أولاً لتنفيذ حذف الحساب." },
          { status: 401 }
        );
      }

      if (body.confirmDelete !== true) {
        return NextResponse.json(
          {
            ok: false,
            error: "confirmation_required",
            messageAr: "يرجى تأكيد رغبتك في حذف الحساب نهائياً.",
          },
          { status: 400 }
        );
      }

      const reqCode = typeof body.memberCode === "string" ? body.memberCode.trim().toUpperCase() : "";
      const reqEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const callerCode = typeof caller.memberCode === "string" ? caller.memberCode.trim().toUpperCase() : "";
      const callerEmail = typeof caller.email === "string" ? caller.email.trim().toLowerCase() : "";

      if (!caller.isAdmin) {
        if (reqCode && (!callerCode || reqCode !== callerCode)) {
          return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
        }
        if (reqEmail && (!callerEmail || reqEmail !== callerEmail)) {
          return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
        }
      }

      const targetCode = caller.isAdmin ? reqCode || callerCode : callerCode;
      const targetEmail = caller.isAdmin ? reqEmail || callerEmail : callerEmail;

      const lookupQuery = targetCode || targetEmail;
      if (!lookupQuery) {
        return NextResponse.json(
          { ok: false, error: "missing_identity", messageAr: "تعذر تحديد هوية الحساب للحذف." },
          { status: 400 }
        );
      }

      const found = await findProfileByQuery(lookupQuery);
      if (!found.dbAvailable) {
        return NextResponse.json(
          {
            ok: false,
            error: "db_unavailable",
            messageAr: "تعذر التحقق من الحساب في قاعدة البيانات حالياً. يرجى المحاولة لاحقاً.",
          },
          { status: 503 }
        );
      }

      if (found.row && !caller.isAdmin) {
        const rowCode = String(found.row.member_code || "").trim().toUpperCase();
        const rowEmail = String(found.row.email || "").trim().toLowerCase();
        if (targetCode && rowCode !== targetCode) {
          return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
        }
        if (!targetCode && targetEmail && rowEmail !== targetEmail) {
          return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
        }
      }

      const effectiveCode = (
        (found.row?.member_code ? String(found.row.member_code) : targetCode) || ""
      )
        .trim()
        .toUpperCase();
      const effectiveEmail = (
        (found.row?.email ? String(found.row.email) : targetEmail) || ""
      )
        .trim()
        .toLowerCase();
      const profileId = found.row?.id ? String(found.row.id) : "";

      if (!caller.isAdmin) {
        const password = typeof body.password === "string" ? body.password : "";
        const otpCode = typeof body.otpCode === "string" ? body.otpCode.trim() : "";

        const storedPasswordHash =
          typeof found.row?.password_hash === "string" ? found.row.password_hash : "";
        const hasValidPassword = Boolean(
          storedPasswordHash && password && verifyPassword(password, storedPasswordHash)
        );

        const storedOtpHash =
          typeof found.row?.otp_code_hash === "string" ? found.row.otp_code_hash : "";
        const otpExpiresAtMs = found.row?.otp_expires_at
          ? new Date(String(found.row.otp_expires_at)).getTime()
          : 0;
        const storedOtpPurpose =
          typeof found.row?.otp_purpose === "string"
            ? (found.row.otp_purpose as OtpPurpose)
            : undefined;
        const expectedOtpHash =
          effectiveCode && otpCode.length >= 6
            ? hashOtp(otpCode, effectiveCode, storedOtpPurpose || "password_reset")
            : null;
        const legacyOtpHash =
          !storedOtpPurpose && effectiveCode && otpCode.length >= 6
            ? hashLegacyOtp(otpCode, effectiveCode)
            : null;
        const hasValidOtp = Boolean(
          storedOtpHash &&
            otpExpiresAtMs >= Date.now() &&
            ((expectedOtpHash && constantTimeStrEquals(storedOtpHash, expectedOtpHash)) ||
              (legacyOtpHash && constantTimeStrEquals(storedOtpHash, legacyOtpHash)))
        );

        let hasValidOAuth = false;
        const matchEmail = effectiveEmail || targetEmail;
        if (matchEmail) {
          try {
            const authInstance = getAuthInstance();
            const oauthSession = authInstance ? await authInstance.auth() : null;
            const sessionEmail =
              typeof oauthSession?.user?.email === "string"
                ? oauthSession.user.email.trim().toLowerCase()
                : "";
            hasValidOAuth = Boolean(sessionEmail && sessionEmail === matchEmail);
          } catch {
            hasValidOAuth = false;
          }
        }

        const isGoogleProfile = found.row?.auth_provider === "google";
        const reauthenticated = storedPasswordHash
          ? hasValidPassword || hasValidOtp || (isGoogleProfile && hasValidOAuth)
          : hasValidOAuth || hasValidOtp;

        if (!reauthenticated) {
          return NextResponse.json(
            {
              ok: false,
              error: "reauth_required",
              messageAr:
                "يرجى إدخال كلمة المرور الحالية أو رمز التحقق أو إعادة تسجيل الدخول عبر Google لتأكيد حذف الحساب.",
            },
            { status: 401 }
          );
        }
      }

      const athleteIdSet = new Set<string>(
        [profileId].filter((id) => Boolean(id && id !== "persona-guest"))
      );

      const admin = getSupabaseAdminClient();
      if (admin) {
        try {
          if (effectiveCode) {
            const { data: children } = await admin
              .from("captenly_minor_athletes")
              .select("id")
              .eq("parent_member_code", effectiveCode);
            if (Array.isArray(children)) {
              for (const c of children) {
                if (c?.id) athleteIdSet.add(String(c.id));
              }
            }
          }

          const athleteIds = Array.from(athleteIdSet);
          if (effectiveCode) {
            await admin.from("captenly_pb_records").delete().eq("member_code", effectiveCode);
            await admin.from("captenly_skill_evaluations").delete().eq("member_code", effectiveCode);
            await admin.from("captenly_minor_athletes").delete().eq("parent_member_code", effectiveCode);
            await admin.from("captenly_user_prefs").delete().eq("member_code", effectiveCode);
            await admin.from("captenly_notifications").delete().eq("member_code", effectiveCode);
            await admin.from("captenly_role_claims").delete().eq("applicant_member_code", effectiveCode);
            await admin.from("captenly_session_ledgers").delete().eq("member_code", effectiveCode);
            await admin.from("captenly_leads").delete().eq("member_code", effectiveCode);
            await admin.from("captenly_profiles").delete().eq("member_code", effectiveCode);
          }
          if (athleteIds.length > 0) {
            await admin.from("captenly_pb_records").delete().in("athlete_id", athleteIds);
            await admin.from("captenly_skill_evaluations").delete().in("athlete_id", athleteIds);
            await admin.from("captenly_session_ledgers").delete().in("athlete_id", athleteIds);
          }
          if (effectiveEmail) {
            await admin.from("captenly_role_claims").delete().eq("applicant_email", effectiveEmail);
            await admin.from("captenly_profiles").delete().eq("email", effectiveEmail);
          }
        } catch {
          // fall through to pg cleanup as safety net
        }
      }

      await withPgClient(async (client) => {
        const safeExec = async (sql: string, params: unknown[]) => {
          try {
            await client.query(sql, params);
          } catch {
            // ignore missing optional table
          }
        };

        if (effectiveCode) {
          try {
            const { rows: childRows } = await client.query(
              `select id from public.captenly_minor_athletes where upper(parent_member_code) = upper($1)`,
              [effectiveCode]
            );
            for (const r of childRows) {
              if (r?.id) athleteIdSet.add(String(r.id));
            }
          } catch {
            // ignore if minor table not initialized
          }
        }

        const athleteIds = Array.from(athleteIdSet);
        if (effectiveCode) {
          await safeExec(`delete from public.captenly_pb_records where upper(member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_skill_evaluations where upper(member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_minor_athletes where upper(parent_member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_user_prefs where upper(member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_notifications where upper(member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_role_claims where upper(applicant_member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_session_ledgers where upper(member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_leads where upper(member_code) = upper($1)`, [effectiveCode]);
          await safeExec(`delete from public.captenly_profiles where upper(member_code) = upper($1)`, [effectiveCode]);
        }
        if (athleteIds.length > 0) {
          await safeExec(`delete from public.captenly_pb_records where athlete_id = any($1::text[])`, [athleteIds]);
          await safeExec(`delete from public.captenly_skill_evaluations where athlete_id = any($1::text[])`, [athleteIds]);
          await safeExec(`delete from public.captenly_session_ledgers where athlete_id = any($1::text[])`, [athleteIds]);
        }
        if (effectiveEmail) {
          await safeExec(`delete from public.captenly_role_claims where lower(applicant_email) = lower($1)`, [effectiveEmail]);
          await safeExec(`delete from public.captenly_profiles where lower(email) = lower($1)`, [effectiveEmail]);
        }
        return true;
      });

      const foundSocial = (found.row?.social_links || {}) as Record<string, unknown>;
      const linkedCoachId =
        typeof foundSocial._linkedCoachId === "string" ? foundSocial._linkedCoachId : undefined;
      await deleteCoachByMemberOrIdInDb({
        memberCode: effectiveCode,
        coachId: linkedCoachId,
      }).catch(() => {});

      if (caller.isAdmin) {
        await recordAdminAuditEvent({
          actorEmail: caller.email,
          actorMemberCode: caller.memberCode,
          actorIp: getClientIp(request),
          action: "admin_delete_account",
          targetType: "profile",
          targetId: effectiveCode || effectiveEmail || undefined,
        });
      }

      const res = NextResponse.json({ ok: true, deleted: true, memberCode: effectiveCode || undefined });
      return clearMemberSessionCookie(res, true);
    }

    if (action === "logout") {
      const caller = await getServerCaller().catch(() => null);
      if (caller?.authenticated && caller.memberCode) {
        await bumpMemberSessionVersion(caller.memberCode).catch(() => null);
      }
      return clearMemberSessionCookie(NextResponse.json({ ok: true }), true);
    }

    if (action === "verify_otp") {
      const query = String(body.query || "").trim();
      const otpCode = String(body.otpCode || "").trim();
      const rawPurpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
      if (rawPurpose === "password_reset") {
        return NextResponse.json(
          { ok: false, error: "invalid_otp_purpose", messageAr: "رمز استعادة كلمة المرور يُستخدم فقط في صفحة إعادة التعيين." },
          { status: 400 }
        );
      }

      if (!query || otpCode.length < 6) {
        return NextResponse.json(
          { ok: false, messageAr: "يرجى إدخال رمز التحقق المكون من 6 أرقام." },
          { status: 400 }
        );
      }

      const acctRl = await enforceRateLimit({
        bucket: "auth:verify_otp:account",
        identifier: query.toLowerCase().slice(0, 100),
        limit: 5,
        windowSec: 600,
        failClosed: true,
      });
      if (!acctRl.allowed) {
        return rateLimitExceededResponse(acctRl.retryAfterSec);
      }

      const found = await findProfileByQuery(query);
      if (!found.dbAvailable) {
        return NextResponse.json(
          { ok: false, messageAr: "قاعدة البيانات غير متصلة حالياً للتحقق من الرمز." },
          { status: 503 }
        );
      }
      if (!found.row) {
        return NextResponse.json(
          { ok: false, messageAr: "رمز التحقق غير صحيح أو منتهي الصلاحية." },
          { status: 401 }
        );
      }

      const memberCode = String(found.row.member_code || "");
      const currentAttempts = Number(found.row.otp_attempts ?? 0);
      if (currentAttempts >= OTP_MAX_ATTEMPTS) {
        await clearOtpInDb(memberCode);
        return NextResponse.json(
          {
            ok: false,
            error: "otp_attempts_exceeded",
            messageAr: "تم تجاوز الحد الأقصى لمحاولات إدخال الرمز. يرجى طلب رمز جديد.",
          },
          { status: 429 }
        );
      }

      const requestedPurpose: OtpPurpose =
        rawPurpose === "email_verify" || rawPurpose === "login"
          ? rawPurpose
          : !isRowEmailVerified(found.row)
            ? "email_verify"
            : "login";

      const storedOtpHash = typeof found.row.otp_code_hash === "string" ? found.row.otp_code_hash : "";
      const storedPurpose =
        typeof found.row.otp_purpose === "string" ? found.row.otp_purpose : undefined;
      const expiresAtMs = found.row.otp_expires_at ? new Date(String(found.row.otp_expires_at)).getTime() : 0;
      const expectedOtpHash = hashOtp(otpCode, memberCode, requestedPurpose);

      if (
        !storedOtpHash ||
        !expectedOtpHash ||
        expiresAtMs < Date.now() ||
        (storedPurpose && storedPurpose !== requestedPurpose) ||
        !constantTimeStrEquals(storedOtpHash, expectedOtpHash)
      ) {
        const failRes = await recordFailedOtpAttempt(memberCode, currentAttempts);
        if (failRes.invalidated) {
          return NextResponse.json(
            {
              ok: false,
              error: "otp_attempts_exceeded",
              messageAr: "تم تجاوز الحد الأقصى لمحاولات إدخال الرمز. يرجى طلب رمز جديد.",
            },
            { status: 429 }
          );
        }
        return NextResponse.json(
          { ok: false, messageAr: "رمز التحقق غير صحيح أو منتهي الصلاحية." },
          { status: 401 }
        );
      }

      // H-5: Always invalidate OTP immediately after successful verification (single-use)
      const existingSocial =
        found.row.social_links && typeof found.row.social_links === "object"
          ? (found.row.social_links as Record<string, unknown>)
          : {};
      await clearOtpInDb(memberCode, {
        markEmailVerified: requestedPurpose === "email_verify",
        existingSocialLinks: existingSocial,
      });

      const cleanedSocial = { ...existingSocial };
      if (requestedPurpose === "email_verify") delete cleanedSocial._emailVerified;
      const profile = sanitizeProfileRow({ ...found.row, social_links: cleanedSocial });
      const verifiedSv =
        Number(found.row.session_version ?? existingSocial._sessionVersion ?? 1) || 1;
      const res = NextResponse.json({
        ok: true,
        verified: requestedPurpose === "email_verify",
        profile,
      });
      return attachMemberSessionCookie(res, {
        memberCode: profile.memberCode,
        role: (profile.role as AccountRole) || "adult_athlete",
        sv: verifiedSv,
        email: profile.email,
        phone: profile.phone,
        linkedFacilityId: profile.linkedFacilityId,
        linkedCoachId: profile.linkedCoachId,
      });
    }

    if (action === "request_otp") {
      const query = String(body.query || "").trim();
      const rawPurpose = typeof body.purpose === "string" ? body.purpose.trim() : "";
      const purpose: OtpPurpose =
        rawPurpose === "email_verify" || rawPurpose === "login" || rawPurpose === "password_reset"
          ? rawPurpose
          : "password_reset";

      if (!query) {
        return NextResponse.json(
          { ok: false, messageAr: "يرجى إدخال البريد الإلكتروني أو رقم الهاتف." },
          { status: 400 }
        );
      }

      const acctRl = await enforceRateLimit({
        bucket: "auth:request_otp:account",
        identifier: query.toLowerCase().slice(0, 100),
        limit: 3,
        windowSec: 300,
        failClosed: true,
      });
      if (!acctRl.allowed) {
        return rateLimitExceededResponse(acctRl.retryAfterSec);
      }

      const found = await findProfileByQuery(query);
      if (!found.dbAvailable) {
        return NextResponse.json(
          { ok: false, deliveryUnavailable: true, messageAr: "قاعدة البيانات غير متصلة حالياً." },
          { status: 503 }
        );
      }
      if (!found.row) {
        // H-5 anti-enumeration: never reveal whether an email/phone exists
        return NextResponse.json({
          ok: true,
          messageAr: "إذا كان هناك حساب مرتبط بهذه البيانات، فقد تم إرسال رمز التحقق إليه.",
        });
      }

      const memberCode = String(found.row.member_code || "");
      const otp = String(crypto.randomInt(100000, 1000000));
      const otpHash = hashOtp(otp, memberCode, purpose);
      if (!otpHash) {
        return NextResponse.json(
          { ok: false, deliveryUnavailable: true, messageAr: "مفتاح تشفير OTP غير مضبوط في بيئة الإنتاج." },
          { status: 503 }
        );
      }
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const delivery = await sendExternalOtpIfConfigured({
        email: typeof found.row.email === "string" ? found.row.email : undefined,
        phone: typeof found.row.phone === "string" ? found.row.phone : undefined,
        fullNameAr: String(found.row.full_name_ar || "عضو كابتنلي"),
        otp,
        purpose,
        emailOnly: purpose === "email_verify",
      });

      if (!delivery.delivered) {
        return NextResponse.json(
          {
            ok: false,
            deliveryUnavailable: true,
            hasGoogleOption: Boolean(found.row.email),
            messageAr:
              "إرسال رمز التحقق (OTP) يتطلب تفعيل مفتاح بريد أو رسائل SMS في متغيرات البيئة (RESEND_API_KEY أو Twilio). إذا كان حسابك مرتبطاً بـ Google، سجّل الدخول عبر Google أولاً ثم عيّن كلمة مرور جديدة من صفحة الأمان.",
          },
          { status: 503 }
        );
      }

      const admin = getSupabaseAdminClient();
      let saved = false;
      if (admin) {
        const { error } = await admin
          .from("captenly_profiles")
          .update({
            otp_code_hash: otpHash,
            otp_expires_at: expiresAt,
            otp_purpose: purpose,
            otp_attempts: 0,
          })
          .eq("member_code", memberCode);
        if (!error) {
          saved = true;
        } else if (error.code === "42703" || error.code === "PGRST204") {
          const retry = await admin
            .from("captenly_profiles")
            .update({ otp_code_hash: otpHash, otp_expires_at: expiresAt })
            .eq("member_code", memberCode);
          saved = !retry.error;
        }
      }
      if (!saved) {
        const pgSave = await withPgClient(async (client) => {
          try {
            const res = await client.query(
              `update public.captenly_profiles
                  set otp_code_hash = $2,
                      otp_expires_at = $3,
                      otp_purpose = $4,
                      otp_attempts = 0
                where member_code = $1`,
              [memberCode, otpHash, expiresAt, purpose]
            );
            return (res.rowCount ?? 0) > 0;
          } catch {
            const res = await client.query(
              `update public.captenly_profiles set otp_code_hash = $2, otp_expires_at = $3 where member_code = $1`,
              [memberCode, otpHash, expiresAt]
            );
            return (res.rowCount ?? 0) > 0;
          }
        });
        saved = pgSave.ok && Boolean(pgSave.value);
      }

      if (!saved) {
        return NextResponse.json(
          {
            ok: false,
            deliveryUnavailable: true,
            messageAr: "تعذر حفظ رمز التحقق على الخادم حالياً.",
          },
          { status: 503 }
        );
      }

      return NextResponse.json({
        ok: true,
        channel: delivery.channel,
        messageAr: delivery.detailAr,
      });
    }

    if (action === "reset_password") {
      const newPassword = String(body.newPassword || "");
      const query = String(body.query || "").trim();
      const otpCode = String(body.otpCode || "").trim();
      const pwCheck = validatePasswordPolicy(newPassword);
      if (!pwCheck.ok) {
        return NextResponse.json(
          { ok: false, messageAr: pwCheck.messageAr },
          { status: 400 }
        );
      }

      const authInstance = getAuthInstance();
      const session = authInstance ? await authInstance.auth() : null;
      const verifiedEmail = session?.user?.email?.toLowerCase();

      if (verifiedEmail && !otpCode) {
        const foundBySession = await findProfileByQuery(verifiedEmail);
        if (!foundBySession.dbAvailable || !foundBySession.row) {
          return NextResponse.json(
            { ok: false, messageAr: "لم يتم العثور على الحساب المرتبط بجلسة Google الحالية." },
            { status: 404 }
          );
        }
        const memberCode = String(foundBySession.row.member_code || "");
        const newHash = hashPassword(newPassword);
        const admin = getSupabaseAdminClient();
        let updated = false;
        if (admin) {
          const { error } = await admin
            .from("captenly_profiles")
            .update({
              password_hash: newHash,
              otp_code_hash: null,
              otp_expires_at: null,
              otp_purpose: null,
              otp_attempts: 0,
              updated_at: new Date().toISOString(),
            })
            .eq("member_code", memberCode);
          if (!error) {
            updated = true;
          } else if (error.code === "42703" || error.code === "PGRST204") {
            const retry = await admin
              .from("captenly_profiles")
              .update({
                password_hash: newHash,
                otp_code_hash: null,
                otp_expires_at: null,
                updated_at: new Date().toISOString(),
              })
              .eq("member_code", memberCode);
            updated = !retry.error;
          }
        }
        if (!updated) {
          const pg = await withPgClient(async (client) => {
            try {
              await client.query(
                `update public.captenly_profiles set password_hash = $2, otp_code_hash = null, otp_expires_at = null, otp_purpose = null, otp_attempts = 0, updated_at = now() where member_code = $1`,
                [memberCode, newHash]
              );
            } catch {
              await client.query(
                `update public.captenly_profiles set password_hash = $2, otp_code_hash = null, otp_expires_at = null, updated_at = now() where member_code = $1`,
                [memberCode, newHash]
              );
            }
            return true;
          });
          updated = pg.ok;
        }
        if (updated && memberCode) {
          await bumpMemberSessionVersion(memberCode).catch(() => null);
        }
        return NextResponse.json({
          ok: updated,
          messageAr: updated ? "تم تعيين كلمة المرور الجديدة بنجاح وتشفيرها في قاعدة البيانات." : "تعذر تحديث كلمة المرور حالياً.",
        });
      }

      if (!query || !otpCode) {
        return NextResponse.json(
          { ok: false, messageAr: "يرجى إدخال رمز التحقق الصحيح المرسل إليك، أو تسجيل الدخول عبر Google لتعيين كلمة مرور جديدة." },
          { status: 400 }
        );
      }

      const acctRl = await enforceRateLimit({
        bucket: "auth:reset_password:account",
        identifier: query.toLowerCase().slice(0, 100),
        limit: 5,
        windowSec: 600,
        failClosed: true,
      });
      if (!acctRl.allowed) {
        return rateLimitExceededResponse(acctRl.retryAfterSec);
      }

      const found = await findProfileByQuery(query);
      if (!found.dbAvailable) {
        return NextResponse.json(
          { ok: false, messageAr: "قاعدة البيانات غير متصلة حالياً." },
          { status: 503 }
        );
      }
      if (!found.row) {
        return NextResponse.json(
          { ok: false, messageAr: "رمز التحقق غير صحيح أو منتهي الصلاحية." },
          { status: 401 }
        );
      }

      const memberCode = String(found.row.member_code || "");
      const currentAttempts = Number(found.row.otp_attempts ?? 0);
      if (currentAttempts >= OTP_MAX_ATTEMPTS) {
        await clearOtpInDb(memberCode);
        return NextResponse.json(
          {
            ok: false,
            error: "otp_attempts_exceeded",
            messageAr: "تم تجاوز الحد الأقصى لمحاولات إدخال الرمز. يرجى طلب رمز جديد.",
          },
          { status: 429 }
        );
      }

      const storedOtpHash = typeof found.row.otp_code_hash === "string" ? found.row.otp_code_hash : "";
      const storedPurpose =
        typeof found.row.otp_purpose === "string" ? found.row.otp_purpose : undefined;
      const expiresAtMs = found.row.otp_expires_at ? new Date(String(found.row.otp_expires_at)).getTime() : 0;
      const expectedOtpHash = hashOtp(otpCode, memberCode, "password_reset");

      if (
        !storedOtpHash ||
        !expectedOtpHash ||
        expiresAtMs < Date.now() ||
        (storedPurpose && storedPurpose !== "password_reset") ||
        !constantTimeStrEquals(storedOtpHash, expectedOtpHash)
      ) {
        const failRes = await recordFailedOtpAttempt(memberCode, currentAttempts);
        if (failRes.invalidated) {
          return NextResponse.json(
            {
              ok: false,
              error: "otp_attempts_exceeded",
              messageAr: "تم تجاوز الحد الأقصى لمحاولات إدخال الرمز. يرجى طلب رمز جديد.",
            },
            { status: 429 }
          );
        }
        return NextResponse.json(
          { ok: false, messageAr: "رمز التحقق غير صحيح أو منتهي الصلاحية." },
          { status: 401 }
        );
      }

      const newHash = hashPassword(newPassword);
      const admin = getSupabaseAdminClient();
      let updated = false;
      if (admin) {
        const { error } = await admin
          .from("captenly_profiles")
          .update({
            password_hash: newHash,
            otp_code_hash: null,
            otp_expires_at: null,
            otp_purpose: null,
            otp_attempts: 0,
            updated_at: new Date().toISOString(),
          })
          .eq("member_code", memberCode);
        if (!error) {
          updated = true;
        } else if (error.code === "42703" || error.code === "PGRST204") {
          const retry = await admin
            .from("captenly_profiles")
            .update({
              password_hash: newHash,
              otp_code_hash: null,
              otp_expires_at: null,
              updated_at: new Date().toISOString(),
            })
            .eq("member_code", memberCode);
          updated = !retry.error;
        }
      }
      if (!updated) {
        const pg = await withPgClient(async (client) => {
          try {
            await client.query(
              `update public.captenly_profiles set password_hash = $2, otp_code_hash = null, otp_expires_at = null, otp_purpose = null, otp_attempts = 0, updated_at = now() where member_code = $1`,
              [memberCode, newHash]
            );
          } catch {
            await client.query(
              `update public.captenly_profiles set password_hash = $2, otp_code_hash = null, otp_expires_at = null, updated_at = now() where member_code = $1`,
              [memberCode, newHash]
            );
          }
          return true;
        });
        updated = pg.ok;
      }
      if (updated && memberCode) {
        await bumpMemberSessionVersion(memberCode).catch(() => null);
      }

      return NextResponse.json({
        ok: updated,
        messageAr: updated ? "تم تغيير كلمة المرور بنجاح." : "حدث خطأ أثناء تحديث كلمة المرور.",
      });
    }

    return NextResponse.json({ ok: false, reason: "unknown_action" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, reason: "invalid_payload" }, { status: 400 });
  }
}
