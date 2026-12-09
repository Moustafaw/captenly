"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import {
  ScreenEmptyState,
  ScreenErrorBanner,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";
import type { Facility, FacilityPlanRequest } from "@/types/captenly";

const TIER_LABELS: Record<Facility["subscriptionTier"], string> = {
  free_founding: "باقة التأسيس المجانية",
  facility_pro: "الباقة الاحترافية للمنشآت (Facility Pro)",
  prepaid_leads: "باقة رصيد الاستفسارات (Prepaid Leads)",
};

interface FacilityPlanTabProps {
  facility: Facility;
  readOnly?: boolean;
  onFeedback?: (fb: { ok: boolean; msg: string }) => void;
}

/**
 * F11: باقة المنشأة الحالية وطلبات الترقية عبر التحويل اليدوي (InstaPay / Vodafone Cash / بنكي).
 */
export function FacilityPlanTab({ facility, readOnly = false, onFeedback }: FacilityPlanTabProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requests, setRequests] = useState<FacilityPlanRequest[]>([]);
  const [currentTier, setCurrentTier] = useState<Facility["subscriptionTier"]>(
    facility.subscriptionTier || "free_founding"
  );

  const [requestedTier, setRequestedTier] = useState<"facility_pro" | "prepaid_leads">(
    "facility_pro"
  );
  const [paymentMethod, setPaymentMethod] = useState<"instapay" | "vodafone_cash" | "bank_transfer">(
    "instapay"
  );
  const [referenceNumber, setReferenceNumber] = useState("");
  const [amountEgp, setAmountEgp] = useState("650");
  const [noteAr, setNoteAr] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadPlanRequests = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/supabase/plan-requests?facilityId=${encodeURIComponent(facility.id)}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: FacilityPlanRequest[];
        subscriptionTier?: Facility["subscriptionTier"];
      } | null;
      if (!res.ok || !data?.ok) {
        setErrorMsg("تعذر تحميل سجل طلبات ترقية الباقة من الخادم.");
        return;
      }
      setRequests(Array.isArray(data.items) ? data.items : []);
      if (data.subscriptionTier) setCurrentTier(data.subscriptionTier);
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم لجلب بيانات الباقة.");
    } finally {
      setLoading(false);
    }
  }, [facility.id]);

  useEffect(() => {
    loadPlanRequests().catch(() => undefined);
  }, [loadPlanRequests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/supabase/plan-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId: facility.id,
          requestedTier,
          paymentMethod,
          referenceNumber: referenceNumber.trim(),
          amountEgp: Number(amountEgp || 0),
          noteAr: noteAr.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        request?: FacilityPlanRequest;
        messageAr?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.request) {
        onFeedback?.({
          ok: false,
          msg: data?.messageAr || "تعذر إرسال طلب الترقية. تأكد من صحة رقم المرجع والمبلغ.",
        });
        return;
      }
      setRequests((prev) => [data.request!, ...prev]);
      setReferenceNumber("");
      setNoteAr("");
      onFeedback?.({
        ok: true,
        msg: "تم إرسال إيصال طلب الترقية بنجاح وسيُراجع من إدارة المنصة ✓",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Current Subscription Card (F11 Light Surface) */}
      <section className="rounded-2xl bg-surface-card text-on-surface p-5 md:p-6 border border-outline-variant shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-block px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 text-xs font-black">
            الباقة الفعّالة حالياً
          </span>
          <h2 className="text-xl font-black text-on-surface mt-2">
            {TIER_LABELS[currentTier] || TIER_LABELS.free_founding}
          </h2>
          <p className="text-xs text-on-surface-variant mt-1 leading-relaxed max-w-xl">
            يتم تفعيل الترقيات في هذه المرحلة عبر مراجعة إيصال التحويل اليدوي (InstaPay / فودافون كاش / تحويل بنكي) من قِبل إدارة كابتنلي.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadPlanRequests()}
          className="px-4 py-2 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface hover:text-primary border border-outline-variant text-xs font-bold shrink-0 cursor-pointer transition-colors"
        >
          تحديث حالة الطلبات ↻
        </button>
      </section>

      {/* Plan Comparison */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface-card rounded-2xl p-5 border border-outline-variant flex flex-col gap-2">
          <div className="text-xs font-extrabold text-outline">الباقة الأساسية</div>
          <div className="text-lg font-black text-on-surface">باقة التأسيس المجانية</div>
          <div className="text-sm font-black text-primary">0 ج.م / شهرياً</div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            صفحة تعريفية موثقة، بوابة QR أوفلاين، إدارة المشتركين والدفاتر حتى التشغيل الكامل.
          </p>
        </div>

        <div className="bg-surface-card rounded-2xl p-5 border border-primary/40 flex flex-col gap-2 shadow-sm">
          <div className="text-xs font-extrabold text-primary">موصى بها للأكاديميات والأندية</div>
          <div className="text-lg font-black text-on-surface">الباقة الاحترافية (Facility Pro)</div>
          <div className="text-sm font-black text-primary">650 ج.م / شهرياً</div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            أولوية ظهور في الاستكشاف، تقارير مالية متقدمة، وصلاحيات متعددة لحسابات الموظفين.
          </p>
        </div>

        <div className="bg-surface-card rounded-2xl p-5 border border-outline-variant flex flex-col gap-2">
          <div className="text-xs font-extrabold text-outline">الاستكشاف والنمو</div>
          <div className="text-lg font-black text-on-surface">رصيد الاستفسارات (Prepaid Leads)</div>
          <div className="text-sm font-black text-primary">350 ج.م / باقة</div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            باقة مخصصة لاستقبال استفسارات أولياء الأمور المؤكدة وترويج البرامج الموسمية.
          </p>
        </div>
      </section>

      {/* Manual Upgrade Submission Form */}
      {!readOnly && (
        <form
          onSubmit={handleSubmit}
          className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4"
        >
          <h3 className="text-base font-black text-on-surface">تقديم طلب ترقية وإرفاق مرجع التحويل</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">الباقة المطلوبة *</label>
              <select
                value={requestedTier}
                onChange={(e) => {
                  const val = e.target.value as "facility_pro" | "prepaid_leads";
                  setRequestedTier(val);
                  setAmountEgp(val === "facility_pro" ? "650" : "350");
                }}
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              >
                <option value="facility_pro">الباقة الاحترافية (650 ج.م)</option>
                <option value="prepaid_leads">رصيد الاستفسارات (350 ج.م)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">وسيلة التحويل *</label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as "instapay" | "vodafone_cash" | "bank_transfer")
                }
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              >
                <option value="instapay">إنستاباي (InstaPay)</option>
                <option value="vodafone_cash">فودافون كاش</option>
                <option value="bank_transfer">تحويل بنكي</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">رقم مرجع التحويل *</label>
              <input
                required
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="مثال: IPN-849201"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs font-mono outline-none border border-outline-variant focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">المبلغ المحوّل (ج.م) *</label>
              <input
                type="number"
                required
                min={1}
                value={amountEgp}
                onChange={(e) => setAmountEgp(e.target.value)}
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface">ملاحظات إضافية للمراجعة (اختياري)</label>
            <input
              value={noteAr}
              onChange={(e) => setNoteAr(e.target.value)}
              placeholder="اسم الحساب المحوّل منه أو تفاصيل التواصل"
              className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-fit px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-black disabled:opacity-60 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Icon name="receipt_long" size={16} />
            <span>{submitting ? "جاري الإرسال..." : "إرسال طلب الترقية للمراجعة ✓"}</span>
          </button>
        </form>
      )}

      {/* Requests History */}
      <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
        <h3 className="text-base font-black text-on-surface">سجل طلبات الترقية ({requests.length})</h3>

        {errorMsg && <ScreenErrorBanner messageAr={errorMsg} onRetry={loadPlanRequests} />}

        {loading ? (
          <ScreenLoadingSkeleton cards={2} label="جاري تحميل سجل طلبات الترقية..." />
        ) : requests.length === 0 ? (
          <ScreenEmptyState
            icon="workspace_premium"
            titleAr="لا توجد طلبات ترقية مسجلة بعد"
            descriptionAr="عند تقديم طلب ترقية وإدخال رقم مرجع التحويل أعلاه، سيظهر حالة مراجعته هنا."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {requests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-on-surface">
                      {TIER_LABELS[req.requestedTier] || req.requestedTier}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        req.status === "approved"
                          ? "bg-emerald-50 text-status-success"
                          : req.status === "rejected"
                            ? "bg-error-container text-on-error-container"
                            : "bg-amber-50 text-status-warning"
                      }`}
                    >
                      {req.status === "approved"
                        ? "تم الاعتماد ✓"
                        : req.status === "rejected"
                          ? "مرفوض"
                          : "قيد المراجعة"}
                    </span>
                  </div>
                  <div className="text-on-surface-variant">
                    مرجع: <span className="font-mono font-bold">{req.referenceNumber}</span> •{" "}
                    {req.amountEgp} ج.م • {req.createdAtIso.slice(0, 10)}
                  </div>
                  {req.reviewNoteAr && (
                    <div className="text-[11px] text-primary font-bold">ملاحظة الإدارة: {req.reviewNoteAr}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
