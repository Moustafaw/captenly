import { NextResponse } from "next/server";
import crypto from "crypto";
import { cookies } from "next/headers";
import { getAuthInstance } from "@/auth";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_MS,
  signAdminSessionToken,
  verifyAdminSessionToken,
} from "@/lib/memberSession";
import { recordAdminAuditEvent } from "@/lib/server/adminAuditLog";

export const runtime = "nodejs";

function constantTimeEquals(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

async function isAuthorizedAdmin(): Promise<{
  configured: boolean;
  authorized: boolean;
  reason?: string;
}> {
  const expectedKey = (process.env.CAPTENLY_ADMIN_KEY || "").trim();
  const allowedEmails = (process.env.CAPTENLY_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const configured = expectedKey.length > 0 || allowedEmails.length > 0;
  if (!configured) {
    return { configured: false, authorized: false, reason: "admin_env_not_configured" };
  }

  if (allowedEmails.length > 0) {
    const authInstance = getAuthInstance();
    const session = authInstance ? await authInstance.auth() : null;
    const email = session?.user?.email?.toLowerCase();
    if (email && allowedEmails.includes(email)) {
      return { configured: true, authorized: true };
    }
  }

  if (expectedKey.length > 0) {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value || "";
    if (verifyAdminSessionToken(token)) {
      return { configured: true, authorized: true };
    }
  }

  return { configured: true, authorized: false };
}

export async function GET() {
  const status = await isAuthorizedAdmin();
  return NextResponse.json(status);
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  try {
    const rl = await enforceRateLimit({
      bucket: "auth:admin-verify",
      identifier: ip,
      limit: 5,
      windowSec: 900,
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSec, "تم تجاوز محاولات الدخول الإداري مؤقتاً.");
    }

    const expectedKey = (process.env.CAPTENLY_ADMIN_KEY || "").trim();
    if (!expectedKey) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          authorized: false,
          messageAr: "لم يتم ضبط متغير البيئة CAPTENLY_ADMIN_KEY أو CAPTENLY_ADMIN_EMAILS على الخادم.",
        },
        { status: 503 }
      );
    }

    const body = (await request.json()) as { key?: string };
    const providedKey = String(body.key || "").trim();
    if (!providedKey || !constantTimeEquals(providedKey, expectedKey)) {
      await recordAdminAuditEvent({
        actorIp: ip,
        action: "admin_login_failed",
        targetType: "admin_session",
      });
      return NextResponse.json(
        { ok: false, configured: true, authorized: false, messageAr: "مفتاح الإدارة غير صحيح." },
        { status: 401 }
      );
    }

    const exp = Date.now() + ADMIN_SESSION_TTL_MS;
    const cookieValue = signAdminSessionToken(exp);
    if (!cookieValue) {
      return NextResponse.json(
        { ok: false, configured: false, authorized: false, messageAr: "مفتاح توقيع الجلسة غير مضبوط." },
        { status: 503 }
      );
    }
    await recordAdminAuditEvent({
      actorIp: ip,
      action: "admin_login_success",
      targetType: "admin_session",
    });
    const response = NextResponse.json({ ok: true, configured: true, authorized: true });
    response.cookies.set(ADMIN_COOKIE_NAME, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
    });
    return response;
  } catch {
    return NextResponse.json({ ok: false, reason: "invalid_payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  await recordAdminAuditEvent({
    actorIp: getClientIp(request),
    action: "admin_logout",
    targetType: "admin_session",
  });
  const response = NextResponse.json({ ok: true, authorized: false });
  response.cookies.delete(ADMIN_COOKIE_NAME);
  return response;
}
