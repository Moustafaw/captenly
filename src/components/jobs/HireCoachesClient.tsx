"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";
import { RoleAccessDeniedScreen } from "@/components/auth/RoleAccessDeniedScreen";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";
import { EGYPT_GOVERNORATES_LIST, JOB_SPECIALTIES_OPTIONS } from "@/lib/jobsLabels";
import type { HireableCoachCard, JobListing } from "@/types/jobsAndCv";

export function HireCoachesClient() {
  const { isAuthenticated, storageHydrated, currentPersona, activeStaffAssignment } = useCaptenly();
  const [loading, setLoading] = useState(true);
  const [coaches, setCoaches] = useState<HireableCoachCard[]>([]);
  const [myJobs, setMyJobs] = useState<JobListing[]>([]);
  const [q, setQ] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [city, setCity] = useState("الكل");
  const [minExp, setMinExp] = useState("0");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [hasCvOnly, setHasCvOnly] = useState(false);

  const [inviteTarget, setInviteTarget] = useState<HireableCoachCard | null>(null);
  const [inviteJobId, setInviteJobId] = useState("");
  const [inviteJobTitle, setInviteJobTitle] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const canAccess =
    isAuthenticated &&
    (currentPersona.role === "facility_manager" ||
      currentPersona.role === "super_admin" ||
      Boolean(activeStaffAssignment));

  const loadDirectory = async () => {
    try {
      const [cRes, jRes] = await Promise.all([
        fetch("/api/supabase/jobs/coaches", { cache: "no-store" }),
        fetch("/api/supabase/jobs?scope=mine", { cache: "no-store" }),
      ]);
      const cData = await cRes.json().catch(() => null);
      const jData = await jRes.json().catch(() => null);
      if (cData?.ok && Array.isArray(cData.coaches)) {
        setCoaches(cData.coaches as HireableCoachCard[]);
      }
      if (jData?.ok && Array.isArray(jData.jobs)) {
        setMyJobs((jData.jobs as JobListing[]).filter((j) => j.status === "published"));
      }
    } catch {
      // ignore network failure
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (storageHydrated && canAccess) {
      void loadDirectory();
    } else if (storageHydrated) {
      setLoading(false);
    }
  }, [storageHydrated, canAccess]);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTarget || sendingInvite) return;
    setSendingInvite(true);
    setFeedback(null);
    try {
      const selectedJob = myJobs.find((j) => j.id === inviteJobId);
      const res = await fetch("/api/supabase/jobs/coaches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coachMemberCode: inviteTarget.memberCode,
          coachId: inviteTarget.id,
          coachNameAr: inviteTarget.fullNameAr,
          jobId: selectedJob?.id || undefined,
          jobTitleAr: selectedJob?.titleAr || inviteJobTitle.trim() || "فرصة تدريب سباحة",
          messageAr: inviteMessage.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setFeedback({ ok: false, msg: data?.messageAr || "تعذر إرسال الدعوة حالياً." });
        return;
      }
      setFeedback({ ok: true, msg: data.messageAr || "تم إرسال الدعوة بنجاح ✓" });
      setInviteTarget(null);
      setInviteMessage("");
      await loadDirectory();
    } finally {
      setSendingInvite(false);
    }
  };

  if (!storageHydrated) {
    return (
      <div className="min-h-screen bg-canvas-alabaster pt-8 pb-16 px-margin lg:px-margin-desktop">
        <div className="max-w-[1160px] mx-auto">
          <ScreenLoadingSkeleton cards={3} label="جاري تحميل دليل الكباتن للتوظيف..." />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen descriptionAr="يرجى تسجيل الدخول بحساب منشأة أو نادي أو مدرسة لتصفح الكباتن وتوجيه دعوات التوظيف." />
    );
  }

  if (!canAccess) {
    return (
      <RoleAccessDeniedScreen
        titleAr="قسم التوظيف مخصص للمنشآت والأندية والمدارس"
        descriptionAr="تصفح الكباتن وتوجيه دعوات التوظيف متاح فقط لحسابات المنشآت والأندية والأكاديميات والمدارس."
      />
    );
  }

  const filtered = coaches.filter((c) => {
    if (verifiedOnly && !c.isVerifiedCoach) return false;
    if (hasCvOnly && !c.hasCv) return false;
    if (Number(minExp) > 0 && c.yearsExperience < Number(minExp)) return false;
    if (city !== "الكل" && c.city !== city && c.governorate !== city) return false;
    if (specialty) {
      const sHay = [...c.specialtiesAr, ...c.skillsAr, c.titleAr].join(" ").toLowerCase();
      if (!sHay.includes(specialty.toLowerCase())) return false;
    }
    if (q.trim()) {
      const hay = `${c.fullNameAr} ${c.titleAr} ${c.city} ${c.bioAr} ${c.certificationsAr.join(" ")}`.toLowerCase();
      if (!hay.includes(q.trim().toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-canvas-alabaster pt-6 pb-16">
      <div className="max-w-[1240px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-6">
        {/* Header + Contact Protection Banner (P16) */}
        <section className="rounded-3xl bg-surface-card border border-outline-variant p-6 md:p-8 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <Link href="/jobs" className="text-xs font-bold text-primary hover:underline">
                ← العودة لسوق الوظائف
              </Link>
              <h1 className="font-hero-headline text-2xl md:text-[30px] text-on-surface mt-1">
                تصفح الكباتن للتوظيف
              </h1>
            </div>
            <Link
              href="/dashboard/facility?tab=jobs"
              className="px-4 py-2.5 rounded-full bg-primary text-on-primary text-xs font-extrabold w-fit shrink-0"
            >
              إدارة وظائفي والمتقدمين
            </Link>
          </div>

          <div className="rounded-2xl bg-lime-tint/70 border border-primary/20 p-3.5 text-xs text-on-surface flex items-center gap-2.5">
            <Icon name="verified_user" className="text-primary text-[20px] shrink-0" />
            <span>
              بيانات التواصل الخاصة بكل كابتن (رقم الهاتف والواتساب والبريد) محمية تلقائياً وتظهر لك فور قبول الكابتن لدعوة التقديم.
            </span>
          </div>
        </section>

        {feedback && (
          <div
            className={`rounded-2xl p-4 text-xs font-bold border ${
              feedback.ok
                ? "bg-lime-tint/70 border-primary/25 text-on-surface"
                : "bg-error-container border-error/25 text-on-error-container"
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* 6 Filters (P16) */}
        <section className="rounded-3xl bg-surface-card border border-outline-variant p-4 md:p-5 space-y-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث باسم الكابتن، التخصص، الشهادات، أو المدينة..."
            className="w-full rounded-2xl bg-canvas-alabaster px-4 py-3 text-sm border border-outline-variant outline-none focus:border-primary"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center text-xs font-bold">
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant outline-none"
            >
              <option value="">كل التخصصات</option>
              {JOB_SPECIALTIES_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant outline-none"
            >
              <option value="الكل">كل المحافظات والمدن</option>
              {EGYPT_GOVERNORATES_LIST.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <select
              value={minExp}
              onChange={(e) => setMinExp(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2.5 border border-outline-variant outline-none"
            >
              <option value="0">أي سنوات خبرة</option>
              <option value="2">2+ سنوات خبرة</option>
              <option value="5">5+ سنوات خبرة</option>
              <option value="8">8+ سنوات خبرة</option>
            </select>
            <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-canvas-alabaster border border-outline-variant cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="accent-primary"
              />
              <span>الموثقون فقط</span>
            </label>
            <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-canvas-alabaster border border-outline-variant cursor-pointer">
              <input
                type="checkbox"
                checked={hasCvOnly}
                onChange={(e) => setHasCvOnly(e.target.checked)}
                className="accent-primary"
              />
              <span>لديه سيرة ذاتية CV</span>
            </label>
          </div>
        </section>

        {loading ? (
          <ScreenLoadingSkeleton cards={4} label="جاري تحميل قائمة الكباتن..." />
        ) : filtered.length === 0 ? (
          <ScreenEmptyState
            icon="sports"
            titleAr="لا يوجد كباتن مطابقون للفلاتر الحالية"
            descriptionAr="جرّب تخفيف الفلاتر لعرض جميع الكباتن المسجلين على المنصة."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((coach) => (
              <div
                key={coach.id}
                className="rounded-3xl bg-surface-card border border-outline-variant p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-lime-tint text-primary font-black flex items-center justify-center overflow-hidden shrink-0 border border-primary/20">
                        {coach.avatarUrl ? (
                          <img src={coach.avatarUrl} alt={coach.fullNameAr} className="w-full h-full object-cover" />
                        ) : (
                          coach.fullNameAr.slice(0, 2)
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-sm text-on-surface">{coach.fullNameAr}</span>
                          {coach.isVerifiedCoach && (
                            <Icon name="verified" className="text-primary text-[16px]" />
                          )}
                        </div>
                        <div className="text-xs text-primary font-bold">{coach.titleAr}</div>
                        <div className="text-[11px] text-on-surface-variant">
                          {coach.city} • {coach.yearsExperience > 0 ? `${coach.yearsExperience} سنوات خبرة` : "خبرة تدريبية"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {coach.bioAr && (
                    <p className="text-xs text-on-surface-variant leading-relaxed line-clamp-2">
                      {coach.bioAr}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {coach.hasCv && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-status-success border border-emerald-200 text-[10px] font-extrabold">
                        ملف CV مرفق ✓
                      </span>
                    )}
                    {coach.certificationsAr.slice(0, 3).map((cert) => (
                      <span
                        key={cert}
                        className="px-2 py-0.5 rounded-full bg-canvas-alabaster border border-outline-variant text-[10px] font-bold text-on-surface-variant"
                      >
                        {cert}
                      </span>
                    ))}
                  </div>

                  {coach.contactUnlocked ? (
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-status-success space-y-1">
                      <div className="font-extrabold">✓ تم قبول الدعوة — بيانات التواصل متاحة:</div>
                      {coach.contactPhone && <div dir="ltr">هاتف/واتساب: {coach.contactPhone}</div>}
                      {coach.contactEmail && <div dir="ltr">البريد: {coach.contactEmail}</div>}
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-outline-variant text-xs">
                  <Link href={`/c/${coach.slug}`} className="text-primary font-bold hover:underline">
                    عرض البروفايل ↗
                  </Link>
                  {coach.existingInvitationStatus === "pending" ? (
                    <span className="px-3 py-1.5 rounded-full bg-amber-50 text-status-warning font-bold">
                      دعوة مرسلة ⏳
                    </span>
                  ) : coach.existingInvitationStatus === "accepted" ? (
                    <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-status-success font-bold">
                      قبل الدعوة ✓
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setInviteTarget(coach);
                        setInviteJobId(myJobs[0]?.id || "");
                        setInviteJobTitle(myJobs[0]?.titleAr || "");
                      }}
                      className="px-4 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary font-extrabold cursor-pointer transition-colors"
                    >
                      دعوة للتقديم ←
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Invite Modal */}
      {inviteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-deep-carbon/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSendInvite}
            className="w-full max-w-md rounded-3xl bg-surface-card border border-outline-variant p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-card-title text-on-surface">
                دعوة {inviteTarget.fullNameAr} للتقديم
              </h3>
              <button
                type="button"
                onClick={() => setInviteTarget(null)}
                className="w-8 h-8 rounded-full bg-canvas-alabaster flex items-center justify-center"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            {myJobs.length > 0 ? (
              <div className="space-y-1">
                <label className="text-xs font-bold text-on-surface-variant block">الوظيفة المرتبطة بالدعوة</label>
                <select
                  value={inviteJobId}
                  onChange={(e) => setInviteJobId(e.target.value)}
                  className="w-full rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs border border-outline-variant"
                >
                  <option value="">دعوة عامة للانضمام لفريق التدريب</option>
                  {myJobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.titleAr}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-xs font-bold text-on-surface-variant block">المسمى الوظيفي للدعوة</label>
                <input
                  value={inviteJobTitle}
                  onChange={(e) => setInviteJobTitle(e.target.value)}
                  placeholder="مثال: مدرب سباحة تأسيس — دوام جزئي"
                  className="w-full rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs border border-outline-variant"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-bold text-on-surface-variant block">رسالة الدعوة للكابتن</label>
              <textarea
                rows={3}
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                placeholder="اكتب نبذة مختصرة عن فرصة العمل والمواعيد..."
                className="w-full rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs border border-outline-variant"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInviteTarget(null)}
                className="px-4 py-2 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={sendingInvite}
                className="px-5 py-2 rounded-full bg-primary text-on-primary text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {sendingInvite ? "جاري الإرسال..." : "إرسال الدعوة ←"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
