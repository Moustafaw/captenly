"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useCaptenly } from "@/context/CaptenlyContext";
import { Icon } from "@/components/Icon";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";
import { ScreenEmptyState } from "@/components/editorial/ScreenStatePrimitives";
import type { InstaPayReceipt, SessionLedger } from "@/types/captenly";

export default function HistorySettingsPage() {
  const {
    isAuthenticated,
    sessionLedgers,
    currentPersona,
    minorAthletes,
    activeStaffAssignment,
  } = useCaptenly();
  const [selectedReceipt, setSelectedReceipt] = useState<{
    ledger: SessionLedger;
    receipt: InstaPayReceipt;
  } | null>(null);

  if (!isAuthenticated) {
    const dashboardHref = activeStaffAssignment
    ? "/dashboard/facility"
    : currentPersona.role === "facility_manager"
    ? "/dashboard/facility"
    : currentPersona.role === "coach"
    ? "/dashboard/coach"
    : "/dashboard/athlete";

  return (
      <GuestAccountGateScreen
        titleAr="أرشيف الإيصالات والاشتراكات"
        descriptionAr="سجّل دخولك لعرض إيصالات باقاتك وسجل مدفوعاتك."
      />
    );
  }

  const visibleLedgers = activeStaffAssignment
    ? sessionLedgers.filter((l) => l.facilityId === activeStaffAssignment.facilityId)
    : currentPersona.role === "facility_manager"
    ? sessionLedgers.filter(
        (l) => !currentPersona.linkedFacilityId || l.facilityId === currentPersona.linkedFacilityId
      )
    : currentPersona.role === "coach"
    ? sessionLedgers.filter(
        (l) =>
          l.coachId === (currentPersona.linkedCoachId || currentPersona.id) ||
          l.coachNameAr === currentPersona.fullNameAr
      )
    : sessionLedgers.filter(
        (l) =>
          l.athleteId === currentPersona.id ||
          (currentPersona.memberCode &&
            l.memberCode?.toUpperCase() === currentPersona.memberCode.toUpperCase()) ||
          minorAthletes.some((m) => m.id === l.athleteId)
      );

  const dashboardHref = activeStaffAssignment
    ? "/dashboard/facility"
    : currentPersona.role === "facility_manager"
    ? "/dashboard/facility"
    : currentPersona.role === "coach"
    ? "/dashboard/coach"
    : "/dashboard/athlete";

  return (
    <div className="w-full max-w-4xl mx-auto px-4 md:px-6 pt-6 lg:pt-6 pb-12 flex flex-col gap-6" dir="rtl">
      {/* Breadcrumbs & Header */}
      <div className="flex flex-col gap-2">
        <nav className="flex items-center gap-1.5 text-micro-caption text-text-muted">
          <Link href="/dashboard/athlete/settings" className="hover:text-dark-slate transition-colors">
            الإعدادات
          </Link>
          <span>/</span>
          <span className="text-deep-olive font-bold">أرشيف الإيصالات والاشتراكات</span>
        </nav>

        <h1 className="font-cairo font-bold text-section-title text-dark-slate">
          أرشيف إيصالات الدفع والاشتراكات الموثقة
        </h1>
        <p className="text-body-compact text-text-muted">
          سجل الحوالات الرقمية (إنستاباي / فودافون كاش) لحفظ حقوق أولياء الأمور والأكاديميات
        </p>
      </div>

      {/* Receipts List */}
      <div className="space-y-4">
        {visibleLedgers.length === 0 ? (
          <ScreenEmptyState
            icon="receipt_long"
            titleAr="لا توجد دفاتر حصص أو إيصالات مسجلة على حسابك بعد"
            descriptionAr="شارك كود عضويتك مع الكابتن أو الأكاديمية لتفعيل باقتك وإصدار أرشيف الإيصالات تلقائياً."
            actionLabelAr="فتح دفتر الحصص وكود العضوية ←"
            actionHref="/dashboard/ledger"
          />
        ) : visibleLedgers.map((ledger) => {
          const hasReceipt = Boolean(ledger.receipts && ledger.receipts.length > 0);
          const receipt = hasReceipt ? ledger.receipts[0] : null;

          const dashboardHref = activeStaffAssignment
    ? "/dashboard/facility"
    : currentPersona.role === "facility_manager"
    ? "/dashboard/facility"
    : currentPersona.role === "coach"
    ? "/dashboard/coach"
    : "/dashboard/athlete";

  return (
            <div
              key={ledger.id}
              className="p-5 rounded-2xl bg-surface-card border border-border-hairline shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-card-title-sm text-dark-slate">
                    {ledger.packageTitleAr}
                  </span>
                  <span
                    className={`text-[11px] font-extrabold ${
                      ledger.status === "active"
                        ? "text-deep-olive"
                        : "text-text-muted"
                    }`}
                  >
                    {ledger.status === "active" ? "باقة جارية ✓" : "مكتملة"}
                  </span>
                </div>

                <p className="text-micro-caption text-text-muted">
                  المنشأة: {ledger.facilityNameAr} • المتدرب: {ledger.athleteNameAr} • ({ledger.completedSessions} من {ledger.totalSessions} حصة)
                </p>

                {hasReceipt && receipt ? (
                  <div className="flex items-center gap-3 pt-1 text-micro-caption text-deep-olive font-mono">
                    <span className="flex items-center gap-1 font-bold">
                      <Icon name="verified" className="text-[15px]" />
                      <span>كود العملية: {receipt.referenceNumber}</span>
                    </span>
                    <span>•</span>
                    <span>{receipt.channel}</span>
                    <span>•</span>
                    <span className="font-bold">{receipt.amountEgp} ج.م</span>
                  </div>
                ) : (
                  <span className="text-micro-caption text-amber-700 block">
                    لم يُرفع إيصال إلكتروني بعد (دفع نقدي بمقر النادي)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href={dashboardHref}
                  className="px-4 py-2 rounded-xl bg-canvas-alabaster hover:bg-lime-tint text-on-surface border border-outline-variant text-micro-caption font-bold transition-colors"
                >
                  استعراض الحصص
                </Link>
                {hasReceipt && receipt && (
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt({ ledger, receipt })}
                    className="px-4 py-2 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-micro-caption font-bold transition-colors cursor-pointer"
                  >
                    عرض الإيصال
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {selectedReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-deep-carbon/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="w-full max-w-md rounded-3xl bg-surface-card border border-border-hairline shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <div className="flex items-center gap-2">
                <Icon name="verified" className="text-[20px] text-deep-olive" />
                <h2 id="receipt-modal-title" className="font-bold text-card-title text-dark-slate">
                  إيصال دفع موثق
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                aria-label="إغلاق تفاصيل الإيصال"
                className="w-8 h-8 rounded-full bg-surface-snow text-text-muted hover:text-dark-slate flex items-center justify-center"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="rounded-2xl bg-surface-snow border border-border-hairline p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">الباقة:</span>
                <span className="font-bold text-dark-slate">{selectedReceipt.ledger.packageTitleAr}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">المنشأة:</span>
                <span className="font-bold text-dark-slate">{selectedReceipt.ledger.facilityNameAr}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">السبّاح:</span>
                <span className="font-bold text-dark-slate">{selectedReceipt.ledger.athleteNameAr}</span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-hairline">
                <span className="text-text-muted">المرجع:</span>
                <span className="font-mono font-bold text-deep-olive" dir="ltr">
                  {selectedReceipt.receipt.referenceNumber}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">المبلغ:</span>
                <span className="font-black text-dark-slate">{selectedReceipt.receipt.amountEgp} ج.م</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">القناة:</span>
                <span className="font-bold text-dark-slate">{selectedReceipt.receipt.channel}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">التاريخ:</span>
                <span className="font-bold text-dark-slate">{selectedReceipt.receipt.uploadedDateAr}</span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
