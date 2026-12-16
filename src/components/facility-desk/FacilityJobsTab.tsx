"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ScreenEmptyState } from "@/components/editorial/ScreenStatePrimitives";
import {
  APPLICATION_STATUS_META,
  EGYPT_GOVERNORATES_LIST,
  formatJobSalaryAr,
  JOB_EMPLOYMENT_LABELS,
  JOB_PAY_LABELS,
  JOB_SPECIALTIES_OPTIONS,
} from "@/lib/jobsLabels";
import type { Facility } from "@/types/captenly";
import type {
  JobApplicationRecord,
  JobApplicationStatus,
  JobEmploymentType,
  JobListing,
  JobPaySystem,
  JobStatus,
} from "@/types/jobsAndCv";

type FacilityJobsSubTab = "applications" | "post_job";

export function FacilityJobsTab({
  facility,
  onFeedback,
}: {
  facility: Facility;
  onFeedback: (msg: { ok: boolean; msg: string }) => void;
}) {
  const [subTab, setSubTab] = useState<FacilityJobsSubTab>("applications");
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  // F20 filters
  const [filterJobId, setFilterJobId] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [searchApplicant, setSearchApplicant] = useState("");
  const [interviewOpenId, setInterviewOpenId] = useState<string | null>(null);
  const [interviewAt, setInterviewAt] = useState("");
  const [interviewNote, setInterviewNote] = useState("");

  // F19 job composer
  const [titleAr, setTitleAr] = useState("");
  const [specialtyAr, setSpecialtyAr] = useState(JOB_SPECIALTIES_OPTIONS[0]);
  const [governorateAr, setGovernorateAr] = useState(facility.governorate || "القاهرة");
  const [cityAr, setCityAr] = useState(facility.city || "");
  const [branchAddressAr, setBranchAddressAr] = useState(facility.addressAr || "");
  const [employmentType, setEmploymentType] = useState<JobEmploymentType>("part_time");
  const [scheduleAr, setScheduleAr] = useState("");
  const [paySystem, setPaySystem] = useState<JobPaySystem>("monthly");
  const [salaryMinEgp, setSalaryMinEgp] = useState("");
  const [salaryMaxEgp, setSalaryMaxEgp] = useState("");
  const [minExperienceYears, setMinExperienceYears] = useState("1");
  const [requiredCertsText, setRequiredCertsText] = useState("");
  const [responsibilitiesText, setResponsibilitiesText] = useState("");
  const [benefitsText, setBenefitsText] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [closingDate, setClosingDate] = useState("");
  const [postingJob, setPostingJob] = useState(false);

  const loadJobsAndApps = useCallback(async () => {
    try {
      const [jRes, aRes] = await Promise.all([
        fetch(`/api/supabase/jobs?scope=mine&facilityId=${encodeURIComponent(facility.id)}`, {
          cache: "no-store",
        }),
        fetch(`/api/supabase/jobs/applications?scope=facility&facilityId=${encodeURIComponent(facility.id)}`, {
          cache: "no-store",
        }),
      ]);
      const jData = await jRes.json().catch(() => null);
      const aData = await aRes.json().catch(() => null);
      if (jData?.ok && Array.isArray(jData.jobs)) {
        setJobs(jData.jobs as JobListing[]);
      }
      if (aData?.ok && Array.isArray(aData.applications)) {
        setApplications(aData.applications as JobApplicationRecord[]);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, [facility.id]);

  useEffect(() => {
    void loadJobsAndApps();
  }, [loadJobsAndApps]);

  const handlePublishJob = async (status: "published" | "draft") => {
    if (postingJob) return;
    if (!titleAr.trim() || titleAr.trim().length < 4) {
      onFeedback({ ok: false, msg: "يرجى إدخال المسمى الوظيفي المطلوب (4 أحرف على الأقل)." });
      return;
    }
    setPostingJob(true);
    try {
      const res = await fetch("/api/supabase/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId: facility.id,
          titleAr: titleAr.trim(),
          specialtyAr,
          governorateAr,
          cityAr: cityAr.trim(),
          branchAddressAr: branchAddressAr.trim(),
          employmentType,
          scheduleAr: scheduleAr.trim(),
          paySystem,
          salaryMinEgp: salaryMinEgp ? Number(salaryMinEgp) : null,
          salaryMaxEgp: salaryMaxEgp ? Number(salaryMaxEgp) : null,
          minExperienceYears: Number(minExperienceYears) || 0,
          requiredCertsAr: requiredCertsText,
          responsibilitiesAr: responsibilitiesText,
          benefitsAr: benefitsText,
          descriptionAr: descriptionAr.trim(),
          closingDate: closingDate || null,
          status,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onFeedback({ ok: false, msg: data?.messageAr || "تعذر حفظ إعلان الوظيفة." });
        return;
      }
      onFeedback({ ok: true, msg: data.messageAr || "تم حفظ الوظيفة بنجاح ✓" });
      setTitleAr("");
      setScheduleAr("");
      setSalaryMinEgp("");
      setSalaryMaxEgp("");
      setRequiredCertsText("");
      setResponsibilitiesText("");
      setBenefitsText("");
      setDescriptionAr("");
      await loadJobsAndApps();
      setSubTab("applications");
    } finally {
      setPostingJob(false);
    }
  };

  const handleJobStatusChange = async (jobId: string, nextStatus: JobStatus) => {
    setBusyId(jobId);
    try {
      const res = await fetch("/api/supabase/jobs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: jobId, status: nextStatus }),
      });
      if (res.ok) {
        await loadJobsAndApps();
        onFeedback({ ok: true, msg: "تم تحديث حالة الوظيفة ✓" });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    setBusyId(jobId);
    try {
      const res = await fetch(`/api/supabase/jobs?id=${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadJobsAndApps();
        onFeedback({ ok: true, msg: "تم حذف الوظيفة." });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleApplicationStatusUpdate = async (
    applicationId: string,
    status: JobApplicationStatus,
    extra?: { interviewAtIso?: string; interviewNoteAr?: string }
  ) => {
    setBusyId(applicationId);
    try {
      const res = await fetch("/api/supabase/jobs/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId,
          status,
          ...extra,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onFeedback({ ok: false, msg: data?.messageAr || "تعذر تحديث حالة المتقدم." });
        return;
      }
      setInterviewOpenId(null);
      setInterviewAt("");
      setInterviewNote("");
      onFeedback({ ok: true, msg: data.messageAr || "تم تحديث حالة المتقدم ✓" });
      await loadJobsAndApps();
    } finally {
      setBusyId(null);
    }
  };

  const filteredApplications = applications.filter((a) => {
    if (filterJobId !== "all" && a.jobId !== filterJobId) return false;
    if (filterStatus !== "all" && a.status !== filterStatus) return false;
    if (searchApplicant.trim()) {
      const hay = `${a.coachNameAr} ${a.coachTitleAr} ${a.coachCertsAr.join(" ")}`.toLowerCase();
      if (!hay.includes(searchApplicant.trim().toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col gap-5">
      {/* Top Action Bar */}
      <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-section-title text-lg text-on-surface flex items-center gap-2">
            <Icon name="work_outline" className="text-primary text-[22px]" />
            <span>التوظيف وإدارة الوظائف ({jobs.length})</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            أعلن عن شواغر التدريب والإنقاذ، استقبل طلبات الكباتن، وحدد مواعيد المقابلات بأمان.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/jobs/coaches"
            className="px-4 py-2 rounded-full bg-lime-tint text-primary border border-primary/20 text-xs font-extrabold hover:bg-lime-tint/80"
          >
            تصفح الكباتن للتوظيف ↗
          </Link>
          <div className="flex bg-canvas-alabaster p-1 rounded-full border border-outline-variant">
            <button
              type="button"
              onClick={() => setSubTab("applications")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                subTab === "applications"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-variant hover:text-primary"
              }`}
            >
              الطلبات الواردة ({applications.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("post_job")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                subTab === "post_job"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-variant hover:text-primary"
              }`}
            >
              + إعلان وظيفة
            </button>
          </div>
        </div>
      </section>

      {loading ? (
        <section className="bg-surface-card rounded-3xl p-6 border border-outline-variant text-xs text-on-surface-variant">
          جاري تحميل بيانات التوظيف والطلبات...
        </section>
      ) : subTab === "applications" ? (
        <div className="flex flex-col gap-5">
          {/* Posted Jobs Quick Manager */}
          {jobs.length > 0 && (
            <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 space-y-3">
              <h3 className="font-bold text-sm text-on-surface">الوظائف المنشورة والمسودات ({jobs.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col justify-between gap-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/jobs/${job.id}`}
                          className="font-extrabold text-sm text-on-surface hover:text-primary"
                        >
                          {job.titleAr}
                        </Link>
                        <div className="text-on-surface-variant mt-0.5">
                          {JOB_EMPLOYMENT_LABELS[job.employmentType]} • {formatJobSalaryAr(job)}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          job.status === "published"
                            ? "bg-emerald-50 text-status-success border border-emerald-200"
                            : job.status === "draft"
                            ? "bg-amber-50 text-status-warning border border-amber-200"
                            : "bg-surface-container text-on-surface-variant"
                        }`}
                      >
                        {job.status === "published" ? "منشورة ✓" : job.status === "draft" ? "مسودة" : "مغلقة"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                      <span className="font-bold text-primary">
                        {job.applicationsCount} متقدم
                      </span>
                      <div className="flex gap-2">
                        {job.status !== "published" ? (
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => handleJobStatusChange(job.id, "published")}
                            className="px-3 py-1 rounded-full bg-primary text-on-primary font-bold cursor-pointer"
                          >
                            نشر الآن
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => handleJobStatusChange(job.id, "closed")}
                            className="px-3 py-1 rounded-full bg-surface-card border border-outline-variant font-bold cursor-pointer"
                          >
                            إغلاق التقديم
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => handleDeleteJob(job.id)}
                          className="px-2.5 py-1 rounded-full text-status-danger font-bold cursor-pointer"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* F20: Incoming Applications Filter & Cards */}
          <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <h3 className="font-black text-base text-on-surface">
                متابعة طلبات التوظيف الواردة ({filteredApplications.length})
              </h3>
              <div className="flex flex-wrap gap-2 text-xs">
                <select
                  value={filterJobId}
                  onChange={(e) => setFilterJobId(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3 py-2 border border-outline-variant font-bold"
                >
                  <option value="all">كل الوظائف</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.titleAr}
                    </option>
                  ))}
                </select>
                <input
                  value={searchApplicant}
                  onChange={(e) => setSearchApplicant(e.target.value)}
                  placeholder="بحث باسم الكابتن أو الشهادة..."
                  className="rounded-xl bg-canvas-alabaster px-3 py-2 border border-outline-variant outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: "all", label: "الكل" },
                  { id: "submitted", label: "جديد" },
                  { id: "under_review", label: "قيد المراجعة" },
                  { id: "interview", label: "مقابلة" },
                  { id: "accepted", label: "مقبول ✓" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setFilterStatus(st.id)}
                  className={`px-3 py-1.5 rounded-full font-bold cursor-pointer ${
                    filterStatus === st.id
                      ? "bg-primary text-on-primary"
                      : "bg-canvas-alabaster border border-outline-variant text-on-surface-variant"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="rounded-2xl bg-lime-tint/60 border border-primary/20 p-3 text-xs text-on-surface flex items-center gap-2">
              <Icon name="lock" className="text-primary text-[16px] shrink-0" />
              <span>بيانات التواصل الخاصة بالمتقدم تبقى محجوبة وتظهر تلقائياً فقط بعد تغيير حالته إلى «مقبول ✓».</span>
            </div>

            {filteredApplications.length === 0 ? (
              <ScreenEmptyState
                icon="inbox"
                titleAr="لا توجد طلبات توظيف واردة بعد"
                descriptionAr="انشر إعلان وظيفة أولاً أو وجّه دعوة مباشرة لأحد الكباتن في صفحة تصفح الكباتن."
                actionLabelAr="+ إعلان وظيفة جديدة"
                onAction={() => setSubTab("post_job")}
              />
            ) : (
              <div className="space-y-3">
                {filteredApplications.map((app) => {
                  const badge = APPLICATION_STATUS_META[app.status];
                  return (
                    <div
                      key={app.id}
                      className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-sm text-on-surface">{app.coachNameAr}</div>
                          <div className="text-primary font-bold">
                            {app.coachTitleAr} • {app.coachCityAr || "مصر"} •{" "}
                            {app.coachExperienceYears > 0 ? `${app.coachExperienceYears} سنوات خبرة` : "خبرة تدريبية"}
                          </div>
                          {app.jobTitleAr && (
                            <div className="text-on-surface-variant mt-0.5">
                              الوظيفة: <strong className="text-on-surface">{app.jobTitleAr}</strong>
                            </div>
                          )}
                        </div>
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${badge.cls}`}>
                          {badge.labelAr}
                        </span>
                      </div>

                      {app.coachCertsAr.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {app.coachCertsAr.map((c) => (
                            <span
                              key={c}
                              className="px-2.5 py-0.5 rounded-full bg-surface-card border border-outline-variant text-[10px] font-bold"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}

                      {app.coverNoteAr && (
                        <p className="bg-surface-card rounded-xl p-3 border border-outline-variant text-on-surface-variant leading-relaxed">
                          {app.coverNoteAr}
                        </p>
                      )}

                      {/* Contact details visible ONLY when status === 'accepted' (contactUnlocked) */}
                      {app.contactUnlocked && (app.contactPhone || app.contactEmail) && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-status-success font-bold space-y-1">
                          <div>✓ تم قبول المتقدم — بيانات التواصل المتاحة:</div>
                          {app.contactPhone && <div dir="ltr">الهاتف / واتساب: {app.contactPhone}</div>}
                          {app.contactEmail && <div dir="ltr">البريد الإلكتروني: {app.contactEmail}</div>}
                        </div>
                      )}

                      {interviewOpenId === app.id && (
                        <div className="rounded-xl bg-surface-card border border-primary/30 p-3 space-y-2">
                          <div className="font-bold text-primary">تحديد موعد مقابلة</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="datetime-local"
                              value={interviewAt}
                              onChange={(e) => setInterviewAt(e.target.value)}
                              className="rounded-lg bg-canvas-alabaster px-3 py-2 border border-outline-variant"
                            />
                            <input
                              value={interviewNote}
                              onChange={(e) => setInterviewNote(e.target.value)}
                              placeholder="مكان المقابلة أو ملاحظات (اختياري)"
                              className="rounded-lg bg-canvas-alabaster px-3 py-2 border border-outline-variant"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setInterviewOpenId(null)}
                              className="px-3 py-1.5 rounded-lg bg-canvas-alabaster font-bold"
                            >
                              إلغاء
                            </button>
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() =>
                                handleApplicationStatusUpdate(app.id, "interview", {
                                  interviewAtIso: interviewAt ? new Date(interviewAt).toISOString() : undefined,
                                  interviewNoteAr: interviewNote.trim() || undefined,
                                })
                              }
                              className="px-4 py-1.5 rounded-lg bg-primary text-on-primary font-bold cursor-pointer"
                            >
                              إرسال موعد المقابلة ✓
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                        <div className="flex flex-wrap gap-2">
                          {app.hasCvFile && (
                            <a
                              href={`/api/supabase/coach-cv/download?applicationId=${encodeURIComponent(app.id)}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-card border border-outline-variant text-primary font-bold hover:border-primary/40"
                            >
                              <Icon name="download" className="text-[15px]" />
                              <span>تحميل السيرة الذاتية</span>
                            </a>
                          )}
                        </div>

                        {app.status !== "withdrawn" && (
                          <div className="flex flex-wrap gap-1.5">
                            {app.status === "submitted" && (
                              <button
                                type="button"
                                disabled={busyId === app.id}
                                onClick={() => handleApplicationStatusUpdate(app.id, "under_review")}
                                className="px-3 py-1.5 rounded-full bg-amber-50 text-status-warning border border-amber-200 font-bold cursor-pointer"
                              >
                                وضع قيد المراجعة
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => setInterviewOpenId(app.id)}
                              className="px-3 py-1.5 rounded-full bg-lime-tint text-primary font-bold cursor-pointer"
                            >
                              تحديد مقابلة
                            </button>
                            {app.status !== "accepted" && (
                              <button
                                type="button"
                                disabled={busyId === app.id}
                                onClick={() => handleApplicationStatusUpdate(app.id, "accepted")}
                                className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-extrabold cursor-pointer"
                              >
                                قبول المتقدم ✓
                              </button>
                            )}
                            {app.status !== "rejected" && app.status !== "accepted" && (
                              <button
                                type="button"
                                disabled={busyId === app.id}
                                onClick={() => handleApplicationStatusUpdate(app.id, "rejected")}
                                className="px-3 py-1.5 rounded-full bg-error-container text-on-error-container font-bold cursor-pointer"
                              >
                                اعتذار
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* F19: Create Job Form + Live Preview */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 rounded-3xl bg-surface-card border border-outline-variant p-5 md:p-6 space-y-4">
            <h3 className="font-black text-base text-on-surface">إعلان وظيفة جديدة ({facility.nameAr})</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">المسمى الوظيفي *</label>
                <input
                  value={titleAr}
                  onChange={(e) => setTitleAr(e.target.value)}
                  placeholder="مثال: مدرب سباحة تأسيس وأطفال"
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none focus:border-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">التخصص *</label>
                <select
                  value={specialtyAr}
                  onChange={(e) => setSpecialtyAr(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant"
                >
                  {JOB_SPECIALTIES_OPTIONS.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">نوع الدوام</label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value as JobEmploymentType)}
                  className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant"
                >
                  <option value="part_time">دوام جزئي</option>
                  <option value="full_time">دوام كامل</option>
                  <option value="hourly">بالساعة</option>
                  <option value="seasonal">تعاقد موسمي</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">المحافظة</label>
                <select
                  value={governorateAr}
                  onChange={(e) => setGovernorateAr(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant"
                >
                  {EGYPT_GOVERNORATES_LIST.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">المدينة / الفرع</label>
                <input
                  value={cityAr}
                  onChange={(e) => setCityAr(e.target.value)}
                  placeholder="المدينة أو الحي"
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">نظام الدفع</label>
                <select
                  value={paySystem}
                  onChange={(e) => setPaySystem(e.target.value as JobPaySystem)}
                  className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant"
                >
                  <option value="monthly">راتب شهري</option>
                  <option value="per_session">بالحصة</option>
                  <option value="hourly">بالساعة</option>
                  <option value="negotiable">يُحدّد عند المقابلة</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">سنوات الخبرة المطلوبة</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={minExperienceYears}
                  onChange={(e) => setMinExperienceYears(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              {paySystem !== "negotiable" && (
                <>
                  <div className="flex flex-col gap-1">
                    <label className="font-bold text-on-surface-variant">الحد الأدنى للمقابل (ج.م)</label>
                    <input
                      type="number"
                      min={0}
                      value={salaryMinEgp}
                      onChange={(e) => setSalaryMinEgp(e.target.value)}
                      placeholder="مثال: 6000"
                      className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-bold text-on-surface-variant">الحد الأقصى للمقابل (ج.م)</label>
                    <input
                      type="number"
                      min={0}
                      value={salaryMaxEgp}
                      onChange={(e) => setSalaryMaxEgp(e.target.value)}
                      placeholder="مثال: 9000"
                      className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">المواعيد المتوقعة</label>
                <input
                  value={scheduleAr}
                  onChange={(e) => setScheduleAr(e.target.value)}
                  placeholder="مثال: 4 أيام أسبوعياً (من 4 م إلى 9 م)"
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">تاريخ إغلاق التقديم (اختياري)</label>
                <input
                  type="date"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">عنوان الفرع</label>
                <input
                  value={branchAddressAr}
                  onChange={(e) => setBranchAddressAr(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">الشهادات المطلوبة (افصل بفاصلة)</label>
                <input
                  value={requiredCertsText}
                  onChange={(e) => setRequiredCertsText(e.target.value)}
                  placeholder="مثال: إنقاذ مائي EDLF، اعتماد اتحاد السباحة"
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">المهام والمسؤوليات (سطر لكل بند)</label>
                <textarea
                  rows={3}
                  value={responsibilitiesText}
                  onChange={(e) => setResponsibilitiesText(e.target.value)}
                  placeholder="تقييم المستويات وتوزيع المتدربين..."
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">المزايا الإضافية (افصل بفاصلة)</label>
                <input
                  value={benefitsText}
                  onChange={(e) => setBenefitsText(e.target.value)}
                  placeholder="مثال: حوافز تجديد، مواصلات، مسار ترقي"
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>

              <div className="md:col-span-2 flex flex-col gap-1">
                <label className="font-bold text-on-surface-variant">وصف إضافي</label>
                <textarea
                  rows={2}
                  value={descriptionAr}
                  onChange={(e) => setDescriptionAr(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 border border-outline-variant outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={postingJob}
                onClick={() => handlePublishJob("draft")}
                className="px-4 py-2.5 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold text-on-surface cursor-pointer"
              >
                حفظ كمسودة
              </button>
              <button
                type="button"
                disabled={postingJob}
                onClick={() => handlePublishJob("published")}
                className="px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {postingJob ? "جاري النشر..." : "نشر الوظيفة الآن ←"}
              </button>
            </div>
          </div>

          {/* Live Preview Card (F19) */}
          <aside className="lg:col-span-4">
            <div className="rounded-3xl bg-surface-card border border-outline-variant p-5 shadow-xs space-y-3 sticky top-24 text-xs">
              <div className="text-[11px] font-extrabold text-primary">معاينة حية لإعلان الوظيفة</div>
              <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-bold">
                    {JOB_EMPLOYMENT_LABELS[employmentType]}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-card border border-outline-variant text-[10px] font-bold">
                    {JOB_PAY_LABELS[paySystem]}
                  </span>
                </div>
                <div className="font-extrabold text-sm text-on-surface">
                  {titleAr.trim() || "سيظهر المسمى الوظيفي هنا"}
                </div>
                <div className="text-on-surface-variant font-bold">
                  {facility.nameAr} • {cityAr ? `${cityAr}، ` : ""}
                  {governorateAr}
                </div>
                <div className="font-extrabold text-primary">
                  {formatJobSalaryAr({
                    paySystem,
                    salaryMinEgp: salaryMinEgp ? Number(salaryMinEgp) : null,
                    salaryMaxEgp: salaryMaxEgp ? Number(salaryMaxEgp) : null,
                  })}
                </div>
                <div className="text-[11px] text-on-surface-variant">
                  الخبرة المطلوبة: {Number(minExperienceYears) > 0 ? `${minExperienceYears}+ سنوات` : "مرن"}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
