import crypto from "crypto";
import { NextResponse } from "next/server";
import type { AccountRole, UserSocialLinks } from "@/types/captenly";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { attachMemberSessionCookie, getServerCaller } from "@/lib/memberSession";
import { getDeterministicCoachId } from "@/lib/coachProvisioning";
import { ensureSelfRegisteredCoachInDb } from "@/lib/server/coachDb";
import { findProhibitedMedicalKeyword } from "@/lib/medicalCompliance";
import { validateImageInput } from "@/lib/server/imageValidation";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = new Set(["adult_athlete", "parent", "coach", "facility_manager"]);
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function toDbSafeRole(candidate: unknown, fallback = "adult_athlete"): string {
  const clean = typeof candidate === "string" ? candidate.trim() : "";
  if (ALLOWED_ROLES.has(clean)) return clean;
  if (ALLOWED_ROLES.has(fallback)) return fallback;
  return "adult_athlete";
}

function isSafeExactEmail(raw: string): boolean {
  if (!raw || raw.includes("%") || raw.includes("_")) return false;
  const at = raw.indexOf("@");
  return at > 0 && at < raw.length - 1;
}

function generateServerMemberCode(): string {
  return `CAP-M-${crypto.randomInt(1000, 10000)}`;
}

function normalizeRowToProfile(row: Record<string, unknown>) {
  const role = String(row.role || "adult_athlete");
  const rawCode = String(row.member_code || "");
  const rawSocial =
    row.social_links && typeof row.social_links === "object"
      ? (row.social_links as Record<string, unknown>)
      : {};
  const linkedFacilityId =
    typeof rawSocial._linkedFacilityId === "string" ? rawSocial._linkedFacilityId : undefined;
  const linkedCoachId =
    typeof rawSocial._linkedCoachId === "string" ? rawSocial._linkedCoachId : undefined;
  const accountIntent =
    typeof rawSocial._accountIntent === "string"
      ? rawSocial._accountIntent
      : typeof row.account_intent === "string"
        ? row.account_intent
        : undefined;
  const cleanSocialLinks: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawSocial)) {
    if (!k.startsWith("_") && typeof v === "string" && v.trim()) {
      cleanSocialLinks[k] = v;
    }
  }

  return {
    id: String(row.id || `member-${rawCode || Date.now()}`),
    dbProfileKey: rawCode,
    memberCode: rawCode,
    email: typeof row.email === "string" ? row.email : undefined,
    fullNameAr: String(row.full_name_ar || "عضو كابتنلي"),
    role,
    accountIntent,
    phone: typeof row.phone === "string" ? row.phone : "",
    city: typeof row.city === "string" ? row.city : "مصر",
    governorate: typeof row.governorate === "string" ? row.governorate : undefined,
    avatarUrl: typeof row.avatar_url === "string" ? row.avatar_url : undefined,
    authProvider:
      row.auth_provider === "google" ? ("google" as const) : ("phone" as const),
    hasParentSupervision: Boolean(row.has_parent_supervision),
    needsOnboarding: Boolean(row.needs_onboarding),
    bioAr: typeof row.bio_ar === "string" ? row.bio_ar : undefined,
    socialLinks: Object.keys(cleanSocialLinks).length > 0 ? cleanSocialLinks : undefined,
    linkedFacilityId,
    linkedCoachId,
  };
}

