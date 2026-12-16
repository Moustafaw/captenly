"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ScreenEmptyState } from "@/components/editorial/ScreenStatePrimitives";
import {
  APPLICATION_STATUS_META,
  formatJobSalaryAr,
  INVITATION_STATUS_META,
  JOB_EMPLOYMENT_LABELS,
  JOB_ENTITY_LABELS,
} from "@/lib/jobsLabels";
import type {
  JobApplicationRecord,
  JobInvitationRecord,
  JobListing,
} from "@/types/jobsAndCv";

export function CoachJobsTab({
  onFeedback,
}: {
  onFeedback?: (msg: { ok: boolean; msg: string }) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [invitations, setInvitations] = useState<JobInvitationRecord[]>([]);
  const [savedJobs, setSavedJobs] = useState<JobListing[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const res = await fetch("/api/supabase/jobs/applications?scope=coach", {
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (data?.ok) {
        setApplications(Array.isArray(data.applications) ? data.applications : []);
        setInvitations(Array.isArray(data.invitations) ? data.invitations : []);
        setSavedJobs(Array.isArray(data.savedJobs) ? data.savedJobs : []);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleApplicationAction = async (
    applicationId: string,
    action: "withdraw" | "confirm_interview"
  ) => {
    setBusyId(applicationId);
    try {
      const res = await fetch("/api/supabase/jobs/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, action }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        onFeedback?.({ ok: true, msg: data.messageAr || "تم التحديث بنجاح ✓" });
        await loadData();
      } else {
        onFeedback?.({ ok: false, msg: data?.messageAr || "تعذر تنفيذ الإجراء حالياً." });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleInvitationDecision = async (
    invitationId: string,
    decision: "accepted" | "declined"
  ) => {
    setBusyId(invitationId);
    try {
      const res = await fetch("/api/supabase/jobs/coaches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId, decision }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        onFeedback?.({ ok: true, msg: data.messageAr || "تم تحديث الدعوة ✓" });
        await loadData();
      } else {
        onFeedback?.({ ok: false, msg: data?.messageAr || "تعذر الرد على الدعوة." });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveSaved = async (jobId: string) => {
    setBusyId(jobId);
    try {
      const res = await fetch(`/api/supabase/jobs/saved?jobId=${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSavedJobs((prev) => prev.filter((j) => j.id !== jobId));
      }
    } finally {
      setBusyId(null);
    }
  };

  const upcomingInterviewsCount = applications.filter((a) => a.status === "interview").length;
  const pendingInvitesCount = invitations.filter((i) => i.status === "pending").length;

  if (loading) {
    return (
      <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant text-xs text-on-surface-variant">
        جاري تحميل طلباتك ودعوات التوظيف...
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* KPI Counters (C09) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-on-surface-variant">الطلبات المرسلة</span>
          <span className="text-2xl font-black text-primary tabular-nums">{applications.length}</span>
        </div>
        <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-on-surface-variant">مقابلات نشطة</span>
          <span className="text-2xl font-black text-on-surface tabular-nums">{upcomingInterviewsCount}</span>
        </div>
        <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
          <span className="text-[11px] font-bold text-on-surface-variant">دعوات توظيف واردة</span>
          <span className="text-2xl font-black text-on-surface tabular-nums">{pendingInvitesCount}</span>
        </div>
      </div>

      {/* Browse Jobs CTA */}
      <div className="rounded-2xl bg-lime-tint/70 border border-primary/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs font-bold text-on-surface">
          استعرض جميع وظائف السباحة والإنقاذ المعلنة من الأكاديميات والأندية والمدارس.
        </div>
        <Link
          href="/jobs"
          className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-extrabold w-fit shrink-0 hover:bg-tertiary transition-colors"
        >
          تصفح سوق الوظائف ←
        </Link>
      </div>

      {/* Incoming Recruitment Invitations */}
      <section className="bg-surface-card rounded-3xl p-5 md:p-6 shadow-sm border border-outline-variant space-y-4">
        <h3 className="font-black text-base text-on-surface flex items-center gap-2">
          <Icon name="mark_email_unread" className="text-primary text-[20px]" />
          <span>دعوات التقديم الواردة ({invitations.length})</span>
        </h3>

        {invitations.length === 0 ? (
          <ScreenEmptyState
            icon="mail_outline"
            titleAr="لا توجد دعوات توظيف واردة حالياً"
            descriptionAr="عند توجيه أي منشأة أو نادي دعوة لك للتقديم، ستظهر هنا مع حماية بيانات تواصلك حتى توافق."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {invitations.map((inv) => {
              const badge = INVITATION_STATUS_META[inv.status];
              return (
                <div
                  key={inv.id}
                  className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm text-on-surface">{inv.facilityNameAr}</div>
                      <div className="text-primary font-bold mt-0.5">{inv.jobTitleAr}</div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${badge.cls}`}>
                      {badge.labelAr}
                    </span>
                  </div>
                  {inv.messageAr && (
                    <p className="text-on-surface-variant leading-relaxed">{inv.messageAr}</p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                    {inv.jobId && (
                      <Link href={`/jobs/${inv.jobId}`} className="text-primary font-bold hover:underline">
                        عرض تفاصيل الوظيفة ↗
                      </Link>
                    )}
                    {inv.status === "pending" && (
                      <div className="flex gap-2 mr-auto">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleInvitationDecision(inv.id, "accepted")}
                          className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary font-bold cursor-pointer disabled:opacity-50"
                        >
                          قبول والتواصل ✓
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => handleInvitationDecision(inv.id, "declined")}
                          className="px-3.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-on-surface-variant font-bold cursor-pointer disabled:opacity-50"
                        >
                          اعتذار
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Sent Applications Tracker */}
      <section className="bg-surface-card rounded-3xl p-5 md:p-6 shadow-sm border border-outline-variant space-y-4">
        <h3 className="font-black text-base text-on-surface flex items-center gap-2">
          <Icon name="work_history" className="text-primary text-[20px]" />
          <span>طلبات التوظيف المرسلة ({applications.length})</span>
        </h3>

        {applications.length === 0 ? (
          <ScreenEmptyState
            icon="work_outline"
            titleAr="لم تتقدم لأي وظيفة بعد"
            descriptionAr="تصفح الوظائف المعلنة وقدّم بسيرتك الذاتية المحفوظة في خطوة واحدة."
            actionLabelAr="فتح سوق الوظائف"
            onAction={() => {
              if (typeof window !== "undefined") window.location.href = "/jobs";
            }}
          />
        ) : (
          <div className="space-y-3">
            {applications.map((app) => {
              const badge = APPLICATION_STATUS_META[app.status];
              return (
                <div
                  key={app.id}
                  className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/jobs/${app.jobId}`}
                        className="font-extrabold text-sm text-on-surface hover:text-primary"
                      >
                        {app.jobTitleAr || "فرصة عمل تدريبية"}
                      </Link>
                      <div className="text-on-surface-variant mt-0.5">
                        {app.facilityNameAr || "جهة توظيف"} • تاريخ التقديم:{" "}
                        {new Date(app.createdAt).toLocaleDateString("ar-EG")}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${badge.cls}`}>
                      {badge.labelAr}
                    </span>
                  </div>

                  {app.status === "interview" && (
                    <div className="rounded-xl bg-lime-tint/70 border border-primary/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="font-extrabold text-primary">موعد مقابلة محدد</div>
                        {app.interviewAtIso && (
                          <div>
                            التوقيت:{" "}
                            {new Date(app.interviewAtIso).toLocaleString("ar-EG", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </div>
                        )}
                        {app.interviewNoteAr && <div>ملاحظة: {app.interviewNoteAr}</div>}
                      </div>
                      {app.coachConfirmedInterview ? (
                        <span className="px-3 py-1 rounded-full bg-emerald-50 text-status-success font-bold shrink-0">
                          تم تأكيد حضورك ✓
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => handleApplicationAction(app.id, "confirm_interview")}
                          className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-bold shrink-0 cursor-pointer"
                        >
                          تأكيد المقابلة ✓
                        </button>
                      )}
                    </div>
                  )}

                  {app.facilityNoteAr && (
                    <p className="text-on-surface-variant">ملاحظة الجهة: {app.facilityNoteAr}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                    <Link href={`/jobs/${app.jobId}`} className="text-primary font-bold hover:underline">
                      تفاصيل الوظيفة ↗
                    </Link>
                    {(app.status === "submitted" ||
                      app.status === "under_review" ||
                      app.status === "interview") && (
                      <button
                        type="button"
                        disabled={busyId === app.id}
                        onClick={() => handleApplicationAction(app.id, "withdraw")}
                        className="text-status-danger font-bold hover:underline cursor-pointer"
                      >
                        سحب الطلب
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Saved Jobs */}
      <section className="bg-surface-card rounded-3xl p-5 md:p-6 shadow-sm border border-outline-variant space-y-4">
        <h3 className="font-black text-base text-on-surface flex items-center gap-2">
          <Icon name="bookmark" className="text-primary text-[20px]" />
          <span>الوظائف المحفوظة ({savedJobs.length})</span>
        </h3>

        {savedJobs.length === 0 ? (
          <p className="text-xs text-on-surface-variant">لا توجد وظائف محفوظة حالياً.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedJobs.map((job) => (
              <div
                key={job.id}
                className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col justify-between gap-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-bold">
                      {JOB_ENTITY_LABELS[job.entityType]}
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      {JOB_EMPLOYMENT_LABELS[job.employmentType]}
                    </span>
                  </div>
                  <Link
                    href={`/jobs/${job.id}`}
                    className="block font-extrabold text-sm text-on-surface hover:text-primary mt-1.5"
                  >
                    {job.titleAr}
                  </Link>
                  <div className="text-on-surface-variant mt-0.5">
                    {job.facilityNameAr} • {job.governorateAr}
                  </div>
                  <div className="text-primary font-bold mt-1">{formatJobSalaryAr(job)}</div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-outline-variant">
                  <Link href={`/jobs/${job.id}`} className="text-primary font-bold hover:underline">
                    عرض والتقديم ←
                  </Link>
                  <button
                    type="button"
                    disabled={busyId === job.id}
                    onClick={() => handleRemoveSaved(job.id)}
                    className="text-on-surface-variant hover:text-status-danger font-bold cursor-pointer"
                  >
                    إزالة
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
