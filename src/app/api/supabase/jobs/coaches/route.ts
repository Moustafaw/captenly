import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { isMissingRelationError } from "@/lib/server/dbHelpers";
import { resolveAuthorizedFacilityContext } from "@/lib/server/facilityAccess";
import { insertMemberNotification } from "@/lib/server/phase2DbHelpers";
import type { Coach } from "@/types/captenly";
import type { HireableCoachCard, JobInvitationRecord } from "@/types/jobsAndCv";

export const dynamic = "force-dynamic";
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function mapInvitationRow(row: Record<string, unknown>): JobInvitationRecord {
  return {
    id: String(row.id || ""),
    facilityId: String(row.facility_id || ""),
    facilityNameAr: String(row.facility_name_ar || ""),
    coachMemberCode: String(row.coach_member_code || ""),
    coachId: typeof row.coach_id === "string" && row.coach_id ? row.coach_id : undefined,
    coachNameAr: String(row.coach_name_ar || ""),
    jobId: typeof row.job_id === "string" && row.job_id ? row.job_id : undefined,
    jobTitleAr: String(row.job_title_ar || ""),
    messageAr: String(row.message_ar || ""),
    status: (row.status as JobInvitationRecord["status"]) || "pending",
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export async function GET(request: NextRequest) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", coaches: [] },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const sp = request.nextUrl.searchParams;
  const facCtx = await resolveAuthorizedFacilityContext(caller, sp.get("facilityId"));
  if (!facCtx) {
    return NextResponse.json(
      {
        ok: false,
        error: "forbidden",
        messageAr: "تصفح الكباتن للتوظيف متاح فقط لحسابات المنشآت والأندية والأكاديميات والمدارس.",
        coaches: [],
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const q = (sp.get("q") || "").trim().toLowerCase();
  const specialty = (sp.get("specialty") || "").trim().toLowerCase();
  const city = (sp.get("city") || "").trim();
  const minExp = Math.max(0, Math.min(40, Number(sp.get("minExp") || "0") || 0));
  const verifiedOnly = sp.get("verifiedOnly") === "1";
  const hasCvOnly = sp.get("hasCvOnly") === "1";

  const admin = getSupabaseAdminClient();
  let coachRows: Record<string, unknown>[] = [];
  let cvRows: Record<string, unknown>[] = [];
  let invRows: Record<string, unknown>[] = [];
  let acceptedAppCodes = new Set<string>();

  if (admin) {
    const [cRes, cvRes, iRes, appRes] = await Promise.all([
      admin.from("captenly_coaches").select("id, slug, full_name_ar, city, rating, reviews_count, payload").limit(200),
      admin
        .from("captenly_coach_cvs")
        .select("member_code, coach_id, file_name, review_confirmed, extracted_data"),
      admin
        .from("captenly_job_invitations")
        .select("coach_member_code, coach_id, status")
        .eq("facility_id", facCtx.facilityId),
      admin
        .from("captenly_job_applications")
        .select("coach_member_code")
        .eq("facility_id", facCtx.facilityId)
        .eq("status", "accepted"),
    ]);

    if (Array.isArray(cRes.data)) coachRows = cRes.data as unknown as Record<string, unknown>[];
    if (!cvRes.error && Array.isArray(cvRes.data)) cvRows = cvRes.data as unknown as Record<string, unknown>[];
    if (!iRes.error && Array.isArray(iRes.data)) invRows = iRes.data as unknown as Record<string, unknown>[];
    if (!appRes.error && Array.isArray(appRes.data)) {
      acceptedAppCodes = new Set(appRes.data.map((r) => String(r.coach_member_code || "").toUpperCase()));
    }
  } else {
    const pg = await withPgClient(async (client) => {
      const cRes = await client.query(
        `select id, slug, full_name_ar, city, rating, reviews_count, payload from public.captenly_coaches limit 200`
      );
      return cRes.rows as Record<string, unknown>[];
    });
    if (pg.ok) coachRows = pg.value;
  }

  const cvByCoachId = new Map<string, Record<string, unknown>>();
  const cvByMemberCode = new Map<string, Record<string, unknown>>();
  for (const r of cvRows) {
    if (r.coach_id) cvByCoachId.set(String(r.coach_id), r);
    if (r.member_code) cvByMemberCode.set(String(r.member_code).toUpperCase(), r);
  }

  const invStatusByCode = new Map<string, JobInvitationRecord["status"]>();
  for (const r of invRows) {
    const code = String(r.coach_member_code || "").toUpperCase();
    if (code) invStatusByCode.set(code, r.status as JobInvitationRecord["status"]);
  }

  // Strictly only resolve contact details if already accepted for this facility!
  const unlockedCodes = Array.from(
    new Set([
      ...acceptedAppCodes,
      ...invRows.filter((r) => r.status === "accepted").map((r) => String(r.coach_member_code || "").toUpperCase()),
    ])
  ).filter(Boolean);

  const contactByCode = new Map<string, { phone?: string; whatsapp?: string; email?: string }>();
  if (unlockedCodes.length > 0 && admin) {
    const { data: profs } = await admin
      .from("captenly_profiles")
      .select("member_code, phone, email")
      .in("member_code", unlockedCodes);
    if (Array.isArray(profs)) {
      for (const p of profs) {
        const mc = String(p.member_code || "").toUpperCase();
        contactByCode.set(mc, {
          phone: p.phone ? String(p.phone) : undefined,
          whatsapp: p.phone ? String(p.phone) : undefined,
          email: p.email ? String(p.email) : undefined,
        });
      }
    }
  }

  const cards: HireableCoachCard[] = coachRows
    .map((row): HireableCoachCard | null => {
      const p = (row.payload || {}) as Partial<Coach>;
      const id = String(row.id || p.id || "");
      const memberCode = String(p.SingleCoachId || "").trim().toUpperCase();
      if (!id || !memberCode) return null;

      const cv = cvByCoachId.get(id) || cvByMemberCode.get(memberCode);
      const ed = (cv?.extracted_data && typeof cv.extracted_data === "object"
        ? (cv.extracted_data as Record<string, unknown>)
        : {}) as Record<string, unknown>;

      const hasCv = Boolean(cv && (cv.file_name || cv.review_confirmed));
      const cvCerts = Array.isArray(ed.certifications)
        ? ed.certifications
            .map((c) => (c && typeof c === "object" ? String((c as { titleAr?: unknown }).titleAr || "") : ""))
            .filter(Boolean)
        : [];
      const cvSkills = Array.isArray(ed.skillsAr)
        ? ed.skillsAr.map((s) => String(s || "")).filter(Boolean)
        : [];

      const existingInvStatus = invStatusByCode.get(memberCode);
      const contactUnlocked =
        existingInvStatus === "accepted" || acceptedAppCodes.has(memberCode);
      const unlockedContact = contactUnlocked ? contactByCode.get(memberCode) : undefined;

      const specs = Array.isArray(p.specialties)
        ? p.specialties.map((s) => s.nameAr).filter(Boolean)
        : [];

      return {
        id,
        memberCode,
        slug: String(row.slug || p.slug || id),
        fullNameAr: String(row.full_name_ar || p.fullNameAr || ""),
        titleAr: String(ed.titleAr || p.titleAr || "مدرب سباحة"),
        city: String(row.city || p.city || ""),
        governorate: String(p.governorate || ""),
        yearsExperience: Math.max(Number(p.yearsExperience || 0), Number(ed.yearsExperience || 0)),
        bioAr: String(ed.bioAr || p.bioAr || ""),
        avatarUrl: p.avatarUrl || undefined,
        isVerifiedCoach: Boolean(p.isVerifiedCoach),
        rating: Number(row.rating ?? p.rating ?? 0),
        verifiedReviewsCount: Number(row.reviews_count ?? p.verifiedReviewsCount ?? 0),
        specialtiesAr: specs,
        certificationsAr: cvCerts,
        skillsAr: cvSkills,
        hasCv,
        cvReviewConfirmed: Boolean(cv?.review_confirmed),
        contactUnlocked,
        // Contact PII strictly omitted until invitation or application is accepted!
        ...(contactUnlocked && (unlockedContact?.phone || p.whatsappNumber)
          ? {
              contactPhone: unlockedContact?.phone || p.whatsappNumber,
              contactWhatsapp: unlockedContact?.whatsapp || p.whatsappNumber,
              contactEmail: unlockedContact?.email,
            }
          : {}),
        existingInvitationStatus: existingInvStatus,
      };
    })
    .filter((c): c is HireableCoachCard => Boolean(c))
    .filter((c) => {
      if (verifiedOnly && !c.isVerifiedCoach) return false;
      if (hasCvOnly && !c.hasCv) return false;
      if (minExp > 0 && c.yearsExperience < minExp) return false;
      if (city && city !== "الكل" && city !== "كل مصر" && c.city !== city && c.governorate !== city) {
        return false;
      }
      if (specialty) {
        const sHay = [...c.specialtiesAr, ...c.skillsAr, c.titleAr].join(" ").toLowerCase();
        if (!sHay.includes(specialty)) return false;
      }
      if (q) {
        const qHay = `${c.fullNameAr} ${c.titleAr} ${c.city} ${c.bioAr} ${c.certificationsAr.join(" ")} ${c.skillsAr.join(" ")}`.toLowerCase();
        if (!qHay.includes(q)) return false;
      }
      return true;
    });

  return NextResponse.json(
    { ok: true, coaches: cards, facility: facCtx },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const rl = await enforceRateLimit({
    bucket: "supabase:job-invite",
    identifier: `${memberCode}:${getClientIp(request)}`,
    limit: 25,
    windowSec: 3600,
  });
  if (!rl.allowed) return rateLimitExceededResponse(rl.retryAfterSec);

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const facCtx = await resolveAuthorizedFacilityContext(
      caller,
      typeof body.facilityId === "string" ? body.facilityId : undefined
    );
    if (!facCtx) {
      return NextResponse.json(
        { ok: false, error: "forbidden", messageAr: "دعوة الكباتن للتوظيف متاحة للمنشآت فقط." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const coachMemberCode = String(body.coachMemberCode || "").trim().toUpperCase();
    const coachNameAr = String(body.coachNameAr || "كابتن").trim().slice(0, 120);
    const coachId = typeof body.coachId === "string" && body.coachId.trim() ? body.coachId.trim() : null;
    const jobId = typeof body.jobId === "string" && body.jobId.trim() ? body.jobId.trim() : null;
    const jobTitleAr = String(body.jobTitleAr || "فرصة تدريب بالمنشأة").trim().slice(0, 140);
    const messageAr = String(body.messageAr || "").trim().slice(0, 600);

    if (!coachMemberCode) {
      return NextResponse.json({ ok: false, error: "missing_coach" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const id = `inv-${crypto.randomUUID()}`;
    const admin = getSupabaseAdminClient();
    let invitation: JobInvitationRecord | null = null;

    if (admin) {
      const { data, error } = await admin
        .from("captenly_job_invitations")
        .insert({
          id,
          facility_id: facCtx.facilityId,
          facility_name_ar: facCtx.nameAr,
          invited_by_member_code: memberCode,
          coach_member_code: coachMemberCode,
          coach_id: coachId,
          coach_name_ar: coachNameAr,
          job_id: jobId,
          job_title_ar: jobTitleAr,
          message_ar: messageAr,
          status: "pending",
          updated_at: new Date().toISOString(),
        })
        .select("*")
        .limit(1);

      if (error && isMissingRelationError(error)) {
        return NextResponse.json({ ok: false, error: "schema_not_migrated" }, { status: 503, headers: NO_STORE_HEADERS });
      }
      if (!error && Array.isArray(data) && data[0]) {
        invitation = mapInvitationRow(data[0] as unknown as Record<string, unknown>);
      }
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `insert into public.captenly_job_invitations
            (id, facility_id, facility_name_ar, invited_by_member_code, coach_member_code, coach_id, coach_name_ar, job_id, job_title_ar, message_ar, status, updated_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending',now())
           returning *`,
          [id, facCtx.facilityId, facCtx.nameAr, memberCode, coachMemberCode, coachId, coachNameAr, jobId, jobTitleAr, messageAr]
        );
        return rows[0] ? mapInvitationRow(rows[0] as Record<string, unknown>) : null;
      });
      if (pg.ok) invitation = pg.value;
    }

    await insertMemberNotification({
      memberCode: coachMemberCode,
      titleAr: `دعوة توظيف من «${facCtx.nameAr}»`,
      messageAr: `وجّهت لك ${facCtx.nameAr} دعوة للتقديم على «${jobTitleAr}». بيانات تواصلك محمية حتى تقبل الدعوة.`,
      actionLabelAr: "عرض الدعوة",
      actionHref: "/dashboard/coach?tab=jobs",
    });

    return NextResponse.json(
      { ok: Boolean(invitation), invitation, messageAr: "تم إرسال دعوة التقديم للكابتن مع حماية بيانات التواصل ✓" },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }
}

export async function PATCH(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const invitationId = String(body.invitationId || "").trim();
    const decision = body.decision === "accepted" ? "accepted" : body.decision === "declined" ? "declined" : null;
    if (!invitationId || !decision) {
      return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const admin = getSupabaseAdminClient();
    let invRow: Record<string, unknown> | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_job_invitations")
        .select("*")
        .eq("id", invitationId)
        .limit(1);
      invRow = (data?.[0] as unknown as Record<string, unknown> | undefined) || null;
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(`select * from public.captenly_job_invitations where id = $1 limit 1`, [
          invitationId,
        ]);
        return (rows[0] as Record<string, unknown> | undefined) || null;
      });
      if (pg.ok) invRow = pg.value;
    }

    if (!invRow) {
      return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    if (String(invRow.coach_member_code || "").trim().toUpperCase() !== memberCode) {
      return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    let updated: JobInvitationRecord | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_job_invitations")
        .update({ status: decision, updated_at: new Date().toISOString() })
        .eq("id", invitationId)
        .select("*")
        .limit(1);
      if (data?.[0]) updated = mapInvitationRow(data[0] as unknown as Record<string, unknown>);
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `update public.captenly_job_invitations set status = $2, updated_at = now() where id = $1 returning *`,
          [invitationId, decision]
        );
        return rows[0] ? mapInvitationRow(rows[0] as Record<string, unknown>) : null;
      });
      if (pg.ok) updated = pg.value;
    }

    if (decision === "accepted") {
      await insertMemberNotification({
        memberCode: String(invRow.invited_by_member_code || ""),
        titleAr: `قبل الكابتن ${String(invRow.coach_name_ar || "")} دعوتكم للتوظيف`,
        messageAr: `أصبحت بيانات التواصل مع الكابتن متاحة الآن في قسم تصفح الكباتن للتوظيف.`,
        actionLabelAr: "عرض الكباتن",
        actionHref: "/jobs/coaches",
      });
    }

    return NextResponse.json(
      {
        ok: Boolean(updated),
        invitation: updated,
        messageAr: decision === "accepted" ? "تم قبول الدعوة وإتاحة تواصلك مع المنشأة ✓" : "تم الاعتذار عن الدعوة.",
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }
}