export async function GET(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ ok: false, found: false, profile: null, error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const emailParam = (searchParams.get("email") || "").trim().toLowerCase();
  const memberCodeParam = (searchParams.get("memberCode") || "").trim().toUpperCase();
  const phoneRaw = (searchParams.get("phone") || "").trim();
  const phoneDigits = phoneRaw.replace(/\D/g, "");
  const phoneTail10 = /^\d{9,10}$/.test(phoneDigits.slice(-10)) ? phoneDigits.slice(-10) : "";

  if (!emailParam && !memberCodeParam && !phoneTail10) {
    return NextResponse.json({ ok: false, found: false, profile: null, error: "missing_lookup_query" }, { status: 400 });
  }

  if (emailParam && !isSafeExactEmail(emailParam)) {
    return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
  }

  const callerCode = typeof caller.memberCode === "string" ? caller.memberCode.trim().toUpperCase() : "";
  const callerEmail = typeof caller.email === "string" ? caller.email.trim().toLowerCase() : "";
  const callerDigits = (caller.phone || "").replace(/\D/g, "");
  const callerTail10 = callerDigits.length >= 9 ? callerDigits.slice(-10) : "";

  if (!caller.isAdmin) {
    if (memberCodeParam && (!callerCode || callerCode !== memberCodeParam)) {
      return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
    }
    if (emailParam && (!callerEmail || callerEmail !== emailParam)) {
      return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
    }
    if (phoneTail10 && (!callerTail10 || callerTail10 !== phoneTail10)) {
      return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
    }
    if (!callerCode && !callerEmail) {
      return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
    }
  }

  const lookupCode = caller.isAdmin ? memberCodeParam : callerCode;
  const lookupEmail = caller.isAdmin ? emailParam : callerCode ? "" : callerEmail;
  const lookupPhoneTail = caller.isAdmin ? phoneTail10 : "";

  const assertRowOwnership = (row: Record<string, unknown>): boolean => {
    if (caller.isAdmin) return true;
    const rowCode = String(row.member_code || "").trim().toUpperCase();
    const rowEmail = String(row.email || "").trim().toLowerCase();
    if (callerCode) {
      return Boolean(rowCode && rowCode === callerCode);
    }
    if (callerEmail) {
      return Boolean(rowEmail && rowEmail === callerEmail);
    }
    return false;
  };

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      let row: Record<string, unknown> | undefined;
      if (lookupCode) {
        const { data, error } = await admin
          .from("captenly_profiles")
          .select("*")
          .eq("member_code", lookupCode)
          .limit(1);
        if (!error && Array.isArray(data) && data.length > 0) {
          row = data[0] as Record<string, unknown>;
        }
      }
      if (!row && lookupEmail) {
        const { data, error } = await admin
          .from("captenly_profiles")
          .select("*")
          .eq("email", lookupEmail)
          .limit(1);
        if (!error && Array.isArray(data) && data.length > 0) {
          row = data[0] as Record<string, unknown>;
        }
      }
      if (!row && lookupPhoneTail) {
        const { data, error } = await admin
          .from("captenly_profiles")
          .select("*")
          .ilike("phone", `%${lookupPhoneTail}`)
          .limit(1);
        if (!error && Array.isArray(data) && data.length > 0) {
          row = data[0] as Record<string, unknown>;
        }
      }
      if (row) {
        if (!assertRowOwnership(row)) {
          return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
        }
        return NextResponse.json(
          {
            ok: true,
            found: true,
            profile: normalizeRowToProfile(row),
          },
          { headers: NO_STORE_HEADERS }
        );
      }
    } catch {
      // Fall through to pg fallback
    }
  }

  const pgRes = await withPgClient(async (client) => {
    if (lookupCode) {
      const { rows } = await client.query(
        `select * from public.captenly_profiles where upper(member_code) = $1 limit 1`,
        [lookupCode]
      );
      if (rows[0]) return rows[0];
    }
    if (lookupEmail) {
      const { rows } = await client.query(
        `select * from public.captenly_profiles where lower(email) = $1 limit 1`,
        [lookupEmail]
      );
      if (rows[0]) return rows[0];
    }
    if (lookupPhoneTail) {
      const { rows } = await client.query(
        `select * from public.captenly_profiles where regexp_replace(coalesce(phone, ''), '\\D', '', 'g') like $1 order by updated_at desc limit 1`,
        [`%${lookupPhoneTail}`]
      );
      if (rows[0]) return rows[0];
    }
    return null;
  });

  if (pgRes.ok && pgRes.value) {
    const row = pgRes.value as Record<string, unknown>;
    if (!assertRowOwnership(row)) {
      return NextResponse.json({ ok: false, found: false, profile: null, error: "forbidden" }, { status: 403 });
    }
    return NextResponse.json(
      {
        ok: true,
        found: true,
        profile: normalizeRowToProfile(row),
      },
      { headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: pgRes.ok || Boolean(admin),
      found: false,
      profile: null,
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ persisted: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const rawMemberCode = typeof body.memberCode === "string" ? body.memberCode.trim().toUpperCase() : "";
    const callerCode = typeof caller.memberCode === "string" ? caller.memberCode.trim().toUpperCase() : "";
    const callerEmail = typeof caller.email === "string" ? caller.email.trim().toLowerCase() : "";
    const lookupMemberCode =
      (!rawMemberCode || rawMemberCode.startsWith("FAC-")) && callerCode ? callerCode : rawMemberCode;
    const fullNameAr = typeof body.fullNameAr === "string" ? body.fullNameAr.trim() : "";
    const rawRequestedRole = typeof body.role === "string" ? body.role.trim() : "adult_athlete";
    const requestedRole = ALLOWED_ROLES.has(rawRequestedRole) ? rawRequestedRole : "adult_athlete";

    const bodyEmailRaw =
      typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
    if (bodyEmailRaw && !isSafeExactEmail(bodyEmailRaw)) {
      return NextResponse.json(
        { persisted: false, error: "forbidden", messageAr: "صيغة البريد الإلكتروني غير صالحة." },
        { status: 403 }
      );
    }
    const bodyEmail = bodyEmailRaw;
    const effectiveLookupEmail = caller.isAdmin
      ? bodyEmail || (callerEmail || null)
      : callerEmail || null;

    if ((!lookupMemberCode && !effectiveLookupEmail && !callerCode) || !fullNameAr) {
      return NextResponse.json(
        { persisted: false, error: "missing_required_fields", messageAr: "بيانات الحساب المطلوبة غير مكتملة." },
        { status: 400 }
      );
    }

    if (typeof body.bioAr === "string" && body.bioAr.trim() && !caller.isAdmin) {
      if (findProhibitedMedicalKeyword(body.bioAr) !== null) {
        return NextResponse.json(
          {
            persisted: false,
            error: "law_3_1985_prohibited_medical_claims",
            messageAr:
              "مخالف لقانون 3 لسنة 1985: يُمنع إدراج مصطلحات العلاج الطبي أو التأهيل الطبي في النبذة التعريفية بدون ترخيص علاج طبيعي موثق.",
          },
          { status: 400 }
        );
      }
    }

    if (!caller.isAdmin) {
      if (!callerCode && !callerEmail) {
        return NextResponse.json(
          { persisted: false, error: "forbidden", messageAr: "لا تملك صلاحية تعديل هذا الحساب." },
          { status: 403 }
        );
      }
      if (rawMemberCode && !rawMemberCode.startsWith("FAC-") && callerCode && rawMemberCode !== callerCode) {
        return NextResponse.json(
          { persisted: false, error: "forbidden", messageAr: "لا تملك صلاحية تعديل هذا الحساب." },
          { status: 403 }
        );
      }
      if (bodyEmail && callerEmail && bodyEmail !== callerEmail) {
        return NextResponse.json(
          { persisted: false, error: "forbidden", messageAr: "لا تملك صلاحية تعديل هذا الحساب." },
          { status: 403 }
        );
      }
    }

    const admin = getSupabaseAdminClient();
    const selectCols =
      "id, member_code, email, role, needs_onboarding, social_links, phone, city, governorate, avatar_url, bio_ar";
    let existingRow: Record<string, unknown> | undefined;

    const findRowByExactEmail = async (emailVal: string): Promise<Record<string, unknown> | undefined> => {
      if (admin) {
        const res = await admin
          .from("captenly_profiles")
          .select(selectCols)
          .eq("email", emailVal)
          .limit(1);
        if (!res.error && Array.isArray(res.data) && res.data[0]) {
          return res.data[0] as Record<string, unknown>;
        }
      }
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select ${selectCols} from public.captenly_profiles where lower(email) = lower($1) limit 1`,
          [emailVal]
        );
        return (rows[0] as Record<string, unknown>) || undefined;
      });
      return pg.ok ? pg.value : undefined;
    };

    const findRowByExactCode = async (codeVal: string): Promise<Record<string, unknown> | undefined> => {
      if (admin) {
        const res = await admin
          .from("captenly_profiles")
          .select(selectCols)
          .eq("member_code", codeVal)
          .limit(1);
        if (!res.error && Array.isArray(res.data) && res.data[0]) {
          return res.data[0] as Record<string, unknown>;
        }
      }
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select ${selectCols} from public.captenly_profiles where upper(member_code) = upper($1) limit 1`,
          [codeVal]
        );
        return (rows[0] as Record<string, unknown>) || undefined;
      });
      return pg.ok ? pg.value : undefined;
    };

    if (caller.isAdmin) {
      if (effectiveLookupEmail) {
        existingRow = await findRowByExactEmail(effectiveLookupEmail);
      }
      if (!existingRow && lookupMemberCode) {
        existingRow = await findRowByExactCode(lookupMemberCode);
      }
      if (!existingRow && callerCode && callerCode !== lookupMemberCode) {
        existingRow = await findRowByExactCode(callerCode);
      }
    } else if (callerCode) {
      existingRow = await findRowByExactCode(callerCode);
    } else if (callerEmail) {
      existingRow = await findRowByExactEmail(callerEmail);
    }

    if (existingRow && !caller.isAdmin) {
      const rowCode = String(existingRow.member_code || "").trim().toUpperCase();
      const rowEmail = String(existingRow.email || "").trim().toLowerCase();
      if (callerCode && rowCode !== callerCode) {
        return NextResponse.json(
          { persisted: false, error: "forbidden", messageAr: "لا تملك صلاحية تعديل هذا الحساب." },
          { status: 403 }
        );
      }
      if (!callerCode && callerEmail && rowEmail !== callerEmail) {
        return NextResponse.json(
          { persisted: false, error: "forbidden", messageAr: "لا تملك صلاحية تعديل هذا الحساب." },
          { status: 403 }
        );
      }
    }

    if (!caller.isAdmin && bodyEmail) {
      const existingRowEmail =
        typeof existingRow?.email === "string" && existingRow.email.trim()
          ? existingRow.email.trim().toLowerCase()
          : null;
      if (bodyEmail !== existingRowEmail) {
        const emailOwner = await findRowByExactEmail(bodyEmail);
        if (emailOwner) {
          const ownerCode = String(emailOwner.member_code || "").trim().toUpperCase();
          const currentTargetCode = String(existingRow?.member_code || callerCode || "").trim().toUpperCase();
          if (!currentTargetCode || ownerCode !== currentTargetCode) {
            return NextResponse.json(
              {
                persisted: false,
                error: "email_in_use",
                messageAr: "هذا البريد الإلكتروني مرتبط بحساب آخر بالفعل.",
              },
              { status: 409 }
            );
          }
        }
      }
    }

    let resolvedNewMemberCode = "";
    if (!existingRow) {
      if (callerCode) {
        resolvedNewMemberCode = callerCode;
      } else {
        const candidateCode =
          lookupMemberCode && !lookupMemberCode.startsWith("FAC-")
            ? lookupMemberCode
            : generateServerMemberCode();
        const codeOwner = await findRowByExactCode(candidateCode);
        if (codeOwner) {
          let fresh = generateServerMemberCode();
          for (let i = 0; i < 5; i += 1) {
            const clash = await findRowByExactCode(fresh);
            if (!clash) break;
            fresh = generateServerMemberCode();
          }
          resolvedNewMemberCode = fresh;
        } else {
          resolvedNewMemberCode = candidateCode;
        }
      }
    }

    // Preserve existing member_code so returning users never receive a new code
    const effectiveMemberCode =
      typeof existingRow?.member_code === "string" && existingRow.member_code.trim()
        ? existingRow.member_code.trim().toUpperCase()
        : resolvedNewMemberCode || generateServerMemberCode();

    const existingEmail =
      typeof existingRow?.email === "string" && existingRow.email.trim()
        ? existingRow.email.trim().toLowerCase()
        : null;
    const effectiveEmail = caller.isAdmin
      ? bodyEmail || existingEmail || effectiveLookupEmail || null
      : callerEmail || existingEmail || bodyEmail || null;

    const existingSocial =
      existingRow?.social_links && typeof existingRow.social_links === "object"
        ? (existingRow.social_links as Record<string, unknown>)
        : {};
    const existingRole = typeof existingRow?.role === "string" ? existingRow.role : undefined;
    const existingNeedsOnboarding = existingRow ? Boolean(existingRow.needs_onboarding) : true;

    let effectiveRole: string = requestedRole;
    let effectiveLinkedFacilityId: string | undefined;
    let effectiveLinkedCoachId: string | undefined;

    if (caller.isAdmin) {
      effectiveRole = ALLOWED_ROLES.has(rawRequestedRole)
        ? rawRequestedRole
        : toDbSafeRole(existingRole, "adult_athlete");
      effectiveLinkedFacilityId =
        typeof body.linkedFacilityId === "string" && body.linkedFacilityId.trim()
          ? body.linkedFacilityId.trim()
          : typeof existingSocial._linkedFacilityId === "string"
            ? existingSocial._linkedFacilityId
            : caller.linkedFacilityId;
      effectiveLinkedCoachId =
        typeof body.linkedCoachId === "string" && body.linkedCoachId.trim()
          ? body.linkedCoachId.trim()
          : typeof existingSocial._linkedCoachId === "string"
            ? existingSocial._linkedCoachId
            : caller.linkedCoachId;
    } else {
      // C-5: Non-admins can NEVER self-assign coach or facility_manager during onboarding/sync;
      // professional roles are granted strictly through admin-approved role-claims.
      if (
        existingRole === "coach" ||
        existingRole === "facility_manager" ||
        existingRole === "super_admin"
      ) {
        effectiveRole = existingRole;
      } else {
        effectiveRole = requestedRole === "parent" ? "parent" : "adult_athlete";
      }

      effectiveLinkedFacilityId =
        typeof existingSocial._linkedFacilityId === "string"
          ? existingSocial._linkedFacilityId
          : undefined;
      effectiveLinkedCoachId =
        typeof existingSocial._linkedCoachId === "string" && existingSocial._linkedCoachId.trim()
          ? existingSocial._linkedCoachId.trim()
          : effectiveRole === "coach"
            ? caller.linkedCoachId || getDeterministicCoachId(effectiveMemberCode)
            : undefined;
    }

    const dbRole = toDbSafeRole(
      effectiveRole,
      toDbSafeRole(
        existingRole,
        effectiveLinkedFacilityId
          ? "facility_manager"
          : effectiveLinkedCoachId
            ? "coach"
            : "adult_athlete"
      )
    );

    const incomingPhone = typeof body.phone === "string" ? body.phone.trim() : "";
    const existingPhone = typeof existingRow?.phone === "string" ? existingRow.phone : "";
    const effectivePhone = incomingPhone || existingPhone || null;

    const incomingCity = typeof body.city === "string" ? body.city.trim() : "";
    const existingCity = typeof existingRow?.city === "string" ? existingRow.city : "";
    const effectiveCity = incomingCity || existingCity || null;

    const incomingGov = typeof body.governorate === "string" ? body.governorate.trim() : "";
    const existingGov = typeof existingRow?.governorate === "string" ? existingRow.governorate : "";
    const effectiveGov = incomingGov || existingGov || null;

    const existingSv =
      Number(existingRow?.session_version ?? existingSocial._sessionVersion ?? 1) || 1;
    const sessionCookieInput = {
      memberCode: effectiveMemberCode,
      role: (effectiveRole === "super_admin" ? "super_admin" : dbRole) as AccountRole,
      sv: existingSv,
      email: effectiveEmail || caller.email,
      phone: effectivePhone || caller.phone,
      linkedFacilityId: effectiveLinkedFacilityId,
      linkedCoachId: effectiveLinkedCoachId,
    };

    const incomingIntent =
      typeof body.accountIntent === "string" &&
      ["self_athlete", "parent_only", "both_self_and_parent"].includes(body.accountIntent)
        ? body.accountIntent
        : typeof existingSocial._accountIntent === "string"
          ? existingSocial._accountIntent
          : undefined;

    const cleanIncomingSocial: Record<string, string> = {};
    if (body.socialLinks && typeof body.socialLinks === "object") {
      for (const [k, v] of Object.entries(body.socialLinks as Record<string, unknown>)) {
        if (!k.startsWith("_") && typeof v === "string") {
          cleanIncomingSocial[k] = v;
        }
      }
    } else {
      for (const [k, v] of Object.entries(existingSocial)) {
        if (!k.startsWith("_") && typeof v === "string") {
          cleanIncomingSocial[k] = v;
        }
      }
    }

    const mergedSocialLinks: Record<string, unknown> = {
      ...cleanIncomingSocial,
      ...(typeof existingSocial._emailVerified === "boolean"
        ? { _emailVerified: existingSocial._emailVerified }
        : {}),
      ...(existingSv > 1 ? { _sessionVersion: existingSv } : {}),
      ...(effectiveLinkedFacilityId ? { _linkedFacilityId: effectiveLinkedFacilityId } : {}),
      ...(effectiveLinkedCoachId ? { _linkedCoachId: effectiveLinkedCoachId } : {}),
      ...(incomingIntent ? { _accountIntent: incomingIntent } : {}),
    };

    const effectiveNeedsOnboarding =
      body.needsOnboarding === false
        ? false
        : existingRow
          ? Boolean(existingRow.needs_onboarding)
          : false;

    const baseRecord: Record<string, unknown> = {
      member_code: effectiveMemberCode,
      email: effectiveEmail,
      full_name_ar: fullNameAr,
      role: dbRole,
      phone: effectivePhone,
      city: effectiveCity,
      governorate: effectiveGov,
      auth_provider: typeof body.authProvider === "string" ? body.authProvider : "captenly",
      has_parent_supervision: Boolean(body.hasParentSupervision),
      needs_onboarding: effectiveNeedsOnboarding,
      updated_at: new Date().toISOString(),
    };

    if (typeof body.avatarUrl === "string" && body.avatarUrl.trim()) {
      const avatarCheck = validateImageInput(body.avatarUrl, { maxBytes: 512 * 1024 });
      if (!avatarCheck.ok) {
        return NextResponse.json(
          {
            persisted: false,
            error: "invalid_avatar_image",
            messageAr: "صيغة أو حجم صورة الملف الشخصي غير صالحة.",
          },
          { status: 400 }
        );
      }
      baseRecord.avatar_url = avatarCheck.value;
    } else if (typeof existingRow?.avatar_url === "string" && existingRow.avatar_url.trim()) {
      baseRecord.avatar_url = existingRow.avatar_url.trim();
    }

    const extendedRecord: Record<string, unknown> = {
      ...baseRecord,
      ...(typeof body.bioAr === "string"
        ? { bio_ar: body.bioAr.trim() || null }
        : typeof existingRow?.bio_ar === "string"
          ? { bio_ar: existingRow.bio_ar }
          : {}),
      social_links: mergedSocialLinks,
    };

    let lastAdminError: string | undefined;

    if (admin) {
      let error: { code?: string; message?: string } | null = null;

      if (existingRow) {
        const updateBase: Record<string, unknown> = { ...baseRecord };
        delete updateBase.member_code;
        if (!bodyEmail || existingEmail === effectiveEmail) {
          delete updateBase.email;
        }
        const updateExtended: Record<string, unknown> = { ...extendedRecord };
        delete updateExtended.member_code;
        if (!bodyEmail || existingEmail === effectiveEmail) {
          delete updateExtended.email;
        }

        const existingKeyCode = String(existingRow.member_code || effectiveMemberCode);
        const updRes = await admin
          .from("captenly_profiles")
          .update(updateExtended)
          .eq("member_code", existingKeyCode);
        error = updRes.error;

        if (error && (error.code === "42703" || error.code === "PGRST204")) {
          const retry = await admin
            .from("captenly_profiles")
            .update(updateBase)
            .eq("member_code", existingKeyCode);
          error = retry.error;
        }
      } else {
        const insRes = await admin.from("captenly_profiles").insert(extendedRecord);
        error = insRes.error;

        if (error && (error.code === "42703" || error.code === "PGRST204")) {
          const retry = await admin.from("captenly_profiles").insert(baseRecord);
          error = retry.error;
        }

        if (error?.code === "23505") {
          return NextResponse.json(
            {
              persisted: false,
              error: "identity_conflict",
              messageAr: "تعذر حفظ الحساب بسبب تعارض في البريد الإلكتروني أو كود العضوية.",
            },
            { status: 409 }
          );
        }
      }

      if (!error) {
        if (dbRole === "coach") {
          await ensureSelfRegisteredCoachInDb({
            memberCode: effectiveMemberCode,
            fullNameAr,
            city: effectiveCity || undefined,
            governorate: effectiveGov || undefined,
            phone: effectivePhone || undefined,
            email: effectiveEmail || caller.email || undefined,
            avatarUrl: typeof baseRecord.avatar_url === "string" ? baseRecord.avatar_url : undefined,
            bioAr: typeof extendedRecord.bio_ar === "string" ? extendedRecord.bio_ar : undefined,
            socialLinks: cleanIncomingSocial as UserSocialLinks,
            linkedCoachId: effectiveLinkedCoachId,
          }).catch(() => {});
        }
        const responsePayload = {
          persisted: true,
          memberCode: effectiveMemberCode,
          role: sessionCookieInput.role,
          avatarUrl: typeof baseRecord.avatar_url === "string" ? baseRecord.avatar_url : undefined,
          linkedCoachId: effectiveLinkedCoachId,
          linkedFacilityId: effectiveLinkedFacilityId,
        };
        const res = NextResponse.json(responsePayload);
        return caller.isAdmin && callerCode && callerCode !== effectiveMemberCode
          ? res
          : attachMemberSessionCookie(res, sessionCookieInput);
      }
      lastAdminError = error.message || error.code || "supabase_error";
    }

    const pgRes = await withPgClient(async (client) => {
      const avatarVal = typeof baseRecord.avatar_url === "string" ? baseRecord.avatar_url : null;
      const bioVal =
        typeof body.bioAr === "string"
          ? body.bioAr.trim() || null
          : typeof existingRow?.bio_ar === "string"
            ? existingRow.bio_ar
            : null;
      const socialVal = JSON.stringify(mergedSocialLinks);

      if (existingRow?.member_code) {
        await client.query(
          `update public.captenly_profiles set
            full_name_ar = $2,
            role = $3,
            phone = coalesce($4, public.captenly_profiles.phone),
            city = coalesce($5, public.captenly_profiles.city),
            governorate = coalesce($6, public.captenly_profiles.governorate),
            avatar_url = coalesce($7, public.captenly_profiles.avatar_url),
            auth_provider = $8,
            has_parent_supervision = $9,
            needs_onboarding = $10,
            bio_ar = coalesce($11, public.captenly_profiles.bio_ar),
            social_links = $12::jsonb,
            updated_at = now()
           where upper(member_code) = upper($1)`,
          [
            String(existingRow.member_code),
            fullNameAr,
            dbRole,
            baseRecord.phone,
            baseRecord.city,
            baseRecord.governorate,
            avatarVal,
            baseRecord.auth_provider,
            baseRecord.has_parent_supervision,
            effectiveNeedsOnboarding,
            bioVal,
            socialVal,
          ]
        );
      } else if (effectiveEmail) {
        await client.query(
          `insert into public.captenly_profiles
            (member_code, email, full_name_ar, role, phone, city, governorate, avatar_url, auth_provider, has_parent_supervision, needs_onboarding, bio_ar, social_links, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, now())`,
          [
            effectiveMemberCode,
            effectiveEmail,
            fullNameAr,
            dbRole,
            baseRecord.phone,
            baseRecord.city,
            baseRecord.governorate,
            avatarVal,
            baseRecord.auth_provider,
            baseRecord.has_parent_supervision,
            effectiveNeedsOnboarding,
            bioVal,
            socialVal,
          ]
        );
      } else {
        await client.query(
          `insert into public.captenly_profiles
            (member_code, email, full_name_ar, role, phone, city, governorate, avatar_url, auth_provider, has_parent_supervision, needs_onboarding, bio_ar, social_links, updated_at)
           values ($1, null, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, now())`,
          [
            effectiveMemberCode,
            fullNameAr,
            dbRole,
            baseRecord.phone,
            baseRecord.city,
            baseRecord.governorate,
            avatarVal,
            baseRecord.auth_provider,
            baseRecord.has_parent_supervision,
            effectiveNeedsOnboarding,
            bioVal,
            socialVal,
          ]
        );
      }
      return true;
    });

    if (pgRes.ok) {
      if (dbRole === "coach") {
        await ensureSelfRegisteredCoachInDb({
          memberCode: effectiveMemberCode,
          fullNameAr,
          city: effectiveCity || undefined,
          governorate: effectiveGov || undefined,
          phone: effectivePhone || undefined,
          email: effectiveEmail || caller.email || undefined,
          avatarUrl: typeof baseRecord.avatar_url === "string" ? baseRecord.avatar_url : undefined,
          bioAr: typeof extendedRecord.bio_ar === "string" ? extendedRecord.bio_ar : undefined,
          socialLinks: cleanIncomingSocial as UserSocialLinks,
          linkedCoachId: effectiveLinkedCoachId,
        }).catch(() => {});
      }
      const pgResponse = NextResponse.json({
        persisted: true,
        memberCode: effectiveMemberCode,
        role: sessionCookieInput.role,
        avatarUrl: typeof baseRecord.avatar_url === "string" ? baseRecord.avatar_url : undefined,
        linkedCoachId: effectiveLinkedCoachId,
        linkedFacilityId: effectiveLinkedFacilityId,
      });
      return caller.isAdmin && callerCode && callerCode !== effectiveMemberCode
        ? pgResponse
        : attachMemberSessionCookie(pgResponse, sessionCookieInput);
    }

    const isUnconfigured = !admin && pgRes.errorCode === "db_not_configured";
    return NextResponse.json(
      {
        persisted: false,
        error: pgRes.errorCode || lastAdminError || "db_error",
        messageAr: "تعذر حفظ بيانات وصورة الحساب على الخادم حالياً.",
      },
      { status: isUnconfigured ? 503 : 500 }
    );
  } catch {
    return NextResponse.json(
      { persisted: false, reason: "invalid_payload", messageAr: "بيانات الطلب غير صالحة." },
      { status: 400 }
    );
  }
}
