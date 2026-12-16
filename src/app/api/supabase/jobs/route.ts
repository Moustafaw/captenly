import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller, hasFacilityStaffAccess } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { isMissingRelationError } from "@/lib/server/dbHelpers";
import { resolveAuthorizedFacilityContext } from "@/lib/server/facilityAccess";
import { JOB_PUBLIC_SELECT, mapJobRow } from "@/lib/server/phase2DbHelpers";
import { findProhibitedMedicalKeyword } from "@/lib/medicalCompliance";
import type { JobEmploymentType, JobListing, JobPaySystem, JobStatus } from "@/types/jobsAndCv";

export const dynamic = "force-dynamic";
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const VALID_EMPLOYMENT_TYPES = new Set<JobEmploymentType>([
  "full_time",
  "part_time",
  "hourly",
  "seasonal",
]);
const VALID_PAY_SYSTEMS = new Set<JobPaySystem>([
  "monthly",
  "per_session",
  "hourly",
  "negotiable",
]);
const VALID_STATUSES = new Set<JobStatus>(["draft", "published", "closed"]);

function cleanStringList(raw: unknown, maxItems = 15, maxLen = 160): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((x) => String(x || "").trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof raw === "string") {
    return raw
      .split(/\r?\n|،|,/)
      .map((x) => x.trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const id = (sp.get("id") || "").trim();
  const scope = (sp.get("scope") || "").trim();
  const admin = getSupabaseAdminClient();

  if (id) {
    let jobRow: Record<string, unknown> | null = null;
    if (admin) {
      try {
        const { data, error } = await admin
          .from("captenly_jobs")
          .select(JOB_PUBLIC_SELECT)
          .eq("id", id)
          .limit(1);
        if (error && isMissingRelationError(error)) {
          return NextResponse.json({ ok: true, job: null, similarJobs: [] }, { headers: NO_STORE_HEADERS });
        }
        jobRow = (data?.[0] as Record<string, unknown> | undefined) || null;
      } catch {
        // fall through
      }
    }
    if (!jobRow) {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select ${JOB_PUBLIC_SELECT} from public.captenly_jobs where id = $1 limit 1`,
          [id]
        );
        return (rows[0] as Record<string, unknown> | undefined) || null;
      });
      if (pg.ok) jobRow = pg.value;
    }

    if (!jobRow) {
      return NextResponse.json({ ok: false, error: "not_found", job: null }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const job = mapJobRow(jobRow);
    const caller = await getServerCaller();

    if (job.status !== "published") {
      const canSeeUnpublished =
        caller.authenticated &&
        (caller.isAdmin || (await hasFacilityStaffAccess(job.facilityId, caller, ["general_staff"])));
      if (!canSeeUnpublished) {
        return NextResponse.json({ ok: false, error: "not_found", job: null }, { status: 404, headers: NO_STORE_HEADERS });
      }
    }

    // Fetch similar published jobs + caller state (hasApplied, isSaved, hasSavedCv)
    let similarJobs: JobListing[] = [];
    if (admin) {
      const { data: simRows } = await admin
        .from("captenly_jobs")
        .select(JOB_PUBLIC_SELECT)
        .eq("status", "published")
        .neq("id", job.id)
        .order("created_at", { ascending: false })
        .limit(4);
      if (Array.isArray(simRows)) {
        similarJobs = simRows.map((r) => mapJobRow(r as unknown as Record<string, unknown>)).slice(0, 3);
      }
    }

    let hasApplied = false;
    let isSaved = false;
    let hasSavedCv = false;
    const callerCode = (caller.memberCode || "").trim().toUpperCase();
    if (caller.authenticated && callerCode && admin) {
      const [{ data: appHit }, { data: savedHit }, { data: cvHit }] = await Promise.all([
        admin
          .from("captenly_job_applications")
          .select("id")
          .eq("job_id", job.id)
          .eq("coach_member_code", callerCode)
          .limit(1),
        admin
          .from("captenly_saved_jobs")
          .select("job_id")
          .eq("member_code", callerCode)
          .eq("job_id", job.id)
          .limit(1),
        admin
          .from("captenly_coach_cvs")
          .select("file_name, review_confirmed")
          .eq("member_code", callerCode)
          .limit(1),
      ]);
      hasApplied = Boolean(Array.isArray(appHit) && appHit.length > 0);
      isSaved = Boolean(Array.isArray(savedHit) && savedHit.length > 0);
      hasSavedCv = Boolean(Array.isArray(cvHit) && cvHit[0] && (cvHit[0].file_name || cvHit[0].review_confirmed));
    }

    return NextResponse.json(
      { ok: true, job, similarJobs, hasApplied, isSaved, hasSavedCv },
      { headers: caller.authenticated ? NO_STORE_HEADERS : { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } }
    );
  }

  if (scope === "mine") {
    const caller = await getServerCaller();
    if (!caller.authenticated) {
      return NextResponse.json({ ok: false, error: "unauthorized", jobs: [] }, { status: 401, headers: NO_STORE_HEADERS });
    }
    const requestedFacId = (sp.get("facilityId") || "").trim();
    const facCtx = await resolveAuthorizedFacilityContext(caller, requestedFacId);
    if (!facCtx) {
      return NextResponse.json({ ok: false, error: "forbidden", jobs: [] }, { status: 403, headers: NO_STORE_HEADERS });
    }

    if (admin) {
      const { data, error } = await admin
        .from("captenly_jobs")
        .select(JOB_PUBLIC_SELECT)
        .eq("facility_id", facCtx.facilityId)
        .order("updated_at", { ascending: false })
        .limit(100);
      if (!error && Array.isArray(data)) {
        return NextResponse.json(
          { ok: true, jobs: data.map((r) => mapJobRow(r as unknown as Record<string, unknown>)), facility: facCtx },
          { headers: NO_STORE_HEADERS }
        );
      }
      if (isMissingRelationError(error)) {
        return NextResponse.json({ ok: true, jobs: [], facility: facCtx, schemaPending: true }, { headers: NO_STORE_HEADERS });
      }
    }

    const pg = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `select ${JOB_PUBLIC_SELECT} from public.captenly_jobs where facility_id = $1 order by updated_at desc limit 100`,
        [facCtx.facilityId]
      );
      return rows.map((r) => mapJobRow(r as Record<string, unknown>));
    });
    return NextResponse.json(
      { ok: true, jobs: pg.ok ? pg.value : [], facility: facCtx },
      { headers: NO_STORE_HEADERS }
    );
  }

  // Public published jobs marketplace list
  const q = (sp.get("q") || "").trim().toLowerCase();
  const governorate = (sp.get("governorate") || "").trim();
  const entityType = (sp.get("entityType") || "").trim();
  const employmentType = (sp.get("employmentType") || "").trim();
  const specialty = (sp.get("specialty") || "").trim().toLowerCase();
  const minExp = Math.max(0, Math.min(30, Number(sp.get("minExp") || "0") || 0));
  const limit = Math.max(1, Math.min(50, Number(sp.get("limit") || "30") || 30));
  const offset = Math.max(0, Number(sp.get("offset") || "0") || 0);

  let rows: Record<string, unknown>[] = [];
  if (admin) {
    try {
      let query = admin
        .from("captenly_jobs")
        .select(JOB_PUBLIC_SELECT)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .range(offset, offset + limit + 20);
      if (governorate && governorate !== "الكل" && governorate !== "كل مصر") {
        query = query.eq("governorate_ar", governorate);
      }
      if (entityType && entityType !== "all") {
        query = query.eq("entity_type", entityType);
      }
      if (employmentType && employmentType !== "all") {
        query = query.eq("employment_type", employmentType);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        rows = data as unknown as Record<string, unknown>[];
      } else if (isMissingRelationError(error)) {
        return NextResponse.json({ ok: true, jobs: [], savedJobIds: [] }, { headers: NO_STORE_HEADERS });
      }
    } catch {
      // fall through
    }
  } else {
    const pg = await withPgClient(async (client) => {
      const { rows: pgRows } = await client.query(
        `select ${JOB_PUBLIC_SELECT} from public.captenly_jobs
         where status = 'published'
         order by created_at desc
         limit $1 offset $2`,
        [limit + 20, offset]
      );
      return pgRows as Record<string, unknown>[];
    });
    if (pg.ok) rows = pg.value;
  }

  const jobs = rows
    .map(mapJobRow)
    .filter((job) => {
      if (governorate && governorate !== "الكل" && governorate !== "كل مصر" && job.governorateAr !== governorate) {
        return false;
      }
      if (entityType && entityType !== "all" && job.entityType !== entityType) return false;
      if (employmentType && employmentType !== "all" && job.employmentType !== employmentType) return false;
      if (minExp > 0 && job.minExperienceYears > minExp) return false;
      if (specialty && !job.specialtyAr.toLowerCase().includes(specialty)) return false;
      if (q) {
        const hay = `${job.titleAr} ${job.facilityNameAr} ${job.specialtyAr} ${job.governorateAr} ${job.cityAr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice(0, limit);

  const caller = await getServerCaller();
  let savedJobIds: string[] = [];
  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  if (caller.authenticated && callerCode && admin) {
    const { data: savedRows } = await admin
      .from("captenly_saved_jobs")
      .select("job_id")
      .eq("member_code", callerCode);
    if (Array.isArray(savedRows)) {
      savedJobIds = savedRows.map((r) => String(r.job_id || ""));
    }
  }

  return NextResponse.json(
    { ok: true, jobs, savedJobIds },
    { headers: caller.authenticated ? NO_STORE_HEADERS : { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } }
  );
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", messageAr: "يجب تسجيل الدخول لنشر وظيفة." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await enforceRateLimit({
    bucket: "supabase:jobs-post",
    identifier: `${memberCode}:${getClientIp(request)}`,
    limit: 20,
    windowSec: 3600,
  });
  if (!rl.allowed) return rateLimitExceededResponse(rl.retryAfterSec);

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const requestedFacId = typeof body.facilityId === "string" ? body.facilityId.trim() : undefined;
    const facCtx = await resolveAuthorizedFacilityContext(caller, requestedFacId);
    if (!facCtx) {
      return NextResponse.json(
        {
          ok: false,
          error: "forbidden",
          messageAr: "الإعلان عن الوظائف متاح فقط للمنشآت والأندية والأكاديميات والمدارس المفعلة.",
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const titleAr = String(body.titleAr || "").trim().slice(0, 140);
    const specialtyAr = String(body.specialtyAr || "").trim().slice(0, 100);
    if (titleAr.length < 4 || !specialtyAr) {
      return NextResponse.json(
        { ok: false, error: "invalid_fields", messageAr: "يرجى إدخال المسمى الوظيفي والتخصص بشكل واضح." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const employmentTypeRaw = String(body.employmentType || "part_time") as JobEmploymentType;
    const employmentType = VALID_EMPLOYMENT_TYPES.has(employmentTypeRaw) ? employmentTypeRaw : "part_time";

    const paySystemRaw = String(body.paySystem || "monthly") as JobPaySystem;
    const paySystem = VALID_PAY_SYSTEMS.has(paySystemRaw) ? paySystemRaw : "monthly";

    const statusRaw = String(body.status || "published") as JobStatus;
    const status = VALID_STATUSES.has(statusRaw) ? statusRaw : "published";

    const salaryMin = body.salaryMinEgp !== null && body.salaryMinEgp !== undefined && body.salaryMinEgp !== ""
      ? Math.max(0, Math.min(500000, Math.round(Number(body.salaryMinEgp) || 0)))
      : null;
    const salaryMax = body.salaryMaxEgp !== null && body.salaryMaxEgp !== undefined && body.salaryMaxEgp !== ""
      ? Math.max(salaryMin ?? 0, Math.min(500000, Math.round(Number(body.salaryMaxEgp) || 0)))
      : null;

    const minExp = Math.max(0, Math.min(40, Math.round(Number(body.minExperienceYears) || 0)));
    const governorateAr = String(body.governorateAr || facCtx.governorateAr || "القاهرة").trim().slice(0, 80);
    const cityAr = String(body.cityAr || facCtx.cityAr || "").trim().slice(0, 80);
    const branchAddressAr = String(body.branchAddressAr || facCtx.addressAr || "").trim().slice(0, 200);
    const scheduleAr = String(body.scheduleAr || "").trim().slice(0, 160);
    const descriptionAr = String(body.descriptionAr || "").trim().slice(0, 1500);
    const requiredCertsAr = cleanStringList(body.requiredCertsAr, 12, 100);
    const responsibilitiesAr = cleanStringList(body.responsibilitiesAr, 12, 200);
    const benefitsAr = cleanStringList(body.benefitsAr, 12, 140);
    const closingDate =
      typeof body.closingDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.closingDate.trim())
        ? body.closingDate.trim()
        : null;

    const medicalCheckText = [
      titleAr,
      specialtyAr,
      descriptionAr,
      responsibilitiesAr.join(" "),
      requiredCertsAr.join(" "),
    ].join(" ");
    const detectedMedical = findProhibitedMedicalKeyword(medicalCheckText);
    if (detectedMedical) {
      return NextResponse.json(
        {
          ok: false,
          error: "law_3_1985_prohibited_medical_claims",
          messageAr: `يُمنع إدراج مصطلح «${detectedMedical}» الخاص بالعلاج الطبي في إعلانات التدريب الرياضي.`,
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const jobId = `job-${crypto.randomUUID()}`;
    const rowPayload = {
      id: jobId,
      facility_id: facCtx.facilityId,
      facility_name_ar: facCtx.nameAr,
      entity_type: facCtx.entityType,
      is_verified_entity: facCtx.isVerifiedEntity,
      posted_by_member_code: memberCode,
      title_ar: titleAr,
      specialty_ar: specialtyAr,
      governorate_ar: governorateAr,
      city_ar: cityAr,
      branch_address_ar: branchAddressAr,
      employment_type: employmentType,
      schedule_ar: scheduleAr,
      pay_system: paySystem,
      salary_min_egp: salaryMin,
      salary_max_egp: salaryMax,
      min_experience_years: minExp,
      required_certs_ar: requiredCertsAr,
      responsibilities_ar: responsibilitiesAr,
      benefits_ar: benefitsAr,
      description_ar: descriptionAr,
      closing_date: closingDate,
      status,
      applications_count: 0,
      updated_at: new Date().toISOString(),
    };

    const admin = getSupabaseAdminClient();
    let savedJob: JobListing | null = null;
    if (admin) {
      const { data, error } = await admin
        .from("captenly_jobs")
        .insert(rowPayload)
        .select(JOB_PUBLIC_SELECT)
        .limit(1);
      if (!error && Array.isArray(data) && data[0]) {
        savedJob = mapJobRow(data[0] as unknown as Record<string, unknown>);
      } else if (isMissingRelationError(error)) {
        return NextResponse.json(
          { ok: false, error: "schema_not_migrated", messageAr: "جدول الوظائف غير مهيأ بعد على قاعدة البيانات." },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
    }

    if (!savedJob) {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `insert into public.captenly_jobs (
            id, facility_id, facility_name_ar, entity_type, is_verified_entity, posted_by_member_code,
            title_ar, specialty_ar, governorate_ar, city_ar, branch_address_ar, employment_type, schedule_ar,
            pay_system, salary_min_egp, salary_max_egp, min_experience_years, required_certs_ar,
            responsibilities_ar, benefits_ar, description_ar, closing_date, status, updated_at
          ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,now())
          returning ${JOB_PUBLIC_SELECT}`,
          [
            rowPayload.id,
            rowPayload.facility_id,
            rowPayload.facility_name_ar,
            rowPayload.entity_type,
            rowPayload.is_verified_entity,
            rowPayload.posted_by_member_code,
            rowPayload.title_ar,
            rowPayload.specialty_ar,
            rowPayload.governorate_ar,
            rowPayload.city_ar,
            rowPayload.branch_address_ar,
            rowPayload.employment_type,
            rowPayload.schedule_ar,
            rowPayload.pay_system,
            rowPayload.salary_min_egp,
            rowPayload.salary_max_egp,
            rowPayload.min_experience_years,
            rowPayload.required_certs_ar,
            rowPayload.responsibilities_ar,
            rowPayload.benefits_ar,
            rowPayload.description_ar,
            rowPayload.closing_date,
            rowPayload.status,
          ]
        );
        return rows[0] ? mapJobRow(rows[0] as Record<string, unknown>) : null;
      });
      if (pg.ok) savedJob = pg.value;
    }

    if (!savedJob) {
      return NextResponse.json(
        { ok: false, error: "insert_failed", messageAr: "تعذر نشر الوظيفة حالياً." },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        job: savedJob,
        messageAr:
          status === "draft"
            ? "تم حفظ إعلان الوظيفة كمسودة ✓"
            : "تم نشر الوظيفة في سوق كابتنلي بنجاح ✓",
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }
}

export async function PATCH(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const jobId = String(body.id || "").trim();
    if (!jobId) {
      return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const admin = getSupabaseAdminClient();
    let existingFacId = "";
    if (admin) {
      const { data } = await admin.from("captenly_jobs").select("facility_id").eq("id", jobId).limit(1);
      existingFacId = data?.[0]?.facility_id ? String(data[0].facility_id) : "";
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(`select facility_id from public.captenly_jobs where id = $1 limit 1`, [jobId]);
        return rows[0]?.facility_id ? String(rows[0].facility_id) : "";
      });
      if (pg.ok) existingFacId = pg.value;
    }

    if (!existingFacId) {
      return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const authorized =
      caller.isAdmin || (await hasFacilityStaffAccess(existingFacId, caller, ["general_staff"]));
    if (!authorized) {
      return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.status === "string" && VALID_STATUSES.has(body.status as JobStatus)) {
      patch.status = body.status;
    }
    if (typeof body.titleAr === "string" && body.titleAr.trim().length >= 4) {
      patch.title_ar = body.titleAr.trim().slice(0, 140);
    }

    let updated: JobListing | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_jobs")
        .update(patch)
        .eq("id", jobId)
        .select(JOB_PUBLIC_SELECT)
        .limit(1);
      if (Array.isArray(data) && data[0]) {
        updated = mapJobRow(data[0] as unknown as Record<string, unknown>);
      }
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `update public.captenly_jobs set
             status = coalesce($2, status),
             title_ar = coalesce($3, title_ar),
             updated_at = now()
           where id = $1
           returning ${JOB_PUBLIC_SELECT}`,
          [jobId, (patch.status as string) || null, (patch.title_ar as string) || null]
        );
        return rows[0] ? mapJobRow(rows[0] as Record<string, unknown>) : null;
      });
      if (pg.ok) updated = pg.value;
    }

    return NextResponse.json({ ok: Boolean(updated), job: updated }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }
}

export async function DELETE(request: NextRequest) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  const id = (request.nextUrl.searchParams.get("id") || "").trim();
  if (!id) {
    return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const admin = getSupabaseAdminClient();
  let facId = "";
  if (admin) {
    const { data } = await admin.from("captenly_jobs").select("facility_id").eq("id", id).limit(1);
    facId = data?.[0]?.facility_id ? String(data[0].facility_id) : "";
  } else {
    const pg = await withPgClient(async (client) => {
      const { rows } = await client.query(`select facility_id from public.captenly_jobs where id = $1 limit 1`, [id]);
      return rows[0]?.facility_id ? String(rows[0].facility_id) : "";
    });
    if (pg.ok) facId = pg.value;
  }
  if (!facId) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: NO_STORE_HEADERS });

  const authorized = caller.isAdmin || (await hasFacilityStaffAccess(facId, caller, ["general_staff"]));
  if (!authorized) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403, headers: NO_STORE_HEADERS });

  if (admin) {
    await admin.from("captenly_jobs").delete().eq("id", id);
  } else {
    await withPgClient(async (client) => {
      await client.query(`delete from public.captenly_jobs where id = $1`, [id]);
      return true;
    });
  }
  return NextResponse.json({ ok: true, messageAr: "تم حذف الوظيفة." }, { headers: NO_STORE_HEADERS });
}
