import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { AccountRole, FacilityStaffRole } from "@/types/captenly";
import { getAuthInstance } from "@/auth";
import { getAuthSecret } from "@/lib/googleAuthConfig";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";

export const MEMBER_COOKIE_NAME = "captenly_member_session";
export const ADMIN_COOKIE_NAME = "captenly_admin_session";
export const MEMBER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const ADMIN_SESSION_TTL_MS = 4 * 60 * 60 * 1000;

export interface MemberSessionPayload {
  memberCode: string;
  role: AccountRole;
  sv?: number;
  email?: string;
  phone?: string;
  linkedFacilityId?: string;
  linkedCoachId?: string;
  exp: number;
}

export interface ServerCallerContext {
  authenticated: boolean;
  isAdmin: boolean;
  memberCode?: string;
  role?: AccountRole;
  sessionVersion?: number;
  email?: string;
  phone?: string;
  linkedFacilityId?: string;
  linkedCoachId?: string;
}

const globalForSecrets = globalThis as unknown as {
  __captenlyEphemeralSecrets?: Record<string, string>;
};

function getEphemeralDevSecret(slot: string): string {
  if (!globalForSecrets.__captenlyEphemeralSecrets) {
    globalForSecrets.__captenlyEphemeralSecrets = {};
  }
  if (!globalForSecrets.__captenlyEphemeralSecrets[slot]) {
    globalForSecrets.__captenlyEphemeralSecrets[slot] = crypto.randomBytes(32).toString("hex");
  }
  return globalForSecrets.__captenlyEphemeralSecrets[slot];
}

function derivePurposeSecret(baseSecret: string, purpose: string): string {
  return crypto.createHmac("sha256", baseSecret).update(purpose).digest("hex");
}

function getMemberSigningSecret(): string | null {
  const dedicated = (process.env.CAPTENLY_MEMBER_SESSION_SECRET || "").trim();
  if (dedicated) return derivePurposeSecret(dedicated, "captenly:member_session:v2");
  const authSecret = getAuthSecret();
  if (authSecret) return derivePurposeSecret(authSecret, "captenly:member_session:v2");
  if (process.env.NODE_ENV === "production") return null;
  return getEphemeralDevSecret("member_session");
}

function getAdminSigningSecret(): string | null {
  const adminKey = (process.env.CAPTENLY_ADMIN_KEY || "").trim();
  const dedicated = (process.env.CAPTENLY_ADMIN_SESSION_SECRET || "").trim();
  if (dedicated) {
    return derivePurposeSecret(`${dedicated}:${adminKey}`, "captenly:admin_session:v2");
  }
  const authSecret = getAuthSecret();
  if (adminKey && authSecret) {
    return derivePurposeSecret(`${authSecret}:${adminKey}`, "captenly:admin_session:v2");
  }
  if (adminKey) {
    return derivePurposeSecret(adminKey, "captenly:admin_session:v2");
  }
  if (process.env.NODE_ENV === "production") return null;
  return getEphemeralDevSecret("admin_session");
}

export function signAdminSessionToken(exp: number): string | null {
  const adminSecret = getAdminSigningSecret();
  if (!adminSecret || !Number.isFinite(exp)) return null;
  const sig = signValue(`admin:v2:${exp}`, adminSecret);
  return `${exp}.${sig}`;
}

