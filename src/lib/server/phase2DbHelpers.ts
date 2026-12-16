import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import type {
  CoachCvExtractedData,
  CoachCvRecord,
  JobEmploymentType,
  JobEntityType,
  JobListing,
  JobPaySystem,
  JobStatus,
} from "@/types/jobsAndCv";

export const COACH_CV_META_SELECT =
  "member_code, coach_id, file_name, file_mime, file_size_bytes, extracted_data, review_confirmed, created_at, updated_at";

export const JOB_PUBLIC_SELECT =
  "id, facility_id, facility_name_ar, entity_type, is_verified_entity, title_ar, specialty_ar, governorate_ar, city_ar, branch_address_ar, employment_type, schedule_ar, pay_system, salary_min_egp, salary_max_egp, min_experience_years, required_certs_ar, responsibilities_ar, benefits_ar, description_ar, closing_date, status, applications_count, created_at, updated_at";

export function normalizeExtractedData(raw: unknown): CoachCvExtractedData {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const arrStr = (v: unknown, maxItems = 20, maxLen = 100) =>
    Array.isArray(v)
      ? v
          .map((x) => String(x || "").trim().slice(0, maxLen))
          .filter(Boolean)
          .slice(0, maxItems)
      : [];

  const experiences = Array.isArray(obj.experiences)
    ? obj.experiences
        .filter((x) => x && typeof x === "object")
        .slice(0, 12)
        .map((x, idx) => {
          const item = x as Record<string, unknown>;
          return {
            id: String(item.id || `exp-${idx + 1}`).slice(0, 60),
            roleTitleAr: String(item.roleTitleAr || "").trim().slice(0, 100),
            entityNameAr: String(item.entityNameAr || "").trim().slice(0, 120),
            periodAr: String(item.periodAr || "").trim().slice(0, 60),
            isCurrent: Boolean(item.isCurrent),
          };
        })
        .filter((e) => e.roleTitleAr || e.entityNameAr)
    : [];

  const certifications = Array.isArray(obj.certifications)
    ? obj.certifications
        .filter((x) => x && typeof x === "object")
        .slice(0, 15)
        .map((x, idx) => {
          const item = x as Record<string, unknown>;
          const year = typeof item.year === "string" ? item.year.trim().slice(0, 20) : "";
          return {
            id: String(item.id || `cert-${idx + 1}`).slice(0, 60),
            titleAr: String(item.titleAr || "").trim().slice(0, 140),
            issuerAr: typeof item.issuerAr === "string" ? item.issuerAr.trim().slice(0, 100) : undefined,
            year: year || undefined,
            missingDetails: !year,
          };
        })
        .filter((c) => c.titleAr)
    : [];

  const fullNameAr = String(obj.fullNameAr || "").trim().slice(0, 120);
  const titleAr = String(obj.titleAr || "").trim().slice(0, 120);
  const yearsExperience = Math.min(60, Math.max(0, Math.round(Number(obj.yearsExperience) || 0)));
  const geographicScopeAr = String(obj.geographicScopeAr || "").trim().slice(0, 140);
  const languagesAr = arrStr(obj.languagesAr, 8, 40);
  const bioAr = String(obj.bioAr || "").trim().slice(0, 1200);
  const skillsAr = arrStr(obj.skillsAr, 20, 80);

  const missingFieldsAr: string[] = [];
  if (!fullNameAr) missingFieldsAr.push("الاسم الكامل");
  if (!titleAr) missingFieldsAr.push("المسمى التدريبي");
  if (!yearsExperience) missingFieldsAr.push("سنوات الخبرة");
  if (!geographicScopeAr) missingFieldsAr.push("النطاق الجغرافي");
  if (certifications.some((c) => !c.year)) {
    missingFieldsAr.push("سنة الإصدار لبعض الشهادات");
  }

  return {
    fullNameAr,
    titleAr,
    yearsExperience,
    geographicScopeAr,
    languagesAr: languagesAr.length > 0 ? languagesAr : ["العربية"],
    bioAr,
    experiences,
    certifications,
    skillsAr,
    missingFieldsAr,
  };
}

