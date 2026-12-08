"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import {
  ScreenEmptyState,
  ScreenErrorBanner,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";

interface AbuseReportItem {
  id: string;
  reporterMemberCode: string | null;
  targetEntityType: string;
  targetEntityId: string;
  reasonAr: string;
  status: string;
  slaDueAt: string | null;
  createdAt: string | null;
  resolvedAt: string | null;
}

const STATUS_AR: Record<string, string> = {
  open: "مفتوح",
  investigating: "قيد الفحص",
  resolved: "تم الحل ✓",
  dismissed: "مغلق",
};

interface FacilityComplaintsTabProps {
  facilityId: string;
  facilityNameAr: string;
  readOnly?: boolean;
  onFeedback?: (fb: { ok: boolean; msg: string }) => void;
}

/**
 * F12: استقبال ومتابعة الشكاوى وبلاغات التشغيل الخاصة بالمنشأة.
 */
export function FacilityComplaintsTab({
  facilityId,
  facilityNameAr,
  readOnly = false,
  onFeedback,
}: FacilityComplaintsTabProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reports, setReports] = useState<AbuseReportItem[]>([]);
  const [reasonAr, setReasonAr] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/supabase/abuse-reports?facilityId=${encodeURIComponent(facilityId)}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: AbuseReportItem[];
      } | null;
      if (!res.ok || !data?.ok) {
        setErrorMsg("تعذر تحميل سجل الشكاوى والبلاغات حالياً.");
        return;
      }
      setReports(Array.isArray(data.items) ? data.items : []);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لجلب الشكاوى والبلاغات.");
    } finally {
      setLoading(false);
    }
  }, [facilityId]);

  useEffect(() => {
    loadReports().catch(() => undefined);
  }, [loadReports]);

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || submitting || reasonAr.trim().length < 5) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/supabase/abuse-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetEntityType: "facility",
          targetEntityId: facilityId,
          reasonAr: reasonAr.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        report?: AbuseReportItem;
        messageAr?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.report) {
        onFeedback?.({ ok: false, msg: data?.messageAr || "تعذر تسجيل البلاغ." });
        return;
      }
      setReports((prev) => [data.report!, ...prev]);
      setReasonAr("");
      onFeedback?.({ ok: true, msg: "تم تسجيل البلاغ وإحالته للمتابعة بنجاح ✓" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, nextStatus: "investigating" | "resolved") => {
    if (readOnly || busyId) return;
    setBusyId(id);
    try {
      const res = await fetch("/api/supabase/abuse-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        report?: AbuseReportItem;
      } | null;
      if (res.ok && data?.ok && data.report) {
        setReports((prev) => prev.map((r) => (r.id === id ? data.report! : r)));
        onFeedback?.({ ok: true, msg: `تم تحديث حالة البلاغ إلى (${STATUS_AR[nextStatus]}) ✓` });
      } else {
        onFeedback?.({ ok: false, msg: "تعذر تحديث حالة البلاغ." });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {!readOnly && (
        <form
          onSubmit={handleSubmitComplaint}
          className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-3"
        >
          <div>
            <h2 className="text-lg font-black text-on-surface">
              تسجيل ملاحظة أو بلاغ تشغيل — {facilityNameAr}
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              وثّق أي شكوى أو واقعة ميدانية لمتابعتها مع الإدارة ضمن جدول زمني واضح (SLA 48 ساعة).
            </p>
          </div>

          <textarea
            required
            rows={3}
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            placeholder="اكتب تفاصيل الشكوى أو الملاحظة الميدانية (5 أحرف على الأقل)..."
            className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
          />

          <button
            type="submit"
            disabled={submitting}
            className="w-fit px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-black flex items-center gap-2 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Icon name="report" size={16} />
            <span>{submitting ? "جاري التسجيل..." : "تسجيل البلاغ للمتابعة ✓"}</span>
          </button>
        </form>
      )}

      <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-base font-black text-on-surface">
            سجل الشكاوى والبلاغات المرتبطة بالمنشأة ({reports.length})
          </h3>
          <button
            type="button"
            onClick={() => loadReports()}
            className="px-3.5 py-1.5 rounded-full bg-lime-tint text-primary text-xs font-extrabold cursor-pointer"
          >
            تحديث السجل ↻
          </button>
        </div>

        {errorMsg && <ScreenErrorBanner messageAr={errorMsg} onRetry={loadReports} />}

        {loading ? (
          <ScreenLoadingSkeleton cards={2} label="جاري تحميل الشكاوى والبلاغات..." />
        ) : reports.length === 0 ? (
          <ScreenEmptyState
            icon="verified_user"
            titleAr="لا توجد شكاوى أو بلاغات مسجلة على المنشأة"
            descriptionAr="السجل خالٍ حالياً من أي شكاوى أو بلاغات تشغيلية مفتوحة."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col gap-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        rep.status === "resolved"
                          ? "bg-emerald-50 text-status-success"
                          : rep.status === "investigating"
                            ? "bg-lime-tint text-primary"
                            : "bg-amber-50 text-status-warning"
                      }`}
                    >
                      {STATUS_AR[rep.status] || rep.status}
                    </span>
                    {rep.reporterMemberCode && (
                      <span className="font-mono text-[11px] text-outline">
                        المُبلّغ: {rep.reporterMemberCode}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-outline">
                    {rep.createdAt ? rep.createdAt.slice(0, 10) : ""}
                  </span>
                </div>

                <p className="text-on-surface leading-relaxed font-medium">{rep.reasonAr}</p>

                {!readOnly && rep.status !== "resolved" && rep.status !== "dismissed" && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-hairline">
                    {rep.status === "open" && (
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() => handleStatusChange(rep.id, "investigating")}
                        className="px-3.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-on-surface font-bold hover:border-primary disabled:opacity-50 cursor-pointer"
                      >
                        وضع قيد الفحص
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() => handleStatusChange(rep.id, "resolved")}
                      className="px-3.5 py-1.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold disabled:opacity-50 cursor-pointer"
                    >
                      تمت المعالجة والحل ✓
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
