import type {
  JobApplicationStatus,
  JobEmploymentType,
  JobEntityType,
  JobInvitationStatus,
  JobListing,
  JobPaySystem,
} from "@/types/jobsAndCv";

export const JOB_ENTITY_LABELS: Record<JobEntityType, string> = {
  academy: "أكاديمية سباحة",
  club: "نادي رياضي",
  school: "مدرسة تعليمية",
  pool: "مسبح خاص",
};

export const JOB_EMPLOYMENT_LABELS: Record<JobEmploymentType, string> = {
  full_time: "دوام كامل",
  part_time: "دوام جزئي",
  hourly: "بالساعة",
  seasonal: "تعاقد موسمي",
};

export const JOB_PAY_LABELS: Record<JobPaySystem, string> = {
  monthly: "راتب شهري",
  per_session: "بالحصة",
  hourly: "بالساعة",
  negotiable: "يُحدّد عند المقابلة",
};

export const APPLICATION_STATUS_META: Record<
  JobApplicationStatus,
  { labelAr: string; cls: string }
> = {
  submitted: {
    labelAr: "تم الإرسال",
    cls: "bg-surface-container text-on-surface border border-outline-variant",
  },
  under_review: {
    labelAr: "قيد المراجعة",
    cls: "bg-amber-50 text-status-warning border border-amber-200",
  },
  interview: {
    labelAr: "مقابلة",
    cls: "bg-lime-tint text-primary border border-primary/25",
  },
  accepted: {
    labelAr: "مقبول ✓",
    cls: "bg-emerald-50 text-status-success border border-emerald-200",
  },
  rejected: {
    labelAr: "غير مناسب",
    cls: "bg-error-container text-on-error-container border border-error/25",
  },
  withdrawn: {
    labelAr: "تم السحب",
    cls: "bg-surface-container text-on-surface-variant border border-outline-variant",
  },
};

export const INVITATION_STATUS_META: Record<
  JobInvitationStatus,
  { labelAr: string; cls: string }
> = {
  pending: {
    labelAr: "بانتظار ردك",
    cls: "bg-amber-50 text-status-warning border border-amber-200",
  },
  accepted: {
    labelAr: "تم القبول ✓",
    cls: "bg-emerald-50 text-status-success border border-emerald-200",
  },
  declined: {
    labelAr: "تم الاعتذار",
    cls: "bg-surface-container text-on-surface-variant border border-outline-variant",
  },
};

export function formatJobSalaryAr(job: Pick<JobListing, "paySystem" | "salaryMinEgp" | "salaryMaxEgp">): string {
  const suffix =
    job.paySystem === "monthly"
      ? "ج.م / شهرياً"
      : job.paySystem === "per_session"
      ? "ج.م / حصة"
      : job.paySystem === "hourly"
      ? "ج.م / ساعة"
      : "";
  if (job.paySystem === "negotiable" || (!job.salaryMinEgp && !job.salaryMaxEgp)) {
    return "حسب الخبرة والمقابلة";
  }
  if (job.salaryMinEgp && job.salaryMaxEgp && job.salaryMaxEgp > job.salaryMinEgp) {
    return `${job.salaryMinEgp.toLocaleString("en-US")} – ${job.salaryMaxEgp.toLocaleString("en-US")} ${suffix}`;
  }
  const val = job.salaryMinEgp || job.salaryMaxEgp || 0;
  return `${val.toLocaleString("en-US")} ${suffix}`;
}

export const JOB_SPECIALTIES_OPTIONS = [
  "تأسيس وتعليم الأطفال",
  "سباحة تنافسية وفرق",
  "إنقاذ مائي وأمان المسابح",
  "تدريب السيدات والبنات",
  "سباحة الكبار والمبتدئين",
  "برامج سباحة المدارس",
  "تدريب ذوي الهمم",
];

export const EGYPT_GOVERNORATES_LIST = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الغربية",
  "الدقهلية",
  "الشرقية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
  "الوادي الجديد",
];