export function mapCvRow(row: Record<string, unknown>): CoachCvRecord {
  return {
    memberCode: String(row.member_code || ""),
    coachId: typeof row.coach_id === "string" && row.coach_id ? row.coach_id : undefined,
    fileName: String(row.file_name || ""),
    fileMime: String(row.file_mime || "application/pdf"),
    fileSizeBytes: Number(row.file_size_bytes || 0),
    extractedData: normalizeExtractedData(row.extracted_data),
    reviewConfirmed: Boolean(row.review_confirmed),
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export function mapJobRow(row: Record<string, unknown>): JobListing {
  const arr = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => String(x || "").trim()).filter(Boolean) : [];
  return {
    id: String(row.id || ""),
    facilityId: String(row.facility_id || ""),
    facilityNameAr: String(row.facility_name_ar || ""),
    entityType: (row.entity_type as JobEntityType) || "academy",
    isVerifiedEntity: Boolean(row.is_verified_entity),
    titleAr: String(row.title_ar || ""),
    specialtyAr: String(row.specialty_ar || ""),
    governorateAr: String(row.governorate_ar || ""),
    cityAr: String(row.city_ar || ""),
    branchAddressAr: String(row.branch_address_ar || ""),
    employmentType: (row.employment_type as JobEmploymentType) || "part_time",
    scheduleAr: String(row.schedule_ar || ""),
    paySystem: (row.pay_system as JobPaySystem) || "monthly",
    salaryMinEgp: row.salary_min_egp !== null && row.salary_min_egp !== undefined ? Number(row.salary_min_egp) : null,
    salaryMaxEgp: row.salary_max_egp !== null && row.salary_max_egp !== undefined ? Number(row.salary_max_egp) : null,
    minExperienceYears: Number(row.min_experience_years || 0),
    requiredCertsAr: arr(row.required_certs_ar),
    responsibilitiesAr: arr(row.responsibilities_ar),
    benefitsAr: arr(row.benefits_ar),
    descriptionAr: String(row.description_ar || ""),
    closingDate: row.closing_date ? String(row.closing_date).slice(0, 10) : null,
    status: (row.status as JobStatus) || "published",
    applicationsCount: Number(row.applications_count || 0),
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export async function insertMemberNotification(input: {
  memberCode?: string | null;
  titleAr: string;
  messageAr: string;
  actionLabelAr: string;
  actionHref: string;
}): Promise<void> {
  const code = (input.memberCode || "").trim().toUpperCase();
  if (!code) return;
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      await admin.from("captenly_notifications").insert({
        member_code: code,
        title_ar: input.titleAr,
        message_ar: input.messageAr,
        notif_type: "system",
        action_label_ar: input.actionLabelAr,
        action_href: input.actionHref,
        is_read: false,
      });
      return;
    } catch {
      // fall through
    }
  }
  await withPgClient(async (client) => {
    await client.query(
      `insert into public.captenly_notifications
        (member_code, title_ar, message_ar, notif_type, action_label_ar, action_href, is_read)
       values ($1,$2,$3,'system',$4,$5,false)`,
      [code, input.titleAr, input.messageAr, input.actionLabelAr, input.actionHref]
    );
    return true;
  });
}

export async function getFacilityOwnerMemberCode(facilityId: string): Promise<string | null> {
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data } = await admin
        .from("captenly_facilities")
        .select("payload")
        .eq("id", facilityId)
        .limit(1);
      const owner = (data?.[0] as { payload?: { ownerMemberCode?: string } } | undefined)?.payload?.ownerMemberCode;
      if (owner) return owner.trim().toUpperCase();
    } catch {
      // fall through
    }
  }
  const pg = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select payload->>'ownerMemberCode' as owner_code from public.captenly_facilities where id = $1 limit 1`,
      [facilityId]
    );
    return rows[0]?.owner_code ? String(rows[0].owner_code).trim().toUpperCase() : null;
  });
  return pg.ok ? pg.value : null;
}
