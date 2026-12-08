"use client";

import React, { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { ScreenEmptyState } from "@/components/editorial/ScreenStatePrimitives";
import { buildAcademySettlementSummary, getFacilityPoolDeskConfig } from "@/lib/poolDeskPricing";
import type { Facility, SessionLedger } from "@/types/captenly";

interface FacilityReportsTabProps {
  facility: Facility;
  ledgers: SessionLedger[];
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? "");
  if (raw.includes('"') || raw.includes(",") || raw.includes("\n")) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * F09: التقارير المالية والتشغيلية وتصدير CSV بالبيانات الفعلية من سجلات المنشأة.
 */
export function FacilityReportsTab({ facility, ledgers }: FacilityReportsTabProps) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const poolConfig = getFacilityPoolDeskConfig(facility);

  const reportMetrics = useMemo(() => {
    let confirmedEgp = 0;
    let pendingEgp = 0;
    let checkinsInRange = 0;
    let totalCheckinsAll = 0;

    for (const l of ledgers) {
      for (const r of l.receipts || []) {
        const amt = Math.max(0, Number(r.amountEgp || 0));
        if (r.confirmedByProvider) confirmedEgp += amt;
        else pendingEgp += amt;
      }

      for (const c of l.checkins || []) {
        totalCheckinsAll += 1;
        const isoDay = c.scannedAtIso ? c.scannedAtIso.slice(0, 10) : "";
        const afterFrom = !fromDate || (isoDay && isoDay >= fromDate);
        const beforeTo = !toDate || (isoDay && isoDay <= toDate);
        if (afterFrom && beforeTo) checkinsInRange += 1;
      }
    }

    const activeLedgers = ledgers.filter((l) => l.status !== "completed").length;
    const estimatedWaterDue = checkinsInRange * Math.max(0, poolConfig.waterFeePerSessionEgp || 0);

    return {
      confirmedEgp,
      pendingEgp,
      checkinsInRange,
      totalCheckinsAll,
      activeLedgers,
      estimatedWaterDue,
    };
  }, [ledgers, fromDate, toDate, poolConfig.waterFeePerSessionEgp]);

  const settlementRows = useMemo(
    () => buildAcademySettlementSummary(facility, ledgers),
    [facility, ledgers]
  );

  const handleExportCsv = () => {
    if (ledgers.length === 0) return;

    const headers = [
      "رقم الدفتر",
      "كود الاشتراك",
      "اسم السباح",
      "كود العضوية",
      "الباقة",
      "المسار",
      "الحصص المكتملة",
      "إجمالي الحصص",
      "الحالة",
      "تاريخ البدء",
      "إيصال مؤكد (ج.م)",
      "إيصال بانتظار المراجعة (ج.م)",
    ];

    const rows = ledgers.map((l) => {
      const confirmed = (l.receipts || [])
        .filter((r) => r.confirmedByProvider)
        .reduce((s, r) => s + Number(r.amountEgp || 0), 0);
      const pending = (l.receipts || [])
        .filter((r) => !r.confirmedByProvider)
        .reduce((s, r) => s + Number(r.amountEgp || 0), 0);
      const statusAr =
        l.isFrozen
          ? "مجمد"
          : l.status === "completed"
            ? "مكتمل"
            : l.status === "renewal_due"
              ? "يحتاج تجديد"
              : "نشط";
      return [
        l.ledgerCode,
        l.subscriptionCode || l.ledgerCode,
        l.athleteNameAr,
        l.memberCode || "",
        l.packageTitleAr,
        l.trackLabelAr || l.trackType || "عام",
        l.completedSessions,
        l.totalSessions,
        statusAr,
        l.startedDateAr,
        confirmed,
        pending,
      ].map(escapeCsvCell);
    });

    const csvContent = "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `captenly-${facility.slug || "facility"}-report-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header + Date Filter + CSV Export */}
      <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-on-surface">التقارير المالية والتشغيلية</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              إحصائيات مستخرجة بالكامل من دفاتر الحصص وإيصالات الدفع الفعلية المسجلة للمنشأة.
            </p>
          </div>

          <button
            type="button"
            disabled={ledgers.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-black disabled:opacity-50 transition-colors cursor-pointer w-fit"
          >
            <Icon name="download" size={16} />
            <span>تصدير التقرير بصيغة CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-border-hairline text-xs">
          <div className="flex flex-col gap-1">
            <label className="font-bold text-on-surface-variant">من تاريخ (للحضور)</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2 border border-outline-variant text-xs outline-none focus:border-primary"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-bold text-on-surface-variant">إلى تاريخ (للحضور)</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-xl bg-canvas-alabaster px-3 py-2 border border-outline-variant text-xs outline-none focus:border-primary"
            />
          </div>
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate("");
                setToDate("");
              }}
              className="px-3 py-2 rounded-xl bg-canvas-alabaster border border-outline-variant text-xs font-bold text-primary hover:border-primary cursor-pointer"
            >
              إعادة ضبط الفترة
            </button>
          )}
        </div>
      </section>

      {ledgers.length === 0 ? (
        <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant">
          <ScreenEmptyState
            icon="bar_chart"
            titleAr="لا توجد دفاتر أو إيصالات لتوليد التقرير بعد"
            descriptionAr="بمجرد تفعيل اشتراك سباح أو تسجيل حضور بالبوابة، ستظهر الأرقام الفعلية وتقارير التحصيل هنا تلقائياً."
          />
        </section>
      ) : (
        <>
          {/* Real KPI Grid */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
              <span className="text-xs text-on-surface-variant">الإيصالات المؤكدة</span>
              <div className="text-xl sm:text-2xl font-black text-status-success mt-1 tabular-nums">
                {reportMetrics.confirmedEgp} ج.م
              </div>
            </div>
            <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
              <span className="text-xs text-on-surface-variant">إيصالات بانتظار الاعتماد</span>
              <div className="text-xl sm:text-2xl font-black text-status-warning mt-1 tabular-nums">
                {reportMetrics.pendingEgp} ج.م
              </div>
            </div>
            <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
              <span className="text-xs text-on-surface-variant">
                الحصص المنفذة {fromDate || toDate ? "(بالفترة)" : "(الإجمالي)"}
              </span>
              <div className="text-xl sm:text-2xl font-black text-primary mt-1 tabular-nums">
                {reportMetrics.checkinsInRange} حصة
              </div>
            </div>
            <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
              <span className="text-xs text-on-surface-variant">تقدير حق المية للحصص</span>
              <div className="text-xl sm:text-2xl font-black text-on-surface mt-1 tabular-nums">
                {reportMetrics.estimatedWaterDue} ج.م
              </div>
            </div>
          </section>

          {/* Academy Settlement Breakdown */}
          <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
            <h3 className="text-base font-black text-on-surface">
              ملخص التسويات حسب الأكاديمية والمسار ({settlementRows.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[620px] text-xs">
                <thead>
                  <tr className="border-b border-outline-variant text-[11px] font-extrabold text-on-surface-variant">
                    <th className="pb-2.5 pr-2">الجهة / المسار</th>
                    <th className="pb-2.5">نوع الاتفاق</th>
                    <th className="pb-2.5">المشتركون</th>
                    <th className="pb-2.5">حصص منفذة</th>
                    <th className="pb-2.5">المستحق</th>
                    <th className="pb-2.5">المحصّل</th>
                    <th className="pb-2.5 pl-2">المتبقي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {settlementRows.map((row) => (
                    <tr key={row.entityId} className="hover:bg-canvas-alabaster">
                      <td className="py-2.5 pr-2 font-black text-on-surface">{row.displayNameAr}</td>
                      <td className="py-2.5 text-on-surface-variant">
                        {row.agreementType === "fixed_monthly" ? "إيجار شهري ثابت" : "حق مية لكل حصة"}
                      </td>
                      <td className="py-2.5 font-bold tabular-nums">{row.swimmersCount}</td>
                      <td className="py-2.5 font-bold tabular-nums">{row.completedSessionsCount}</td>
                      <td className="py-2.5 font-bold tabular-nums">{row.dueAmountEgp} ج.م</td>
                      <td className="py-2.5 font-bold text-status-success tabular-nums">
                        {row.collectedAmountEgp} ج.م
                      </td>
                      <td className="py-2.5 pl-2 font-bold text-primary tabular-nums">
                        {row.remainingAmountEgp} ج.م
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
