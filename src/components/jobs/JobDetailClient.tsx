"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";
import {
  formatJobSalaryAr,
  JOB_EMPLOYMENT_LABELS,
  JOB_ENTITY_LABELS,
  JOB_PAY_LABELS,
} from "@/lib/jobsLabels";
import type { JobCvSource, JobListing } from "@/types/jobsAndCv";

export function JobDetailClient({ jobId }: { jobId: string }) {
  const { isAuthenticated, openAuthGateModal } = useCaptenly();
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<JobListing | null>(null);
  const [similarJobs, setSimilarJobs] = useState<JobListing[]>([]);
  const [hasApplied, setHasApplied] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [hasSavedCv, setHasSavedCv] = useState(false);

  const [cvSource, setCvSource] = useState<JobCvSource>("profile_only");
  const [coverNoteAr, setCoverNoteAr] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/supabase/jobs?id=${encodeURIComponent(jobId)}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);
        if (active && data?.ok && data.job) {
          setJob(data.job as JobListing);
          setSimilarJobs(Array.isArray(data.similarJobs) ? data.similarJobs : []);
          setHasApplied(Boolean(data.hasApplied));
          setIsSaved(Boolean(data.isSaved));
          setHasSavedCv(Boolean(data.hasSavedCv));
          if (data.hasSavedCv) setCvSource("saved_cv");
        }
      } catch {
        // ignore network issues
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [jobId, isAuthenticated]);

  const handleSaveToggle = async () => {
    if (!isAuthenticated) {
      openAuthGateModal("حفظ الوظيفة");
      return;
    }
    const next = !isSaved;
    const res = await fetch(
      next ? "/api/supabase/jobs/saved" : `/api/supabase/jobs/saved?jobId=${encodeURIComponent(jobId)}`,
      {
        method: next ? "POST" : "DELETE",
        headers: next ? { "Content-Type": "application/json" } : undefined,
        body: next ? JSON.stringify({ jobId }) : undefined,
      }
    );
    if (res.ok) setIsSaved(next);
  };

  const handleShare = async () => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: job?.titleAr || "وظيفة في كابتنلي", url }).catch(() => undefined);
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(url).catch(() => undefined);
      setFeedback({ ok: true, msg: "تم نسخ رابط الوظيفة بنجاح ✓" });
    }
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      openAuthGateModal("التقديم على الوظيفة");
      return;
    }
    if (submitting || hasApplied) return;

    if (cvSource === "uploaded_cv" && !uploadFile) {
      setFeedback({ ok: false, msg: "يرجى اختيار ملف السيرة الذاتية المراد رفعه أولاً." });
      return;
    }
    if (uploadFile && uploadFile.size > 5 * 1024 * 1024) {
      setFeedback({ ok: false, msg: "حجم ملف السيرة الذاتية يتجاوز 5 ميجابايت." });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      let res: Response;
      if (cvSource === "uploaded_cv" && uploadFile) {
        const form = new FormData();
        form.append("jobId", jobId);
        form.append("coverNoteAr", coverNoteAr.trim());
        form.append("file", uploadFile);
        res = await fetch("/api/supabase/jobs/applications", {
          method: "POST",
          body: form,
        });
      } else {
        res = await fetch("/api/supabase/jobs/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobId,
            cvSource,
            coverNoteAr: coverNoteAr.trim(),
          }),
        });
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setFeedback({ ok: false, msg: data?.messageAr || "تعذر إرسال طلب التقديم حالياً." });
        return;
      }
      setHasApplied(true);
      setFeedback({
        ok: true,
        msg: "تم إرسال طلبك بنجاح ✓ يمكنك متابعة حالته من تبويب «طلباتي للوظائف».",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas-alabaster pt-8 pb-16 px-margin lg:px-margin-desktop">
        <div className="max-w-[1120px] mx-auto">
          <ScreenLoadingSkeleton cards={3} label="جاري تحميل تفاصيل الوظيفة..." />
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="min-h-screen bg-canvas-alabaster pt-8 pb-16 px-margin lg:px-margin-desktop">
        <div className="max-w-[820px] mx-auto">
          <ScreenEmptyState
            icon="work_off"
            titleAr="هذه الوظيفة غير متاحة حالياً"
            descriptionAr="ربما أُغلق التقديم على الوظيفة أو تم حذفها. يمكنك استعراض باقي الفرص المتاحة."
            actionLabelAr="العودة لسوق الوظائف"
            onAction={() => {
              if (typeof window !== "undefined") window.location.href = "/jobs";
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas-alabaster pt-6 pb-16">
      <div className="max-w-[1160px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-6">
        <div className="flex items-center justify-between gap-2 text-xs font-bold">
          <Link href="/jobs" className="inline-flex items-center gap-1 text-primary hover:underline">
            <Icon name="arrow_forward" className="text-[16px]" />
            <span>العودة لسوق الوظائف</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveToggle}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-on-surface hover:border-primary/40 cursor-pointer"
            >
              <Icon name={isSaved ? "bookmark" : "bookmark_border"} className="text-[16px] text-primary" />
              <span>{isSaved ? "محفوظة ✓" : "حفظ"}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-on-surface hover:border-primary/40 cursor-pointer"
            >
              <Icon name="share" className="text-[16px] text-primary" />
              <span>مشاركة</span>
            </button>
          </div>
        </div>

        {/* Job Hero Header (P17) */}
        <section className="rounded-3xl bg-surface-card border border-outline-variant p-6 md:p-8 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {job.isVerifiedEntity && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-lime-tint text-primary text-xs font-extrabold border border-primary/20">
                <Icon name="verified" className="text-[15px]" />
                <span>جهة موثقة رسمياً</span>
              </span>
            )}
            <span className="px-3 py-1 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold text-on-surface-variant">
              {JOB_ENTITY_LABELS[job.entityType]}
            </span>
            <span className="px-3 py-1 rounded-full bg-surface-container-low text-xs font-bold text-on-surface">
              {job.specialtyAr}
            </span>
          </div>

          <div>
            <h1 className="font-hero-headline text-2xl md:text-[30px] text-on-surface leading-tight">
              {job.titleAr}
            </h1>
            <p className="text-sm font-bold text-primary mt-1.5">
              {job.facilityNameAr} • {job.cityAr ? `${job.cityAr}، ` : ""}
              {job.governorateAr}
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
            <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5">
              <span className="text-[11px] text-on-surface-variant block">المقابل المادي</span>
              <strong className="text-xs md:text-sm text-primary font-black mt-0.5 block">
                {formatJobSalaryAr(job)}
              </strong>
              <span className="text-[10px] text-on-surface-variant">{JOB_PAY_LABELS[job.paySystem]}</span>
            </div>
            <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5">
              <span className="text-[11px] text-on-surface-variant block">الخبرة المطلوبة</span>
              <strong className="text-xs md:text-sm text-on-surface font-black mt-0.5 block">
                {job.minExperienceYears > 0 ? `${job.minExperienceYears}+ سنوات` : "حديث خبرة / مرن"}
              </strong>
            </div>
            <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5">
              <span className="text-[11px] text-on-surface-variant block">نظام العمل</span>
              <strong className="text-xs md:text-sm text-on-surface font-black mt-0.5 block">
                {JOB_EMPLOYMENT_LABELS[job.employmentType]}
              </strong>
            </div>
            <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5">
              <span className="text-[11px] text-on-surface-variant block">موعد الإغلاق</span>
              <strong className="text-xs md:text-sm text-on-surface font-black mt-0.5 block">
                {job.closingDate || "مفتوح لحين الاكتمال"}
              </strong>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Job Sections */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {job.descriptionAr && (
              <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 md:p-6 space-y-2">
                <h2 className="font-card-title text-on-surface">نبذة عن الدور الوظيفي</h2>
                <p className="text-sm text-on-surface-variant leading-relaxed whitespace-pre-line">
                  {job.descriptionAr}
                </p>
              </section>
            )}

            {job.responsibilitiesAr.length > 0 && (
              <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 md:p-6 space-y-3">
                <h2 className="font-card-title text-on-surface">المهام والمسؤوليات</h2>
                <ul className="space-y-2 text-sm text-on-surface-variant">
                  {job.responsibilitiesAr.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Icon name="check_circle" className="text-primary text-[18px] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {job.requiredCertsAr.length > 0 && (
              <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 md:p-6 space-y-3">
                <h2 className="font-card-title text-on-surface">الشهادات والمتطلبات</h2>
                <div className="flex flex-wrap gap-2">
                  {job.requiredCertsAr.map((cert, idx) => (
                    <span
                      key={idx}
                      className="px-3 py-1.5 rounded-full bg-lime-tint text-primary text-xs font-bold border border-primary/20"
                    >
                      {cert}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {(job.scheduleAr || job.branchAddressAr || job.benefitsAr.length > 0) && (
              <section className="rounded-3xl bg-surface-card border border-outline-variant p-5 md:p-6 space-y-3 text-sm">
                <h2 className="font-card-title text-on-surface">المواعيد والمقر والمزايا</h2>
                {job.scheduleAr && (
                  <div className="flex items-center gap-2 text-on-surface-variant">
                    <Icon name="schedule" className="text-primary text-[18px]" />
                    <span>مواعيد العمل: {job.scheduleAr}</span>
                  </div>
                )}
                {job.branchAddressAr && (
                  <div className="flex items-center gap-2 text-on-surface-variant">
                    <Icon name="pin_drop" className="text-primary text-[18px]" />
                    <span>العنوان: {job.branchAddressAr}</span>
                  </div>
                )}
                {job.benefitsAr.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {job.benefitsAr.map((b, idx) => (
                      <span
                        key={idx}
                        className="px-3 py-1 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold text-on-surface"
                      >
                        ✓ {b}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Apply Box (P17) */}
          <aside className="lg:col-span-5 flex flex-col gap-5">
            <form
              onSubmit={handleApplySubmit}
              className="rounded-3xl bg-surface-card border border-outline-variant p-5 md:p-6 shadow-sm space-y-4 sticky top-24"
            >
              <h2 className="font-card-title text-on-surface">التقديم على الوظيفة</h2>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                بيانات التواصل الخاصة بك (الهاتف والبريد) تظل محمية ولا تظهر للجهة إلا عند قبول طلبك.
              </p>

              {feedback && (
                <div
                  className={`rounded-2xl p-3 text-xs font-bold border ${
                    feedback.ok
                      ? "bg-lime-tint/70 border-primary/25 text-on-surface"
                      : "bg-error-container border-error/25 text-on-error-container"
                  }`}
                >
                  {feedback.msg}
                </div>
              )}

              {hasApplied ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-status-success font-bold space-y-2">
                  <div>✓ لقد قدّمت بالفعل على هذه الوظيفة.</div>
                  <Link href="/dashboard/coach?tab=jobs" className="inline-block underline">
                    متابعة حالة الطلب في لوحتي ←
                  </Link>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <span className="text-xs font-extrabold text-on-surface block">
                      اختر السيرة الذاتية المرفقة:
                    </span>
                    <div className="grid grid-cols-1 gap-2 text-xs">
                      <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-canvas-alabaster border border-outline-variant cursor-pointer">
                        <input
                          type="radio"
                          name="cvSource"
                          checked={cvSource === "saved_cv"}
                          disabled={!hasSavedCv}
                          onChange={() => setCvSource("saved_cv")}
                          className="accent-primary"
                        />
                        <div className="flex-1">
                          <div className="font-bold text-on-surface">
                            استخدام سيرتي الذاتية المحفوظة في كابتنلي
                          </div>
                          {!hasSavedCv && (
                            <div className="text-[11px] text-on-surface-variant">
                              (لم ترفع CV في ملفك بعد — يمكنك رفعه بالأسفل)
                            </div>
                          )}
                        </div>
                      </label>

                      <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-canvas-alabaster border border-outline-variant cursor-pointer">
                        <input
                          type="radio"
                          name="cvSource"
                          checked={cvSource === "uploaded_cv"}
                          onChange={() => setCvSource("uploaded_cv")}
                          className="accent-primary"
                        />
                        <div className="font-bold text-on-surface">
                          رفع ملف سيرة ذاتية جديد (PDF / DOCX / DOC)
                        </div>
                      </label>

                      <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-canvas-alabaster border border-outline-variant cursor-pointer">
                        <input
                          type="radio"
                          name="cvSource"
                          checked={cvSource === "profile_only"}
                          onChange={() => setCvSource("profile_only")}
                          className="accent-primary"
                        />
                        <div className="font-bold text-on-surface">
                          التقديم ببيانات ملفي الموثق فقط
                        </div>
                      </label>
                    </div>

                    {cvSource === "uploaded_cv" && (
                      <label className="block rounded-2xl border border-dashed border-primary/40 bg-canvas-alabaster p-3 text-center text-xs font-bold text-primary cursor-pointer">
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          className="hidden"
                          onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                        />
                        {uploadFile ? `تم اختيار: ${uploadFile.name} ✓` : "اضغط لاختيار ملف السيرة (حتى 5MB)"}
                      </label>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-on-surface-variant block">
                      رسالة مختصرة لجهة التوظيف (اختياري)
                    </label>
                    <textarea
                      rows={3}
                      value={coverNoteAr}
                      onChange={(e) => setCoverNoteAr(e.target.value)}
                      placeholder="اذكر خبرتك المناسبة لهذه الوظيفة ومواعيدك المتاحة..."
                      className="w-full rounded-2xl bg-canvas-alabaster px-3.5 py-2.5 text-xs border border-outline-variant outline-none focus:border-primary"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary text-sm font-extrabold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "جاري إرسال الطلب..." : "إرسال طلب التقديم الآن ←"}
                  </button>
                </>
              )}
            </form>
          </aside>
        </div>

        {/* Similar Jobs */}
        {similarJobs.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="font-card-title text-on-surface">وظائف مشابهة في كابتنلي</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {similarJobs.map((sim) => (
                <Link
                  key={sim.id}
                  href={`/jobs/${sim.id}`}
                  className="rounded-2xl bg-surface-card border border-outline-variant p-4 hover:border-primary/40 transition-colors space-y-1.5"
                >
                  <div className="font-extrabold text-sm text-on-surface">{sim.titleAr}</div>
                  <div className="text-xs text-on-surface-variant">
                    {sim.facilityNameAr} • {sim.governorateAr}
                  </div>
                  <div className="text-xs font-bold text-primary">{formatJobSalaryAr(sim)}</div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
