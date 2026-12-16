import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller, hasFacilityStaffAccess } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { isMissingRelationError, isUniqueViolationError } from "@/lib/server/dbHelpers";
import { validateCvFile } from "@/lib/server/cvParser";
import { resolveAuthorizedFacilityContext } from "@/lib/server/facilityAccess";
import {
  getFacilityOwnerMemberCode,
  insertMemberNotification,
  JOB_PUBLIC_SELECT,
  mapJobRow,
} from "@/lib/server/phase2DbHelpers";
import type {
  JobApplicationRecord,
  JobApplicationStatus,
  JobCvSource,
  JobInvitationRecord,
  JobListing,
} from "@/types/jobsAndCv";

export const dynamic = "force-dynamic";
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const APPLICATION_SELECT_SAFE =
  "id, job_id, facility_id, coach_member_code, coach_id, coach_name_ar, coach_title_ar, coach_city_ar, coach_experience_years, coach_certs_ar, cover_note_ar, cv_source, cv_file_name, cv_file_mime, status, interview_at_iso, interview_note_ar, facility_note_ar, coach_confirmed_interview, created_at, updated_at";

const VALID_FACILITY_NEXT_STATUS = new Set<JobApplicationStatus>([
  "under_review",
  "interview",
  "accepted",
  "rejected",
]);

