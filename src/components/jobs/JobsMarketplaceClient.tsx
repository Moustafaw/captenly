"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";
import {
  EGYPT_GOVERNORATES_LIST,
  formatJobSalaryAr,
  JOB_EMPLOYMENT_LABELS,
  JOB_ENTITY_LABELS,
  JOB_SPECIALTIES_OPTIONS,
} from "@/lib/jobsLabels";
import type { JobListing } from "@/types/jobsAndCv";

export function JobsMarketplaceClient() {
  const { isAuthenticated, currentPersona, activeStaffAssignment, openAuthGateModal } = useCaptenly();
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [governorate, setGovernorate] = useState("الكل");
  const [entityType, setEntityType] = useState("all");
  const [employmentType, setEmploymentType] = useState("all");
  const [specialty, setSpecialty] = useState("");
  const [maxMinExp, setMaxMinExp] = useState("0");

  const isFacility =
    isAuthenticated &&
    (currentPersona.role === "facility_manager" ||
      currentPersona.role === "super_admin" ||
      Boolean(activeStaffAssignment));
  const isCoach = isAuthenticated && currentPersona.role === "coach";

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/supabase/jobs", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (active && data?.ok) {
          setJobs(Array.isArray(data.jobs) ? data.jobs : []);
          if (Array.isArray(data.savedJobIds)) {
            setSavedIds(new Set(data.savedJobIds as string[]));
          }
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
  }, [isAuthenticated]);

  const filteredJobs = useMemo(() => {
    const query = q.trim().toLowerCase();
    const maxExp = Number(maxMinExp) || 0;
    return jobs.filter((job) => {
      if (governorate !== "الكل" && job.governorateAr !== governorate) return false;
      if (entityType !== "all" && job.entityType !== entityType) return false;
      if (employmentType !== "all" && job.employmentType !== employmentType) return false;
      if (specialty && job.specialtyAr !== specialty) return false;
      if (maxExp > 0 && job.minExperienceYears > maxExp) return false;
      if (query) {
        const hay = `${job.titleAr} ${job.facilityNameAr} ${job.specialtyAr} ${job.governorateAr} ${job.cityAr}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [jobs, q, governorate, entityType, employmentType, specialty, maxMinExp]);

  const toggleSave = async (jobId: string) => {
    if (!isAuthenticated) {
      openAuthGateModal("حفظ الوظائف المفضلة");
      return;
    }
    const isSaved = savedIds.has(jobId);
    const res = await fetch(
      isSaved ? `/api/supabase/jobs/saved?jobId=${encodeURIComponent(jobId)}` : "/api/supabase/jobs/saved",
      {
        method: isSaved ? "DELETE" : "POST",
        headers: isSaved ? undefined : { "Content-Type": "application/json" },
        body: isSaved ? undefined : JSON.stringify({ jobId }),
      }
    );
    if (res.ok) {
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (isSaved) next.delete(jobId);
        else next.add(jobId);
        return next;
      });
    }
  };

  return (
    <div className="min-h-screen bg-canvas-alabaster pt-6 pb-16">
      <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-6">
        {/* P15 Header */}
        <section className="rounded-3xl bg-surface-card border border-outline-variant p-6 md:p-8 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-lime-tint text-primary font-badge-label text-[11px] border border-primary/20">
              <Icon name="work_outline" className="text-[16px]" />
              <span>سوق التوظيف الرياضي المباشر — بدون عمولة وساطة</span>
            </div>
            <h1 className="font-hero-headline text-2xl md:text-[32px] text-on-surface leading-tight">
              سوق وظائف السباحة والإنقاذ في مصر
            </h1>
            <p className="font-body-default text-on-surface-variant text-sm">
              فرص حقيقية معلنة مباشرة من الأكاديميات والأندية والمدارس التعليمية والمسابح، مع حماية كاملة لبيانات التواصل حتى القبول.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            {isFacility ? (
              <>
                <Link
                  href="/jobs/coaches"
                  className="px-4 py-2.5 rounded-full bg-lime-tint hover:bg-lime-tint/80 text-primary border border-primary/20 text-xs font-extrabold transition-colors"
                >
                  تصفح الكباتن للتوظيف ←
                </Link>
                <Link
                  href="/dashboard/facility?tab=jobs"
                  className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-extrabold shadow-sm transition-colors"
                >
                  + إعلان وظيفة جديدة
                </Link>
              </>
            ) : isCoach ? (
              <>
                <Link
                  href="/dashboard/coach?tab=jobs"
                  className="px-4 py-2.5 rounded-full bg-lime-tint text-primary border border-primary/20 text-xs font-extrabold"
                >
                  طلباتي للوظائف
                </Link>
                <Link
                  href="/dashboard/coach?tab=profile"
                  className="px-4 py-2.5 rounded-full bg-primary text-on-primary text-xs font-extrabold shadow-sm"
                >
                  إدارة سيرتي الذاتية CV
                </Link>
              </>
            ) : (
              <Link
                href="/claim?mode=coach"
                className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-extrabold shadow-sm transition-colors"
              >
                وثّق حسابك ككابتن أو جهة للتوظيف
              </Link>
            )}
          </div>
        </section>

        {/* Search + 5 Filters (P15) */}
        <section className="rounded-3xl bg-surface-card border border-outline-variant p-4 md:p-5 shadow-xs space-y-3">
          <div className="relative">
            <Icon
              name="search"
              className="text-on-surface-variant text-[20px] absolute right-3.5 top-1/2 -translate-y-1/2"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث بالمسمى الوظيفي، اسم الأكاديمية أو النادي، التخصص، أو المدينة..."
              className="w-full rounded-2xl bg-canvas-alabaster pr-11 pl-4 py-3 text-sm border border-outline-variant outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <select
              aria-label="المحافظة"
              value={governorate}
              onChange={(e) => setGovernorate(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs font-bold border border-outline-variant outline-none focus:border-primary"
            >
              <option value="الكل">كل المحافظات</option>
              {EGYPT_GOVERNORATES_LIST.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="نوع الجهة"
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs font-bold border border-outline-variant outline-none focus:border-primary"
            >
              <option value="all">كل أنواع الجهات</option>
              <option value="academy">أكاديمية سباحة</option>
              <option value="club">نادي رياضي</option>
              <option value="school">مدرسة تعليمية</option>
              <option value="pool">مسبح خاص</option>
            </select>

            <select
              aria-label="نوع الدوام"
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs font-bold border border-outline-variant outline-none focus:border-primary"
            >
              <option value="all">كل أنظمة الدوام</option>
              <option value="full_time">دوام كامل</option>
              <option value="part_time">دوام جزئي</option>
              <option value="hourly">بالساعة</option>
              <option value="seasonal">تعاقد موسمي</option>
            </select>

            <select
              aria-label="التخصص"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs font-bold border border-outline-variant outline-none focus:border-primary"
            >
              <option value="">كل التخصصات</option>
              {JOB_SPECIALTIES_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>

            <select
              aria-label="سنوات الخبرة المطلوبة"
              value={maxMinExp}
              onChange={(e) => setMaxMinExp(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs font-bold border border-outline-variant outline-none focus:border-primary"
            >
              <option value="0">أي مستوى خبرة</option>
              <option value="1">مبتدئ (حتى سنة)</option>
              <option value="3">خبرة متوسطة (حتى 3 سنوات)</option>
              <option value="5">خبرة متقدمة (حتى 5 سنوات)</option>
            </select>
          </div>
        </section>

        {/* Results */}
        {loading ? (
          <ScreenLoadingSkeleton cards={4} label="جاري تحميل الوظائف المتاحة..." />
        ) : filteredJobs.length === 0 ? (
          <ScreenEmptyState
            icon="work_outline"
            titleAr="لا توجد وظائف معلنة مطابقة حالياً"
            descriptionAr={
              isFacility
                ? "يمكنك نشر أول إعلان وظيفة لمنشأتك أو تصفح الكباتن الموثقين ودعوتهم مباشرة."
                : "ستظهر هنا فرص العمل فور نشرها من الأكاديميات والأندية والمدارس المسجلة."
            }
            actionLabelAr={isFacility ? "نشر وظيفة الآن" : undefined}
            onAction={
              isFacility
                ? () => {
                    if (typeof window !== "undefined") window.location.href = "/dashboard/facility?tab=jobs";
                  }
                : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredJobs.map((job) => {
              const isSaved = savedIds.has(job.id);
              return (
                <article
                  key={job.id}
                  className="rounded-3xl bg-surface-card border border-outline-variant p-5 shadow-xs hover:border-primary/40 transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.isVerifiedEntity && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-extrabold border border-primary/20">
                            <Icon name="verified" className="text-[12px]" />
                            <span>جهة موثقة</span>
                          </span>
                        )}
                        <span className="px-2.5 py-0.5 rounded-full bg-canvas-alabaster border border-outline-variant text-[10px] font-bold text-on-surface-variant">
                          {JOB_ENTITY_LABELS[job.entityType]}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-container-low text-[10px] font-bold text-on-surface">
                          {JOB_EMPLOYMENT_LABELS[job.employmentType]}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleSave(job.id)}
                        aria-label={isSaved ? "إزالة من المحفوظات" : "حفظ الوظيفة"}
                        className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isSaved
                            ? "bg-lime-tint border-primary/30 text-primary"
                            : "bg-canvas-alabaster border-outline-variant text-on-surface-variant hover:text-primary"
                        }`}
                      >
                        <Icon name={isSaved ? "bookmark" : "bookmark_border"} className="text-[17px]" />
                      </button>
                    </div>

                    <div>
                      <Link
                        href={`/jobs/${job.id}`}
                        className="font-card-title text-on-surface hover:text-primary transition-colors block"
                      >
                        {job.titleAr}
                      </Link>
                      <div className="text-xs text-on-surface-variant font-bold mt-1 flex items-center gap-1">
                        <Icon name="location_on" className="text-[14px] text-primary" />
                        <span>
                          {job.facilityNameAr} — {job.cityAr ? `${job.cityAr}، ` : ""}
                          {job.governorateAr}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-canvas-alabaster rounded-2xl p-3 border border-outline-variant">
                      <div>
                        <span className="text-[10px] text-on-surface-variant block">الراتب / المقابل</span>
                        <span className="font-extrabold text-primary">{formatJobSalaryAr(job)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-on-surface-variant block">الخبرة المطلوبة</span>
                        <span className="font-bold text-on-surface">
                          {job.minExperienceYears > 0 ? `${job.minExperienceYears}+ سنوات` : "حديث خبرة / مرن"}
                        </span>
                      </div>
                    </div>

                    {job.requiredCertsAr.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {job.requiredCertsAr.slice(0, 3).map((c) => (
                          <span
                            key={c}
                            className="px-2 py-0.5 rounded-full bg-canvas-alabaster border border-outline-variant text-[10px] font-bold text-on-surface-variant"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant text-xs">
                    <span className="text-[11px] text-on-surface-variant">
                      {job.closingDate ? `التقديم حتى ${job.closingDate}` : "التقديم مفتوح"}
                    </span>
                    <Link
                      href={`/jobs/${job.id}`}
                      className="px-4 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary font-extrabold transition-colors"
                    >
                      عرض التفاصيل ←
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