export function verifyAdminSessionToken(token: string): boolean {
  const adminSecret = getAdminSigningSecret();
  if (!adminSecret || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  const expectedSig = signValue(`admin:v2:${exp}`, adminSecret);
  return Boolean(sig && constantTimeEquals(sig, expectedSig));
}

function signValue(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

function constantTimeEquals(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function sanitizeFilterToken(raw: string): string {
  return raw
    .replace(/[,()*%'"\\;\r\n]/g, "")
    .trim()
    .slice(0, 120);
}

export function buildMemberSessionCookieValue(
  input: Omit<MemberSessionPayload, "exp">
): string {
  const secret = getMemberSigningSecret();
  if (!secret) {
    throw new Error("AUTH_SECRET_MISSING_IN_PRODUCTION");
  }
  const payload: MemberSessionPayload = {
    memberCode: input.memberCode.trim().toUpperCase(),
    role: input.role,
    sv: typeof input.sv === "number" && Number.isFinite(input.sv) ? input.sv : 1,
    ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
    ...(input.phone ? { phone: input.phone.trim() } : {}),
    ...(input.linkedFacilityId ? { linkedFacilityId: input.linkedFacilityId.trim() } : {}),
    ...(input.linkedCoachId ? { linkedCoachId: input.linkedCoachId.trim() } : {}),
    exp: Date.now() + MEMBER_SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signValue(encoded, secret);
  return `${encoded}.${sig}`;
}

export function attachMemberSessionCookie(
  response: NextResponse,
  input: Omit<MemberSessionPayload, "exp">
): NextResponse {
  if (!input.memberCode.trim()) return response;
  const secret = getMemberSigningSecret();
  if (!secret) {
    return new Response(
      JSON.stringify({
        ok: false,
        reason: "auth_secret_not_configured",
        messageAr: "مفتاح توقيع الجلسة غير مضبوط على الخادم.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    ) as unknown as NextResponse;
  }
  response.cookies.set(MEMBER_COOKIE_NAME, buildMemberSessionCookieValue(input), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(MEMBER_SESSION_TTL_MS / 1000),
  });
  return response;
}

const NEXTAUTH_SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
  "authjs.callback-url",
  "__Secure-authjs.callback-url",
] as const;

export function clearMemberSessionCookie(
  response: NextResponse,
  clearNextAuthCookies = false
): NextResponse {
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set(MEMBER_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  if (clearNextAuthCookies) {
    for (const name of NEXTAUTH_SESSION_COOKIES) {
      response.cookies.set(name, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: name.startsWith("__Secure-") ? true : isProd,
        path: "/",
        maxAge: 0,
        expires: new Date(0),
      });
    }
  }
  return response;
}

export function clearAllAuthSessionCookies(response: NextResponse): NextResponse {
  return clearMemberSessionCookie(response, true);
}

function verifyMemberToken(token: string): MemberSessionPayload | null {
  const secret = getMemberSigningSecret();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = signValue(encoded, secret);
  if (!constantTimeEquals(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as MemberSessionPayload;
    if (!parsed || typeof parsed.memberCode !== "string" || !Number.isFinite(parsed.exp)) {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

type ProfileClaimsResult =
  | {
      status: "found";
      claims: {
        memberCode?: string;
        role?: AccountRole;
        sessionVersion: number;
        email?: string;
        phone?: string;
        linkedFacilityId?: string;
        linkedCoachId?: string;
      };
    }
  | { status: "not_found" }
  | { status: "db_unconfigured" }
  | { status: "db_error" };

function parseProfileClaimsRow(row: Record<string, unknown>) {
  const socialLinks = (row.social_links || {}) as Record<string, unknown>;
  const colSv = Number(row.session_version);
  const socialSv = Number(socialLinks._sessionVersion);
  const sessionVersion =
    Number.isFinite(colSv) && colSv >= 1
      ? colSv
      : Number.isFinite(socialSv) && socialSv >= 1
        ? socialSv
        : 1;
  return {
    memberCode: typeof row.member_code === "string" ? row.member_code : undefined,
    role: row.role as AccountRole | undefined,
    sessionVersion,
    email: typeof row.email === "string" ? row.email.toLowerCase() : undefined,
    phone: typeof row.phone === "string" ? row.phone : undefined,
    linkedFacilityId:
      typeof socialLinks._linkedFacilityId === "string"
        ? socialLinks._linkedFacilityId
        : typeof socialLinks.linkedFacilityId === "string"
          ? socialLinks.linkedFacilityId
          : undefined,
    linkedCoachId:
      typeof socialLinks._linkedCoachId === "string"
        ? socialLinks._linkedCoachId
        : typeof socialLinks.linkedCoachId === "string"
          ? socialLinks.linkedCoachId
          : undefined,
  };
}

async function lookupProfileClaims(criteria: {
  email?: string;
  memberCode?: string;
}): Promise<ProfileClaimsResult> {
  const cleanEmail = criteria.email?.trim().toLowerCase();
  const cleanCode = criteria.memberCode?.trim().toUpperCase();
  if (!cleanEmail && !cleanCode) return { status: "not_found" };

  let sawDbAttempt = false;
  let sawDbError = false;

  const admin = getSupabaseAdminClient();
  if (admin) {
    sawDbAttempt = true;
    try {
      let query = admin
        .from("captenly_profiles")
        .select("member_code, role, email, phone, social_links, session_version")
        .limit(1);
      query = cleanEmail ? query.eq("email", cleanEmail) : query.eq("member_code", cleanCode!);
      let { data, error } = await query;
      if (error && (error.code === "42703" || error.code === "PGRST204")) {
        let fallbackQ = admin
          .from("captenly_profiles")
          .select("member_code, role, email, phone, social_links")
          .limit(1);
        fallbackQ = cleanEmail ? fallbackQ.eq("email", cleanEmail) : fallbackQ.eq("member_code", cleanCode!);
        const fb = await fallbackQ;
        data = fb.data as typeof data;
        error = fb.error;
      }
      if (!error) {
        const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
        return row ? { status: "found", claims: parseProfileClaimsRow(row) } : { status: "not_found" };
      }
      sawDbError = true;
    } catch {
      sawDbError = true;
    }
  }

  const pgRes = await withPgClient(async (client) => {
    try {
      const sql = cleanEmail
        ? `select member_code, role, email, phone, social_links, session_version from public.captenly_profiles where lower(email) = lower($1) limit 1`
        : `select member_code, role, email, phone, social_links, session_version from public.captenly_profiles where upper(member_code) = upper($1) limit 1`;
      const { rows } = await client.query(sql, [cleanEmail || cleanCode]);
      return rows[0] as Record<string, unknown> | undefined;
    } catch {
      const sql = cleanEmail
        ? `select member_code, role, email, phone, social_links from public.captenly_profiles where lower(email) = lower($1) limit 1`
        : `select member_code, role, email, phone, social_links from public.captenly_profiles where upper(member_code) = upper($1) limit 1`;
      const { rows } = await client.query(sql, [cleanEmail || cleanCode]);
      return rows[0] as Record<string, unknown> | undefined;
    }
  });

  if (pgRes.ok) {
    return pgRes.value
      ? { status: "found", claims: parseProfileClaimsRow(pgRes.value) }
      : { status: "not_found" };
  }

  if (
    pgRes.errorCode &&
    pgRes.errorCode !== "db_not_configured" &&
    pgRes.errorCode !== "missing_postgres_url"
  ) {
    sawDbError = true;
  }

  if (!sawDbAttempt && !sawDbError) {
    return { status: "db_unconfigured" };
  }
  return { status: "db_error" };
}

export async function bumpMemberSessionVersion(memberCode: string): Promise<number | null> {
  const cleanCode = memberCode.trim().toUpperCase();
  if (!cleanCode) return null;
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_profiles")
        .select("session_version, social_links")
        .eq("member_code", cleanCode)
        .limit(1);
      if (!error && Array.isArray(data) && data[0]) {
        const row = data[0] as { session_version?: number; social_links?: Record<string, unknown> };
        const social = row.social_links && typeof row.social_links === "object" ? row.social_links : {};
        const currentSv = Number(row.session_version ?? social._sessionVersion ?? 1) || 1;
        const nextSv = currentSv + 1;
        const { error: updErr } = await admin
          .from("captenly_profiles")
          .update({
            session_version: nextSv,
            social_links: { ...social, _sessionVersion: nextSv },
            updated_at: new Date().toISOString(),
          })
          .eq("member_code", cleanCode);
        if (!updErr) return nextSv;
      } else if (error && (error.code === "42703" || error.code === "PGRST204")) {
        const fb = await admin
          .from("captenly_profiles")
          .select("social_links")
          .eq("member_code", cleanCode)
          .limit(1);
        const social =
          Array.isArray(fb.data) && fb.data[0] && typeof fb.data[0].social_links === "object"
            ? (fb.data[0].social_links as Record<string, unknown>)
            : {};
        const nextSv = (Number(social._sessionVersion ?? 1) || 1) + 1;
        const { error: updErr } = await admin
          .from("captenly_profiles")
          .update({
            social_links: { ...social, _sessionVersion: nextSv },
            updated_at: new Date().toISOString(),
          })
          .eq("member_code", cleanCode);
        if (!updErr) return nextSv;
      }
    } catch {
      // fall through to PG
    }
  }

  const pgRes = await withPgClient(async (client) => {
    try {
      const { rows } = await client.query(
        `update public.captenly_profiles
         set session_version = coalesce(session_version, 1) + 1,
             updated_at = now()
         where upper(member_code) = upper($1)
         returning session_version`,
        [cleanCode]
      );
      return Number((rows[0] as { session_version?: number } | undefined)?.session_version ?? 0) || null;
    } catch {
      const { rows } = await client.query(
        `update public.captenly_profiles
         set social_links = jsonb_set(
           coalesce(social_links, '{}'::jsonb),
           '{_sessionVersion}',
           to_jsonb(coalesce((social_links->>'_sessionVersion')::int, 1) + 1)
         ),
         updated_at = now()
         where upper(member_code) = upper($1)
         returning (social_links->>'_sessionVersion')::int as sv`,
        [cleanCode]
      );
      return Number((rows[0] as { sv?: number } | undefined)?.sv ?? 0) || null;
    }
  });
  return pgRes.ok ? pgRes.value : null;
}

export async function isCallerAdmin(): Promise<boolean> {
  const expectedKey = (process.env.CAPTENLY_ADMIN_KEY || "").trim();
  const allowedEmails = (process.env.CAPTENLY_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (allowedEmails.length > 0) {
    try {
      const authInstance = getAuthInstance();
      const session = authInstance ? await authInstance.auth() : null;
      const email = session?.user?.email?.toLowerCase();
      if (email && allowedEmails.includes(email)) {
        return true;
      }
    } catch {
      // ignore NextAuth lookup failure
    }
  }

  if (expectedKey.length > 0) {
    try {
      const cookieStore = await cookies();
      const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value || "";
      if (verifyAdminSessionToken(token)) {
        return true;
      }
    } catch {
      // cookies() outside request scope
    }
  }

  return false;
}

export async function getServerCaller(): Promise<ServerCallerContext> {
  const isAdmin = await isCallerAdmin();

  let cookiePayload: MemberSessionPayload | null = null;
  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(MEMBER_COOKIE_NAME)?.value || "";
    if (rawCookie) {
      cookiePayload = verifyMemberToken(rawCookie);
    }
  } catch {
    // ignore cookie errors outside request context
  }

  let googleEmail: string | undefined;
  try {
    const authInstance = getAuthInstance();
    const session = authInstance ? await authInstance.auth() : null;
    const rawEmail = session?.user?.email?.trim().toLowerCase();
    if (rawEmail) googleEmail = rawEmail;
  } catch {
    // ignore NextAuth errors
  }

  const cookieMatchesGoogle =
    !cookiePayload ||
    !googleEmail ||
    !cookiePayload.email ||
    cookiePayload.email.toLowerCase() === googleEmail.toLowerCase();

  if (cookiePayload && cookieMatchesGoogle) {
    const dbRes = await lookupProfileClaims({ memberCode: cookiePayload.memberCode });
    if (dbRes.status === "found") {
      const dbClaims = dbRes.claims;
      const cookieSv = typeof cookiePayload.sv === "number" ? cookiePayload.sv : 1;
      if (cookieSv !== dbClaims.sessionVersion) {
        return isAdmin
          ? { authenticated: true, isAdmin: true, role: "super_admin" }
          : { authenticated: false, isAdmin: false };
      }
      return {
        authenticated: true,
        isAdmin,
        memberCode: dbClaims.memberCode || cookiePayload.memberCode,
        role: dbClaims.role || "adult_athlete",
        sessionVersion: dbClaims.sessionVersion,
        email: dbClaims.email || cookiePayload.email || googleEmail,
        phone: dbClaims.phone,
        linkedFacilityId: dbClaims.linkedFacilityId,
        linkedCoachId: dbClaims.linkedCoachId,
      };
    }

    // Fail closed when profile row is deleted/missing or DB errored;
    // allow cookie fallback ONLY outside production when DB is explicitly unconfigured (unit tests).
    if (dbRes.status === "db_unconfigured" && process.env.NODE_ENV !== "production") {
      return {
        authenticated: true,
        isAdmin,
        memberCode: cookiePayload.memberCode,
        role: cookiePayload.role,
        sessionVersion: cookiePayload.sv ?? 1,
        email: cookiePayload.email || googleEmail,
        phone: cookiePayload.phone,
        linkedFacilityId: cookiePayload.linkedFacilityId,
        linkedCoachId: cookiePayload.linkedCoachId,
      };
    }

    const canFallThroughToGoogle =
      dbRes.status === "not_found" &&
      Boolean(googleEmail) &&
      Boolean(cookiePayload.email && cookiePayload.email.toLowerCase() === googleEmail!.toLowerCase());

    if (!canFallThroughToGoogle) {
      return isAdmin
        ? { authenticated: true, isAdmin: true, role: "super_admin" }
        : { authenticated: false, isAdmin: false };
    }
  }

  if (googleEmail) {
    const dbRes = await lookupProfileClaims({ email: googleEmail });
    if (dbRes.status === "found") {
      const dbClaims = dbRes.claims;
      return {
        authenticated: true,
        isAdmin,
        memberCode: dbClaims.memberCode,
        role: dbClaims.role || "adult_athlete",
        sessionVersion: dbClaims.sessionVersion,
        email: googleEmail,
        phone: dbClaims.phone,
        linkedFacilityId: dbClaims.linkedFacilityId,
        linkedCoachId: dbClaims.linkedCoachId,
      };
    }
    if (dbRes.status === "not_found" || (dbRes.status === "db_unconfigured" && process.env.NODE_ENV !== "production")) {
      return {
        authenticated: true,
        isAdmin,
        role: "adult_athlete",
        sessionVersion: 1,
        email: googleEmail,
      };
    }
    return isAdmin
      ? { authenticated: true, isAdmin: true, role: "super_admin" }
      : { authenticated: false, isAdmin: false };
  }

  if (isAdmin) {
    return {
      authenticated: true,
      isAdmin: true,
      role: "super_admin",
    };
  }

  return { authenticated: false, isAdmin: false };
}

type StoredStaffEntry = {
  linkedMemberCode?: string;
  role?: FacilityStaffRole;
  isActive?: boolean;
  invitationStatus?: "pending" | "accepted" | "declined" | "revoked";
};

function isAcceptedStaffMatch(st: StoredStaffEntry, callerCode: string): boolean {
  if (!callerCode || st.isActive === false) return false;
  if (st.invitationStatus && st.invitationStatus !== "accepted") return false;
  return Boolean(st.linkedMemberCode && st.linkedMemberCode.trim().toUpperCase() === callerCode);
}

async function fetchFacilityAccessPayload(facilityId: string): Promise<{
  ownerMemberCode?: string;
  staffMembers: StoredStaffEntry[];
}> {
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data } = await admin
        .from("captenly_facilities")
        .select("payload")
        .eq("id", facilityId)
        .limit(1);
      const row = Array.isArray(data)
        ? (data[0] as { payload?: { ownerMemberCode?: string; staffMembers?: StoredStaffEntry[] } } | undefined)
        : undefined;
      if (row?.payload) {
        return {
          ownerMemberCode: row.payload.ownerMemberCode,
          staffMembers: Array.isArray(row.payload.staffMembers) ? row.payload.staffMembers : [],
        };
      }
    } catch {
      // fall through
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select payload from public.captenly_facilities where id = $1 limit 1`,
      [facilityId]
    );
    return rows[0] as { payload?: { ownerMemberCode?: string; staffMembers?: StoredStaffEntry[] } } | undefined;
  });
  if (pgRes.ok && pgRes.value?.payload) {
    return {
      ownerMemberCode: pgRes.value.payload.ownerMemberCode,
      staffMembers: Array.isArray(pgRes.value.payload.staffMembers) ? pgRes.value.payload.staffMembers : [],
    };
  }
  return { staffMembers: [] };
}

export async function getCallerFacilityAccessRole(
  facilityId: string,
  caller: ServerCallerContext
): Promise<FacilityStaffRole | "owner" | "admin" | null> {
  if (!caller.authenticated || !facilityId) return null;
  if (caller.isAdmin) return "admin";
  if (caller.linkedFacilityId && caller.linkedFacilityId === facilityId) return "owner";

  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  if (!callerCode) return null;

  const { ownerMemberCode, staffMembers } = await fetchFacilityAccessPayload(facilityId);
  if (ownerMemberCode && ownerMemberCode.trim().toUpperCase() === callerCode) {
    return "owner";
  }
  const matched = staffMembers.find((st) => isAcceptedStaffMatch(st, callerCode));
  return matched?.role || (matched ? "general_staff" : null);
}

export async function hasFacilityStaffAccess(
  facilityId: string,
  caller: ServerCallerContext,
  allowedStaffRoles?: FacilityStaffRole[]
): Promise<boolean> {
  const accessRole = await getCallerFacilityAccessRole(facilityId, caller);
  if (!accessRole) return false;
  if (accessRole === "admin" || accessRole === "owner") return true;
  if (!allowedStaffRoles || allowedStaffRoles.length === 0) return true;
  return allowedStaffRoles.includes(accessRole);
}

export async function syncFacilityStaffMemberships(
  facilityId: string,
  ownerMemberCode?: string,
  staffMembers?: StoredStaffEntry[]
): Promise<void> {
  const cleanFacId = (facilityId || "").trim();
  if (!cleanFacId) return;

  const entries = new Map<
    string,
    { facility_id: string; member_code: string; role: string; invitation_status: string; is_active: boolean }
  >();
  if (ownerMemberCode && ownerMemberCode.trim()) {
    const code = ownerMemberCode.trim().toUpperCase();
    entries.set(code, {
      facility_id: cleanFacId,
      member_code: code,
      role: "owner",
      invitation_status: "accepted",
      is_active: true,
    });
  }
  if (Array.isArray(staffMembers)) {
    for (const st of staffMembers) {
      const code = st.linkedMemberCode?.trim().toUpperCase();
      if (!code || entries.has(code)) continue;
      entries.set(code, {
        facility_id: cleanFacId,
        member_code: code,
        role:
          st.role === "accounts_manager" || st.role === "subscriptions_manager"
            ? st.role
            : "general_staff",
        invitation_status: st.invitationStatus || "accepted",
        is_active: st.isActive !== false,
      });
    }
  }

  const rowsToUpsert = Array.from(entries.values());
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { error: delErr } = await admin
        .from("captenly_facility_staff_memberships")
        .delete()
        .eq("facility_id", cleanFacId);
      if (!delErr && rowsToUpsert.length > 0) {
        await admin
          .from("captenly_facility_staff_memberships")
          .upsert(rowsToUpsert, { onConflict: "facility_id,member_code" });
        return;
      }
      if (!delErr) return;
      if (delErr.code !== "42P01" && delErr.code !== "PGRST205") return;
    } catch {
      // fall through
    }
  }

  await withPgClient(async (client) => {
    try {
      await client.query(`delete from public.captenly_facility_staff_memberships where facility_id = $1`, [cleanFacId]);
      for (const r of rowsToUpsert) {
        await client.query(
          `insert into public.captenly_facility_staff_memberships
            (facility_id, member_code, role, invitation_status, is_active, updated_at)
           values ($1, $2, $3, $4, $5, now())
           on conflict (facility_id, member_code) do update set
             role = excluded.role,
             invitation_status = excluded.invitation_status,
             is_active = excluded.is_active,
             updated_at = now()`,
          [r.facility_id, r.member_code, r.role, r.invitation_status, r.is_active]
        );
      }
      return true;
    } catch {
      return false;
    }
  }).catch(() => {});
}

type IndexedMembershipLookupResult =
  | { available: true; rows: Array<{ facility_id: string; role: string; invitation_status?: string; is_active?: boolean }> }
  | { available: false };

async function lookupIndexedStaffMemberships(
  memberCode: string
): Promise<IndexedMembershipLookupResult> {
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_facility_staff_memberships")
        .select("facility_id, role, invitation_status, is_active")
        .eq("member_code", memberCode);
      if (!error && Array.isArray(data)) {
        return {
          available: true,
          rows: data as Array<{ facility_id: string; role: string; invitation_status?: string; is_active?: boolean }>,
        };
      }
      if (error && error.code !== "42P01" && error.code !== "PGRST205") {
        return { available: false };
      }
    } catch {
      // fall through
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select facility_id, role, invitation_status, is_active
       from public.captenly_facility_staff_memberships
       where upper(member_code) = upper($1)`,
      [memberCode]
    );
    return rows as Array<{ facility_id: string; role: string; invitation_status?: string; is_active?: boolean }>;
  });
  if (pgRes.ok) {
    return { available: true, rows: pgRes.value };
  }
  return { available: false };
}

function isIndexedMembershipAuthorized(
  row: { role?: string; invitation_status?: string; is_active?: boolean },
  allowedStaffRoles?: FacilityStaffRole[]
): boolean {
  if (row.is_active === false) return false;
  if (row.invitation_status && row.invitation_status !== "accepted") return false;
  if (row.role === "owner") return true;
  if (!allowedStaffRoles || allowedStaffRoles.length === 0) return true;
  return Boolean(row.role && allowedStaffRoles.includes(row.role as FacilityStaffRole));
}

export async function callerHasAnyStaffRole(
  caller: ServerCallerContext,
  allowedStaffRoles?: FacilityStaffRole[]
): Promise<boolean> {
  if (!caller.authenticated) return false;
  if (caller.isAdmin) return true;

  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  if (!callerCode) return false;

  const indexed = await lookupIndexedStaffMemberships(callerCode);
  if (indexed.available) {
    return indexed.rows.some((r) => isIndexedMembershipAuthorized(r, allowedStaffRoles));
  }

  const inspectFacilities = (rows: Array<{ payload?: unknown }>) =>
    rows.some((r) => {
      const p = (r.payload || {}) as {
        ownerMemberCode?: string;
        staffMembers?: StoredStaffEntry[];
      };
      if (p.ownerMemberCode && p.ownerMemberCode.trim().toUpperCase() === callerCode) {
        return true;
      }
      const staff = Array.isArray(p.staffMembers) ? p.staffMembers : [];
      return staff.some((st) => {
        if (!isAcceptedStaffMatch(st, callerCode)) return false;
        if (!allowedStaffRoles || allowedStaffRoles.length === 0) return true;
        return Boolean(st.role && allowedStaffRoles.includes(st.role));
      });
    });

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data } = await admin.from("captenly_facilities").select("payload").limit(500);
      if (Array.isArray(data) && inspectFacilities(data)) return true;
    } catch {
      // fall through
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(`select payload from public.captenly_facilities limit 500`);
    return rows as Array<{ payload?: unknown }>;
  });
  return pgRes.ok && inspectFacilities(pgRes.value);
}

export async function getCallerAuthorizedFacilityIds(
  caller: ServerCallerContext,
  allowedStaffRoles?: FacilityStaffRole[]
): Promise<Set<string>> {
  const ids = new Set<string>();
  if (!caller.authenticated) return ids;
  if (caller.linkedFacilityId) ids.add(caller.linkedFacilityId);

  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  if (!callerCode) return ids;

  const indexed = await lookupIndexedStaffMemberships(callerCode);
  if (indexed.available) {
    for (const r of indexed.rows) {
      const facId = String(r.facility_id || "").trim();
      if (facId && isIndexedMembershipAuthorized(r, allowedStaffRoles)) {
        ids.add(facId);
      }
    }
    return ids;
  }

  const collectFromRows = (rows: Array<{ id?: unknown; payload?: unknown }>) => {
    for (const r of rows) {
      const p = (r.payload || {}) as {
        id?: string;
        ownerMemberCode?: string;
        staffMembers?: StoredStaffEntry[];
      };
      const facId = String(r.id || p.id || "").trim();
      if (!facId) continue;
      if (p.ownerMemberCode && p.ownerMemberCode.trim().toUpperCase() === callerCode) {
        ids.add(facId);
        continue;
      }
      const staff = Array.isArray(p.staffMembers) ? p.staffMembers : [];
      const matched = staff.some((st) => {
        if (!isAcceptedStaffMatch(st, callerCode)) return false;
        if (!allowedStaffRoles || allowedStaffRoles.length === 0) return true;
        return Boolean(st.role && allowedStaffRoles.includes(st.role));
      });
      if (matched) ids.add(facId);
    }
  };

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data } = await admin.from("captenly_facilities").select("id, payload").limit(500);
      if (Array.isArray(data)) {
        collectFromRows(data);
        return ids;
      }
    } catch {
      // fall through to PG fallback
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(`select id, payload from public.captenly_facilities limit 500`);
    return rows as Array<{ id?: unknown; payload?: unknown }>;
  });
  if (pgRes.ok) {
    collectFromRows(pgRes.value);
  }
  return ids;
}