function mapApplicationRow(
  row: Record<string, unknown>,
  meta?: {
    jobTitleAr?: string;
    facilityNameAr?: string;
    contact?: { phone?: string; whatsapp?: string; email?: string };
  }
): JobApplicationRecord {
  const status = (row.status as JobApplicationStatus) || "submitted";
  const contactUnlocked = status === "accepted" && Boolean(meta?.contact);
  const cvSource = (row.cv_source as JobCvSource) || "profile_only";

  return {
    id: String(row.id || ""),
    jobId: String(row.job_id || ""),
    facilityId: String(row.facility_id || ""),
    jobTitleAr: meta?.jobTitleAr,
    facilityNameAr: meta?.facilityNameAr,
    coachMemberCode: String(row.coach_member_code || ""),
    coachId: typeof row.coach_id === "string" && row.coach_id ? row.coach_id : undefined,
    coachNameAr: String(row.coach_name_ar || ""),
    coachTitleAr: String(row.coach_title_ar || ""),
    coachCityAr: String(row.coach_city_ar || ""),
    coachExperienceYears: Number(row.coach_experience_years || 0),
    coachCertsAr: Array.isArray(row.coach_certs_ar)
      ? row.coach_certs_ar.map((x) => String(x || "").trim()).filter(Boolean)
      : [],
    coverNoteAr: String(row.cover_note_ar || ""),
    cvSource,
    cvFileName: typeof row.cv_file_name === "string" && row.cv_file_name ? row.cv_file_name : undefined,
    cvFileMime: typeof row.cv_file_mime === "string" && row.cv_file_mime ? row.cv_file_mime : undefined,
    hasCvFile: cvSource === "saved_cv" || Boolean(row.cv_file_name),
    status,
    interviewAtIso: row.interview_at_iso ? String(row.interview_at_iso) : undefined,
    interviewNoteAr:
      typeof row.interview_note_ar === "string" && row.interview_note_ar
        ? row.interview_note_ar
        : undefined,
    facilityNoteAr:
      typeof row.facility_note_ar === "string" && row.facility_note_ar
        ? row.facility_note_ar
        : undefined,
    coachConfirmedInterview: Boolean(row.coach_confirmed_interview),
    contactUnlocked,
    ...(contactUnlocked && meta?.contact?.phone ? { contactPhone: meta.contact.phone } : {}),
    ...(contactUnlocked && meta?.contact?.whatsapp ? { contactWhatsapp: meta.contact.whatsapp } : {}),
    ...(contactUnlocked && meta?.contact?.email ? { contactEmail: meta.contact.email } : {}),
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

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

async function fetchContactsForAcceptedCodes(
  acceptedCodes: string[]
): Promise<Map<string, { phone?: string; whatsapp?: string; email?: string }>> {
  const map = new Map<string, { phone?: string; whatsapp?: string; email?: string }>();
  const unique = Array.from(new Set(acceptedCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return map;

  const admin = getSupabaseAdminClient();
  if (admin) {
    const { data } = await admin
      .from("captenly_profiles")
      .select("member_code, phone, email")
      .in("member_code", unique);
    if (Array.isArray(data)) {
      for (const r of data) {
        const code = String(r.member_code || "").trim().toUpperCase();
        if (!code) continue;
        map.set(code, {
          phone: typeof r.phone === "string" && r.phone ? r.phone : undefined,
          whatsapp: typeof r.phone === "string" && r.phone ? r.phone : undefined,
          email: typeof r.email === "string" && r.email ? r.email : undefined,
        });
      }
    }
    return map;
  }

  const pg = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select member_code, phone, email from public.captenly_profiles where upper(member_code) = any($1::text[])`,
      [unique]
    );
    return rows as Array<{ member_code?: string; phone?: string; email?: string }>;
  });
  if (pg.ok) {
    for (const r of pg.value) {
      const code = String(r.member_code || "").trim().toUpperCase();
      if (!code) continue;
      map.set(code, {
        phone: r.phone || undefined,
        whatsapp: r.phone || undefined,
        email: r.email || undefined,
      });
    }
  }
  return map;
}

export async function GET(request: NextRequest) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const sp = request.nextUrl.searchParams;
  const scope = sp.get("scope") || "coach";
  const admin = getSupabaseAdminClient();

  if (scope === "facility") {
    const requestedFacId = (sp.get("facilityId") || "").trim();
    const facCtx = await resolveAuthorizedFacilityContext(caller, requestedFacId);
    if (!facCtx) {
      return NextResponse.json({ ok: false, error: "forbidden", applications: [] }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const filterJobId = (sp.get("jobId") || "").trim();
    const filterStatus = (sp.get("status") || "").trim();
    const filterQ = (sp.get("q") || "").trim().toLowerCase();

    let appRows: Record<string, unknown>[] = [];
    let jobsById = new Map<string, JobListing>();

    if (admin) {
      const [{ data: jobData }, { data: appData, error: appErr }] = await Promise.all([
        admin
          .from("captenly_jobs")
          .select(JOB_PUBLIC_SELECT)
          .eq("facility_id", facCtx.facilityId),
        admin
          .from("captenly_job_applications")
          .select(APPLICATION_SELECT_SAFE)
          .eq("facility_id", facCtx.facilityId)
          .order("created_at", { ascending: false })
          .limit(200),
      ]);
      if (appErr && isMissingRelationError(appErr)) {
        return NextResponse.json(
          { ok: true, applications: [], jobs: [], facility: facCtx, schemaPending: true },
          { headers: NO_STORE_HEADERS }
        );
      }
      if (Array.isArray(jobData)) {
        jobsById = new Map(
          jobData.map((r) => {
            const j = mapJobRow(r as unknown as Record<string, unknown>);
            return [j.id, j];
          })
        );
      }
      if (Array.isArray(appData)) {
        appRows = appData as unknown as Record<string, unknown>[];
      }
    } else {
      const pg = await withPgClient(async (client) => {
        const [jRes, aRes] = await Promise.all([
          client.query(`select ${JOB_PUBLIC_SELECT} from public.captenly_jobs where facility_id = $1`, [
            facCtx.facilityId,
          ]),
          client.query(
            `select ${APPLICATION_SELECT_SAFE} from public.captenly_job_applications where facility_id = $1 order by created_at desc limit 200`,
            [facCtx.facilityId]
          ),
        ]);
        return { jobs: jRes.rows, apps: aRes.rows };
      });
      if (pg.ok) {
        jobsById = new Map(
          pg.value.jobs.map((r) => {
            const j = mapJobRow(r as Record<string, unknown>);
            return [j.id, j];
          })
        );
        appRows = pg.value.apps as Record<string, unknown>[];
      }
    }

    // Load contacts strictly ONLY for accepted applications
    const acceptedCodes = appRows
      .filter((r) => r.status === "accepted")
      .map((r) => String(r.coach_member_code || ""));
    const contactMap = await fetchContactsForAcceptedCodes(acceptedCodes);

    const applications = appRows
      .map((r) => {
        const j = jobsById.get(String(r.job_id || ""));
        const coachCode = String(r.coach_member_code || "").trim().toUpperCase();
        const contact = r.status === "accepted" ? contactMap.get(coachCode) : undefined;
        return mapApplicationRow(r, {
          jobTitleAr: j?.titleAr,
          facilityNameAr: facCtx.nameAr,
          contact,
        });
      })
      .filter((a) => {
        if (filterJobId && filterJobId !== "all" && a.jobId !== filterJobId) return false;
        if (filterStatus && filterStatus !== "all" && a.status !== filterStatus) return false;
        if (filterQ) {
          const hay = `${a.coachNameAr} ${a.coachTitleAr} ${a.coachCertsAr.join(" ")}`.toLowerCase();
          if (!hay.includes(filterQ)) return false;
        }
        return true;
      });

    return NextResponse.json(
      { ok: true, applications, jobs: Array.from(jobsById.values()), facility: facCtx },
      { headers: NO_STORE_HEADERS }
    );
  }

  // scope === "coach" -> caller's own applications, incoming invitations, and saved jobs
  let applications: JobApplicationRecord[] = [];
  let invitations: JobInvitationRecord[] = [];
  let savedJobs: JobListing[] = [];

  if (admin) {
    const [appsRes, invRes, savedRes] = await Promise.all([
      admin
        .from("captenly_job_applications")
        .select(APPLICATION_SELECT_SAFE)
        .eq("coach_member_code", memberCode)
        .order("updated_at", { ascending: false })
        .limit(100),
      admin
        .from("captenly_job_invitations")
        .select("*")
        .eq("coach_member_code", memberCode)
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("captenly_saved_jobs")
        .select("job_id")
        .eq("member_code", memberCode),
    ]);

    if (appsRes.error && isMissingRelationError(appsRes.error)) {
      return NextResponse.json(
        { ok: true, applications: [], invitations: [], savedJobs: [], schemaPending: true },
        { headers: NO_STORE_HEADERS }
      );
    }

    const jobIds = new Set<string>();
    const rawApps = Array.isArray(appsRes.data) ? (appsRes.data as unknown as Record<string, unknown>[]) : [];
    const rawSavedIds = Array.isArray(savedRes.data)
      ? savedRes.data.map((r) => String(r.job_id || "")).filter(Boolean)
      : [];
    rawApps.forEach((a) => a.job_id && jobIds.add(String(a.job_id)));
    rawSavedIds.forEach((id) => jobIds.add(id));

    const jobsMap = new Map<string, JobListing>();
    if (jobIds.size > 0) {
      const { data: jobsData } = await admin
        .from("captenly_jobs")
        .select(JOB_PUBLIC_SELECT)
        .in("id", Array.from(jobIds));
      if (Array.isArray(jobsData)) {
        for (const jr of jobsData) {
          const j = mapJobRow(jr as unknown as Record<string, unknown>);
          jobsMap.set(j.id, j);
        }
      }
    }

    applications = rawApps.map((r) => {
      const j = jobsMap.get(String(r.job_id || ""));
      return mapApplicationRow(r, {
        jobTitleAr: j?.titleAr,
        facilityNameAr: j?.facilityNameAr,
      });
    });
    invitations = Array.isArray(invRes.data)
      ? invRes.data.map((r) => mapInvitationRow(r as unknown as Record<string, unknown>))
      : [];
    savedJobs = rawSavedIds
      .map((id) => jobsMap.get(id))
      .filter((j): j is JobListing => Boolean(j && j.status === "published"));
  } else {
    const pg = await withPgClient(async (client) => {
      const [appsRes, invRes, savedRes] = await Promise.all([
        client.query(
          `select a.*, j.title_ar as job_title_ar, j.facility_name_ar
           from public.captenly_job_applications a
           left join public.captenly_jobs j on j.id = a.job_id
           where upper(a.coach_member_code) = upper($1)
           order by a.updated_at desc limit 100`,
          [memberCode]
        ),
        client.query(
          `select * from public.captenly_job_invitations where upper(coach_member_code) = upper($1) order by created_at desc limit 100`,
          [memberCode]
        ),
        client.query(
          `select j.* from public.captenly_saved_jobs s
           join public.captenly_jobs j on j.id = s.job_id
           where upper(s.member_code) = upper($1) and j.status = 'published'
           order by s.created_at desc`,
          [memberCode]
        ),
      ]);
      return { apps: appsRes.rows, invs: invRes.rows, saved: savedRes.rows };
    });
    if (pg.ok) {
      applications = pg.value.apps.map((r) =>
        mapApplicationRow(r as Record<string, unknown>, {
          jobTitleAr: r.job_title_ar ? String(r.job_title_ar) : undefined,
          facilityNameAr: r.facility_name_ar ? String(r.facility_name_ar) : undefined,
        })
      );
      invitations = pg.value.invs.map((r) => mapInvitationRow(r as Record<string, unknown>));
      savedJobs = pg.value.saved.map((r) => mapJobRow(r as Record<string, unknown>));
    }
  }

  return NextResponse.json(
    { ok: true, applications, invitations, savedJobs },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", messageAr: "يرجى تسجيل الدخول للتقديم على الوظيفة." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await enforceRateLimit({
    bucket: "supabase:job-apply",
    identifier: `${memberCode}:${getClientIp(request)}`,
    limit: 20,
    windowSec: 3600,
  });
  if (!rl.allowed) return rateLimitExceededResponse(rl.retryAfterSec);

  const contentType = request.headers.get("content-type") || "";
  let jobId = "";
  let coverNoteAr = "";
  let cvSource: JobCvSource = "profile_only";
  let uploadedFileName: string | null = null;
  let uploadedFileMime: string | null = null;
  let uploadedFileBase64: string | null = null;

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      jobId = String(form.get("jobId") || "").trim();
      coverNoteAr = String(form.get("coverNoteAr") || "").trim().slice(0, 1200);
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { ok: false, error: "missing_cv_file", messageAr: "يرجى إرفاق ملف السيرة الذاتية." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const validation = validateCvFile(bytes, file.name || "cv.pdf");
      if (!validation.ok) {
        return NextResponse.json(
          { ok: false, error: "invalid_cv_file", messageAr: validation.messageAr },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      cvSource = "uploaded_cv";
      uploadedFileName = validation.value.safeFileName;
      uploadedFileMime = validation.value.mime;
      uploadedFileBase64 = validation.value.bytes.toString("base64");
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      jobId = String(body.jobId || "").trim();
      coverNoteAr = String(body.coverNoteAr || "").trim().slice(0, 1200);
      const rawSource = String(body.cvSource || "profile_only");
      cvSource = rawSource === "saved_cv" ? "saved_cv" : "profile_only";
    }
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  if (!jobId) {
    return NextResponse.json({ ok: false, error: "missing_job_id" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const admin = getSupabaseAdminClient();
  let job: JobListing | null = null;
  if (admin) {
    const { data, error } = await admin
      .from("captenly_jobs")
      .select(JOB_PUBLIC_SELECT)
      .eq("id", jobId)
      .limit(1);
    if (error && isMissingRelationError(error)) {
      return NextResponse.json({ ok: false, error: "schema_not_migrated" }, { status: 503, headers: NO_STORE_HEADERS });
    }
    if (Array.isArray(data) && data[0]) job = mapJobRow(data[0] as unknown as Record<string, unknown>);
  } else {
    const pg = await withPgClient(async (client) => {
      const { rows } = await client.query(`select ${JOB_PUBLIC_SELECT} from public.captenly_jobs where id = $1 limit 1`, [jobId]);
      return rows[0] ? mapJobRow(rows[0] as Record<string, unknown>) : null;
    });
    if (pg.ok) job = pg.value;
  }

  if (!job || job.status !== "published") {
    return NextResponse.json(
      { ok: false, error: "job_not_open", messageAr: "هذه الوظيفة غير متاحة للتقديم حالياً." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  // Load applicant profile + optional saved CV snapshot from server DB
  let coachNameAr = "كابتن سباحة";
  let coachTitleAr = caller.role === "coach" ? "مدرب سباحة" : "متقدم للتدريب";
  let coachCityAr = "";
  let coachExp = 0;
  let coachCerts: string[] = [];

  if (admin) {
    const [{ data: profRows }, { data: cvRows }] = await Promise.all([
      admin.from("captenly_profiles").select("full_name_ar, city").eq("member_code", memberCode).limit(1),
      admin
        .from("captenly_coach_cvs")
        .select("file_name, file_mime, extracted_data")
        .eq("member_code", memberCode)
        .limit(1),
    ]);
    const prof = profRows?.[0] as Record<string, unknown> | undefined;
    if (prof?.full_name_ar) coachNameAr = String(prof.full_name_ar);
    if (prof?.city) coachCityAr = String(prof.city);

    const cvRow = cvRows?.[0] as Record<string, unknown> | undefined;
    if (cvRow?.extracted_data && typeof cvRow.extracted_data === "object") {
      const ed = cvRow.extracted_data as Record<string, unknown>;
      if (typeof ed.fullNameAr === "string" && ed.fullNameAr.trim()) coachNameAr = ed.fullNameAr.trim();
      if (typeof ed.titleAr === "string" && ed.titleAr.trim()) coachTitleAr = ed.titleAr.trim();
      if (Number(ed.yearsExperience) > 0) coachExp = Number(ed.yearsExperience);
      if (Array.isArray(ed.certifications)) {
        coachCerts = ed.certifications
          .map((c) => (c && typeof c === "object" ? String((c as { titleAr?: unknown }).titleAr || "") : ""))
          .filter(Boolean)
          .slice(0, 8);
      }
    }
    if (cvSource === "saved_cv" && cvRow?.file_name) {
      uploadedFileName = String(cvRow.file_name);
      uploadedFileMime = String(cvRow.file_mime || "application/pdf");
    } else if (cvSource === "saved_cv" && !cvRow?.file_name) {
      cvSource = "profile_only";
    }
  }

  const appId = `app-${crypto.randomUUID()}`;
  const insertRow = {
    id: appId,
    job_id: job.id,
    facility_id: job.facilityId,
    coach_member_code: memberCode,
    coach_id: caller.linkedCoachId || null,
    coach_name_ar: coachNameAr.slice(0, 120),
    coach_title_ar: coachTitleAr.slice(0, 120),
    coach_city_ar: coachCityAr.slice(0, 80),
    coach_experience_years: coachExp,
    coach_certs_ar: coachCerts,
    cover_note_ar: coverNoteAr,
    cv_source: cvSource,
    cv_file_name: uploadedFileName,
    cv_file_mime: uploadedFileMime,
    cv_file_base64: uploadedFileBase64,
    status: "submitted" as const,
    coach_confirmed_interview: false,
    updated_at: new Date().toISOString(),
  };

  let savedApp: JobApplicationRecord | null = null;
  if (admin) {
    const { data, error } = await admin
      .from("captenly_job_applications")
      .insert(insertRow)
      .select(APPLICATION_SELECT_SAFE)
      .limit(1);
    if (error) {
      if (isUniqueViolationError(error)) {
        return NextResponse.json(
          { ok: false, error: "already_applied", messageAr: "تم التقديم على هذه الوظيفة مسبقاً." },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }
      return NextResponse.json({ ok: false, error: "apply_failed" }, { status: 500, headers: NO_STORE_HEADERS });
    }
    if (Array.isArray(data) && data[0]) {
      savedApp = mapApplicationRow(data[0] as unknown as Record<string, unknown>, {
        jobTitleAr: job.titleAr,
        facilityNameAr: job.facilityNameAr,
      });
      await admin
        .from("captenly_jobs")
        .update({ applications_count: (job.applicationsCount || 0) + 1, updated_at: new Date().toISOString() })
        .eq("id", job.id);
    }
  } else {
    const pg = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `insert into public.captenly_job_applications (
          id, job_id, facility_id, coach_member_code, coach_id, coach_name_ar, coach_title_ar,
          coach_city_ar, coach_experience_years, coach_certs_ar, cover_note_ar, cv_source,
          cv_file_name, cv_file_mime, cv_file_base64, status, coach_confirmed_interview, updated_at
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'submitted',false,now())
        returning ${APPLICATION_SELECT_SAFE}`,
        [
          insertRow.id,
          insertRow.job_id,
          insertRow.facility_id,
          insertRow.coach_member_code,
          insertRow.coach_id,
          insertRow.coach_name_ar,
          insertRow.coach_title_ar,
          insertRow.coach_city_ar,
          insertRow.coach_experience_years,
          insertRow.coach_certs_ar,
          insertRow.cover_note_ar,
          insertRow.cv_source,
          insertRow.cv_file_name,
          insertRow.cv_file_mime,
          insertRow.cv_file_base64,
        ]
      );
      await client.query(
        `update public.captenly_jobs set applications_count = coalesce(applications_count, 0) + 1, updated_at = now() where id = $1`,
        [job.id]
      );
      return rows[0]
        ? mapApplicationRow(rows[0] as Record<string, unknown>, {
            jobTitleAr: job.titleAr,
            facilityNameAr: job.facilityNameAr,
          })
        : null;
    });
    if (!pg.ok && pg.errorCode === "23505") {
      return NextResponse.json(
        { ok: false, error: "already_applied", messageAr: "تم التقديم على هذه الوظيفة مسبقاً." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }
    if (pg.ok) savedApp = pg.value;
  }

  const ownerCode = await getFacilityOwnerMemberCode(job.facilityId);
  await insertMemberNotification({
    memberCode: ownerCode,
    titleAr: `طلب توظيف جديد على «${job.titleAr}»`,
    messageAr: `تقدّم ${coachNameAr} للوظيفة عبر كابتنلي. راجع الطلب من قسم التوظيف والوظائف.`,
    actionLabelAr: "مراجعة المتقدمين",
    actionHref: "/dashboard/facility?tab=jobs",
  });

  return NextResponse.json(
    { ok: true, application: savedApp, messageAr: "تم إرسال طلبك بنجاح ✓" },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const applicationId = String(body.applicationId || "").trim();
    if (!applicationId) {
      return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const admin = getSupabaseAdminClient();
    let appRow: Record<string, unknown> | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_job_applications")
        .select(APPLICATION_SELECT_SAFE)
        .eq("id", applicationId)
        .limit(1);
      appRow = (data?.[0] as unknown as Record<string, unknown> | undefined) || null;
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select ${APPLICATION_SELECT_SAFE} from public.captenly_job_applications where id = $1 limit 1`,
          [applicationId]
        );
        return (rows[0] as Record<string, unknown> | undefined) || null;
      });
      if (pg.ok) appRow = pg.value;
    }

    if (!appRow) {
      return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const appCoachCode = String(appRow.coach_member_code || "").trim().toUpperCase();
    const isApplicant = appCoachCode === memberCode;
    const isFacilityAuth =
      caller.isAdmin ||
      (await hasFacilityStaffAccess(String(appRow.facility_id || ""), caller, ["general_staff"]));

    if (!isApplicant && !isFacilityAuth) {
      return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const action = typeof body.action === "string" ? body.action.trim() : "";

    // Applicant-only safe transitions
    if (!isFacilityAuth) {
      if (action !== "withdraw" && action !== "confirm_interview") {
        return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: NO_STORE_HEADERS });
      }
      if (action === "confirm_interview" && appRow.status !== "interview") {
        return NextResponse.json(
          { ok: false, error: "invalid_state", messageAr: "لا يوجد موعد مقابلة نشط لتأكيده." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const patch =
        action === "withdraw"
          ? { status: "withdrawn", updated_at: new Date().toISOString() }
          : { coach_confirmed_interview: true, updated_at: new Date().toISOString() };

      let updated: JobApplicationRecord | null = null;
      if (admin) {
        const { data } = await admin
          .from("captenly_job_applications")
          .update(patch)
          .eq("id", applicationId)
          .select(APPLICATION_SELECT_SAFE)
          .limit(1);
        if (data?.[0]) updated = mapApplicationRow(data[0] as unknown as Record<string, unknown>);
      } else {
        const pg = await withPgClient(async (client) => {
          const { rows } = await client.query(
            action === "withdraw"
              ? `update public.captenly_job_applications set status = 'withdrawn', updated_at = now() where id = $1 returning ${APPLICATION_SELECT_SAFE}`
              : `update public.captenly_job_applications set coach_confirmed_interview = true, updated_at = now() where id = $1 returning ${APPLICATION_SELECT_SAFE}`,
            [applicationId]
          );
          return rows[0] ? mapApplicationRow(rows[0] as Record<string, unknown>) : null;
        });
        if (pg.ok) updated = pg.value;
      }

      return NextResponse.json(
        {
          ok: Boolean(updated),
          application: updated,
          messageAr: action === "withdraw" ? "تم سحب طلب التقديم." : "تم تأكيد حضور المقابلة ✓",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Facility manager / general_staff / admin review transition
    const nextStatus = String(body.status || appRow.status || "under_review") as JobApplicationStatus;
    if (!VALID_FACILITY_NEXT_STATUS.has(nextStatus)) {
      return NextResponse.json({ ok: false, error: "invalid_status" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const interviewAtIso =
      typeof body.interviewAtIso === "string" && body.interviewAtIso.trim()
        ? body.interviewAtIso.trim().slice(0, 60)
        : (appRow.interview_at_iso ? String(appRow.interview_at_iso) : null);
    const interviewNoteAr =
      typeof body.interviewNoteAr === "string"
        ? body.interviewNoteAr.trim().slice(0, 400)
        : (typeof appRow.interview_note_ar === "string" ? appRow.interview_note_ar : null);
    const facilityNoteAr =
      typeof body.facilityNoteAr === "string"
        ? body.facilityNoteAr.trim().slice(0, 500)
        : (typeof appRow.facility_note_ar === "string" ? appRow.facility_note_ar : null);

    let updatedRow: Record<string, unknown> | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_job_applications")
        .update({
          status: nextStatus,
          interview_at_iso: interviewAtIso,
          interview_note_ar: interviewNoteAr,
          facility_note_ar: facilityNoteAr,
          updated_at: new Date().toISOString(),
        })
        .eq("id", applicationId)
        .select(APPLICATION_SELECT_SAFE)
        .limit(1);
      updatedRow = (data?.[0] as unknown as Record<string, unknown> | undefined) || null;
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `update public.captenly_job_applications set
             status = $2,
             interview_at_iso = $3,
             interview_note_ar = $4,
             facility_note_ar = $5,
             updated_at = now()
           where id = $1
           returning ${APPLICATION_SELECT_SAFE}`,
          [applicationId, nextStatus, interviewAtIso, interviewNoteAr, facilityNoteAr]
        );
        return (rows[0] as Record<string, unknown> | undefined) || null;
      });
      if (pg.ok) updatedRow = pg.value;
    }

    if (!updatedRow) {
      return NextResponse.json({ ok: false, error: "update_failed" }, { status: 500, headers: NO_STORE_HEADERS });
    }

    const contactMap =
      nextStatus === "accepted" ? await fetchContactsForAcceptedCodes([appCoachCode]) : undefined;
    const mapped = mapApplicationRow(updatedRow, {
      contact: contactMap?.get(appCoachCode),
    });

    const statusMsgMap: Record<JobApplicationStatus, string> = {
      submitted: "تم استلام طلبك",
      under_review: "طلبك قيد المراجعة الآن",
      interview: "تمت دعوتك لمقابلة توظيف — راجع التفاصيل وأكّد الموعد",
      accepted: "مبروك! تم قبول طلب التوظيف وإتاحة بيانات التواصل مع الجهة",
      rejected: "نعتذر، لم يتم اختيار الطلب لهذه الوظيفة",
      withdrawn: "تم سحب الطلب",
    };

    await insertMemberNotification({
      memberCode: appCoachCode,
      titleAr: "تحديث على طلب التوظيف الخاص بك",
      messageAr: statusMsgMap[nextStatus],
      actionLabelAr: "متابعة طلباتي",
      actionHref: "/dashboard/coach?tab=jobs",
    });

    return NextResponse.json(
      { ok: true, application: mapped, messageAr: "تم تحديث حالة المتقدم بنجاح ✓" },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }
}
