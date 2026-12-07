"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import {
  buildAcademySettlementSummary,
  evaluateLedgerGateStatus,
  getFacilityPoolDeskConfig,
  isSameLocalCalendarDay,
} from "@/lib/poolDeskPricing";
import { ScreenEmptyState } from "@/components/editorial/ScreenStatePrimitives";
import type {
  Facility,
  FacilityStaffRole,
  OfflineCheckinQueueItem,
  SessionLedger,
} from "@/types/captenly";

interface FacilityOpsAuditTabProps {
  facility: Facility;
  ledgers: SessionLedger[];
  offlineQueue: OfflineCheckinQueueItem[];
  staffRole?: FacilityStaffRole | null;
  onSyncOffline: () => number;
  onExceptionalCheckin: (ledgerId: string, noteAr: string) => void;
  onOpenGateKiosk?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}.${parts[1][0]}`;
  return name.trim().slice(0, 2) || "سب";
}

/**
 * Screen 2: غرفة عمليات اليوم وسجل الرقابة الميداني (Today's Ops & Audit Log).
 */
export function FacilityOpsAuditTab({
  facility,
  ledgers,
  offlineQueue,
  staffRole,
  onSyncOffline,
  onExceptionalCheckin,
}: FacilityOpsAuditTabProps) {
  const { activeStaffAssignment } = useCaptenly();
  const effectiveStaffRole = staffRole ?? activeStaffAssignment?.role ?? null;
  const isGeneralStaff = effectiveStaffRole === "general_staff";
  const poolConfig = getFacilityPoolDeskConfig(facility);
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [scannerFilter, setScannerFilter] = useState<"all" | "facility_gate" | "delegated_coach">("all");
  const [searchQ, setSearchQ] = useState("");
  const [sendingWaLedgerId, setSendingWaLedgerId] = useState<string | null>(null);
  const [waFeedbackByLedger, setWaFeedbackByLedger] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  const activeLedgers = useMemo(
    () => ledgers.filter((l) => l.status !== "completed" && !l.isCodeExpired),
    [ledgers]
  );

  // Build real today's check-in events across facility ledgers
  const todayEvents = useMemo(() => {
    const items: Array<{
      ledger: SessionLedger;
      checkin: SessionLedger["checkins"][number];
      tsMs: number;
    }> = [];
    for (const l of ledgers) {
      for (const c of l.checkins) {
        if (isSameLocalCalendarDay(c.scannedAtIso)) {
          items.push({
            ledger: l,
            checkin: c,
            tsMs: c.scannedAtIso ? new Date(c.scannedAtIso).getTime() : 0,
          });
        }
      }
    }
    return items.sort((a, b) => b.tsMs - a.tsMs);
  }, [ledgers]);

  const checkedInTodayLedgerIds = useMemo(
    () => new Set(todayEvents.map((e) => e.ledger.id)),
    [todayEvents]
  );

  const notCheckedInToday = useMemo(
    () => activeLedgers.filter((l) => !checkedInTodayLedgerIds.has(l.id)),
    [activeLedgers, checkedInTodayLedgerIds]
  );

  const todayWaterRevenueEgp = useMemo(() => {
    return todayEvents.reduce((sum, ev) => {
      if (ev.ledger.agreementTypeAtEnroll === "fixed_monthly") return sum;
      const unitRate =
        ev.ledger.pricingSnapshot?.waterFeePerSessionEgp ?? poolConfig.waterFeePerSessionEgp;
      return sum + Math.max(0, Number(unitRate || 0));
    }, 0);
  }, [todayEvents, poolConfig.waterFeePerSessionEgp]);

  const pendingOfflineCount = offlineQueue.filter((q) => !q.synced).length;
  const attendancePct = activeLedgers.length
    ? Math.min(100, Math.round((checkedInTodayLedgerIds.size / activeLedgers.length) * 100))
    : 0;

  const groupChoices = useMemo(() => {
    const set = new Set<string>();
    for (const l of ledgers) {
      if (l.linkedEntityNameAr) set.add(l.linkedEntityNameAr);
    }
    return Array.from(set);
  }, [ledgers]);

  const filteredEvents = useMemo(() => {
    return todayEvents.filter(({ ledger, checkin }) => {
      if (groupFilter === "direct" && ledger.linkedEntityNameAr) return false;
      if (groupFilter !== "all" && groupFilter !== "direct" && ledger.linkedEntityNameAr !== groupFilter) {
        return false;
      }
      if (scannerFilter === "facility_gate" && checkin.scannedByRole === "delegated_coach") {
        return false;
      }
      if (scannerFilter === "delegated_coach" && checkin.scannedByRole !== "delegated_coach") {
        return false;
      }
      if (searchQ.trim()) {
        const q = searchQ.trim().toLowerCase();
        const hay = `${ledger.athleteNameAr} ${ledger.subscriptionCode || ledger.ledgerCode} ${checkin.scannedByNameAr || checkin.verifiedByAr} ${ledger.linkedEntityNameAr || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [todayEvents, groupFilter, scannerFilter, searchQ]);

  const complianceRows = useMemo(
    () => buildAcademySettlementSummary(facility, ledgers),
    [facility, ledgers]
  );

  // Real 7-day check-in activity series computed strictly from ledgers check-ins
  const weeklyCheckins = useMemo(() => {
    const today = new Date();
    const days: Array<{ key: string; labelAr: string; count: number }> = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      const key = `${y}-${m}-${day}`;
      const labelAr =
        offset === 0
          ? "اليوم"
          : d.toLocaleDateString("ar-EG", { weekday: "short" });
      days.push({ key, labelAr, count: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const l of ledgers) {
      for (const c of l.checkins) {
        if (!c.scannedAtIso) continue;
        const dt = new Date(c.scannedAtIso);
        if (Number.isNaN(dt.getTime())) continue;
        const k = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
          dt.getDate()
        ).padStart(2, "0")}`;
        const bucket = dayMap.get(k);
        if (bucket) bucket.count += 1;
      }
    }
    const maxCount = Math.max(1, ...days.map((d) => d.count));
    const total7d = days.reduce((s, d) => s + d.count, 0);
    return { days, maxCount, total7d };
  }, [ledgers]);

  const sendWhatsappAbsentReminder = (ledger: SessionLedger) => {
    const remaining = Math.max(0, ledger.totalSessions - ledger.completedSessions);
    const msg = `مرحباً ولي أمر السبّاح (${ledger.athleteNameAr}) — تذكير ودي من ${facility.nameAr}: لم يتم تسجيل حضور حصة اليوم حتى الآن. الرصيد المتبقي: ${remaining} من ${ledger.totalSessions} حصص.`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  };

  const dispatchServerAbsentReminder = async (ledger: SessionLedger) => {
    setSendingWaLedgerId(ledger.id);
    try {
      const res = await fetch("/api/notifications/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_absence_alert",
          ledgerId: ledger.id,
        }),
      });
      const data = await res.json().catch(() => null);
      setWaFeedbackByLedger((prev) => ({
        ...prev,
        [ledger.id]: {
          ok: Boolean(res.ok && data?.ok),
          text:
            data?.messageAr ||
            (res.ok
              ? "تم توثيق تنبيه الغياب بالنظام."
              : "تعذر إرسال تنبيه الخادم — يمكنك استخدام زر واتساب اليدوي."),
        },
      }));
    } catch {
      setWaFeedbackByLedger((prev) => ({
        ...prev,
        [ledger.id]: {
          ok: false,
          text: "تعذر الاتصال بالخادم — يمكنك استخدام واتساب اليدوي.",
        },
      }));
    } finally {
      setSendingWaLedgerId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* 4 Visual KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-surface-card p-4 sm:p-5 border border-outline-variant shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold text-on-surface-variant">حضر ونزل المية اليوم</span>
            <div className="text-2xl sm:text-3xl font-black text-on-surface mt-1 tabular-nums">
              {checkedInTodayLedgerIds.size}{" "}
              <span className="text-xs font-bold text-on-surface-variant">سبّاح</span>
            </div>
            <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-primary bg-lime-tint px-2 py-0.5 rounded-full">
              {attendancePct}% من النشطين
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-lime-tint text-primary flex items-center justify-center shrink-0">
            <Icon name="pool" className="text-[24px]" />
          </div>
        </div>

        <div className="rounded-2xl bg-surface-card p-4 sm:p-5 border border-outline-variant shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold text-on-surface-variant">لم يسجلوا حضور اليوم</span>
            <div className="text-2xl sm:text-3xl font-black text-status-warning mt-1 tabular-nums">
              {notCheckedInToday.length}{" "}
              <span className="text-xs font-bold text-on-surface-variant">سبّاح</span>
            </div>
            <span className="inline-block mt-1 text-[10px] font-bold text-status-warning bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
              من أصل {activeLedgers.length} اشتراك ساري
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-status-warning flex items-center justify-center shrink-0">
            <Icon name="schedule" className="text-[24px]" />
          </div>
        </div>

        <div className="rounded-2xl bg-surface-card p-4 sm:p-5 border border-outline-variant shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold text-on-surface-variant">حساب المية المحقق اليوم</span>
            <div className="text-2xl sm:text-3xl font-black text-primary mt-1 tabular-nums">
              {todayWaterRevenueEgp.toLocaleString("en-US")}{" "}
              <span className="text-xs font-bold">ج.م</span>
            </div>
            <span className="inline-block mt-1 text-[10px] font-bold text-on-surface-variant bg-canvas-alabaster px-2 py-0.5 rounded-full border border-outline-variant">
              {todayEvents.length > 0 ? (
                (() => {
                  const perSessionCount = todayEvents.filter(
                    (ev) => ev.ledger.agreementTypeAtEnroll !== "fixed_monthly"
                  ).length;
                  const avgPerSession =
                    perSessionCount > 0 ? Math.round(todayWaterRevenueEgp / perSessionCount) : 0;
                  return perSessionCount > 0
                    ? `${todayEvents.length} جلسات — متوسط ${avgPerSession} ج.م`
                    : `${todayEvents.length} جلسات باشتراك شهري ثابت`;
                })()
              ) : poolConfig.waterFeePerSessionEgp > 0 ? (
                `0 جلسات اليوم — السعر الافتراضي ${poolConfig.waterFeePerSessionEgp} ج.م`
              ) : (
                "حدّد سعر المية في الإعدادات"
              )}
            </span>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-lime-tint text-primary flex items-center justify-center shrink-0">
            <Icon name="payments" className="text-[24px]" />
          </div>
        </div>

        <div className="rounded-2xl bg-surface-card p-4 sm:p-5 border border-outline-variant shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold text-on-surface-variant">عمليات أوفلاين للمزامنة</span>
            <div className="text-2xl sm:text-3xl font-black text-on-surface mt-1 tabular-nums">
              {pendingOfflineCount}
            </div>
            {pendingOfflineCount > 0 ? (
              <button
                type="button"
                onClick={onSyncOffline}
                className="mt-1 px-2.5 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold hover:bg-tertiary"
              >
                مزامنة الآن ↻
              </button>
            ) : (
              <span className="inline-block mt-1 text-[10px] font-bold text-status-success bg-emerald-50 px-2 py-0.5 rounded-full">
                كل الحركات متزامنة ✓
              </span>
            )}
          </div>
          <div className="w-12 h-12 rounded-2xl bg-canvas-alabaster text-primary flex items-center justify-center shrink-0 border border-outline-variant">
            <Icon name="cloud_done" className="text-[24px]" />
          </div>
        </div>
      </div>

      {/* Real 7-Day Check-In Activity Chart (computed strictly from real ledger checkins) */}
      <section className="rounded-3xl bg-surface-card p-5 border border-outline-variant shadow-sm flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="font-bold text-sm text-on-surface">نشاط الحضور خلال آخر 7 أيام</h3>
            <p className="text-[11px] text-on-surface-variant mt-0.5">
              محسوب مباشرة من عمليات مسح الباركود والخصم الفعلي داخل المنشأة ({weeklyCheckins.total7d} عملية)
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-lime-tint text-primary text-[11px] font-bold">
            آخر 7 أيام
          </span>
        </div>

        {weeklyCheckins.total7d === 0 ? (
          <div className="rounded-2xl bg-canvas-alabaster border border-dashed border-outline-variant p-4 text-center text-xs text-on-surface-variant">
            لم تُسجّل عمليات حضور خلال الأيام السبعة الماضية بعد — سيظهر الرسم البياني تلقائياً مع أول عملية مسح QR.
          </div>
        ) : (
          <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
            {weeklyCheckins.days.map((d) => {
              const barPct = d.count === 0 ? 6 : Math.max(16, Math.round((d.count / weeklyCheckins.maxCount) * 100));
              return (
                <div key={d.key} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-black text-on-surface tabular-nums">
                    {d.count}
                  </span>
                  <div className="w-full max-w-[34px] flex-1 flex items-end bg-canvas-alabaster rounded-lg overflow-hidden p-0.5 border border-outline-variant">
                    <div
                      className={`w-full rounded-md transition-all ${
                        d.count > 0 ? "bg-primary" : "bg-surface-container"
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-on-surface-variant truncate max-w-full">
                    {d.labelAr}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Filter Toolbar */}
      <div className="rounded-2xl bg-surface-card p-4 border border-outline-variant shadow-sm flex flex-col gap-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center bg-canvas-alabaster rounded-full px-3.5 py-2 border border-outline-variant flex-1 max-w-md">
            <Icon name="search" className="text-on-surface-variant text-[17px] ml-2 shrink-0" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="ابحث باسم السباح، كود SUB-XXXX، أو القائم بالمسح..."
              className="w-full bg-transparent text-xs outline-none text-on-surface"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scannerFilter}
              onChange={(e) => setScannerFilter(e.target.value as typeof scannerFilter)}
              className="rounded-full bg-canvas-alabaster border border-outline-variant px-3.5 py-2 text-xs font-bold text-on-surface outline-none"
            >
              <option value="all">كل جهات المسح</option>
              <option value="facility_gate">مسح بوابة المنشأة فقط</option>
              <option value="delegated_coach">مسح كابتن مفوّض فقط</option>
            </select>
            <Link
              href="/dashboard/facility/gate"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold shadow-sm transition-colors"
            >
              <Icon name="qr_code_scanner" className="text-[16px]" />
              <span>فتح كشك البوابة المباشر</span>
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <button
            type="button"
            onClick={() => setGroupFilter("all")}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
              groupFilter === "all"
                ? "bg-primary text-on-primary"
                : "bg-canvas-alabaster text-on-surface-variant border border-outline-variant hover:bg-lime-tint"
            }`}
          >
            الكل ({todayEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setGroupFilter("direct")}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
              groupFilter === "direct"
                ? "bg-primary text-on-primary"
                : "bg-canvas-alabaster text-on-surface-variant border border-outline-variant hover:bg-lime-tint"
            }`}
          >
            مدارس النادي المباشرة
          </button>
          {groupChoices.map((gName) => (
            <button
              key={gName}
              type="button"
              onClick={() => setGroupFilter(gName)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                groupFilter === gName
                  ? "bg-primary text-on-primary"
                  : "bg-canvas-alabaster text-on-surface-variant border border-outline-variant hover:bg-lime-tint"
              }`}
            >
              {gName}
            </button>
          ))}
        </div>
      </div>

      {/* Main 12-Col Split: Audit Log Table + Absent & Compliance Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Right 8 Cols: Live Attendance & Audit Log */}
        <section className="lg:col-span-8 bg-surface-card rounded-3xl p-5 sm:p-6 border border-outline-variant shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-bold text-base text-on-surface flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>سجل الحضور والرقابة اللحظي ({filteredEvents.length})</span>
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                يوثّق كل نزول للمسبح بالوقت الفعلي واسم المسؤول الذي نفّذ المسح (بوابة المنشأة أو كابتن مفوّض).
              </p>
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <ScreenEmptyState
              icon="qr_code_2"
              titleAr="لم تُسجّل عمليات مسح حضور لليوم بعد"
              descriptionAr="بمجرد مسح باركود أي سبّاح من كشك البوابة أو لوحة المشتركين، يظهر اسمه ووقت المسح ومن نفّذه هنا فوراً."
              actionLabelAr="فتح كشك البوابة QR"
              actionHref="/dashboard/facility/gate"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[640px]">
                <thead>
                  <tr className="border-b border-outline-variant text-[11px] font-extrabold text-on-surface-variant">
                    <th className="pb-3 pr-2">السبّاح والكود</th>
                    <th className="pb-3">الجهة / المسار</th>
                    <th className="pb-3">وقت النزول</th>
                    <th className="pb-3">القائم بالمسح (الرقابة)</th>
                    <th className="pb-3">الرصيد</th>
                    <th className="pb-3 pl-2">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-xs">
                  {filteredEvents.map(({ ledger, checkin }) => {
                    const pct = Math.min(
                      100,
                      Math.round((ledger.completedSessions / ledger.totalSessions) * 100)
                    );
                    const isCoachScan = checkin.scannedByRole === "delegated_coach";
                    return (
                      <tr key={`${ledger.id}-${checkin.sessionNumber}`} className="hover:bg-canvas-alabaster">
                        <td className="py-3 pr-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-full bg-lime-tint border border-primary/20 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                              {getInitials(ledger.athleteNameAr)}
                            </div>
                            <div>
                              <Link
                                href={`/dashboard/ledger?id=${ledger.id}`}
                                className="font-bold text-on-surface hover:text-primary"
                              >
                                {ledger.athleteNameAr}
                              </Link>
                              <div className="font-mono text-[10px] text-on-surface-variant">
                                {ledger.subscriptionCode || ledger.ledgerCode}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3">
                          <div className="font-bold text-on-surface">
                            {ledger.linkedEntityNameAr || ledger.trackLabelAr || "مدارس النادي"}
                          </div>
                          <div className="text-[10px] text-on-surface-variant">{ledger.coachNameAr}</div>
                        </td>
                        <td className="py-3 font-bold text-on-surface">
                          {checkin.scannedAtIso
                            ? new Date(checkin.scannedAtIso).toLocaleTimeString("ar-EG", {
                                hour: "numeric",
                                minute: "2-digit",
                              })
                            : checkin.dateAr}
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              isCoachScan
                                ? "bg-sky-50 text-sky-800 border border-sky-200"
                                : "bg-lime-tint text-primary border border-primary/20"
                            }`}
                          >
                            <Icon
                              name={isCoachScan ? "sports" : "qr_code_scanner"}
                              className="text-[13px]"
                            />
                            <span>
                              {checkin.scannedByNameAr || checkin.verifiedByAr}
                              {isCoachScan ? " (كابتن مفوّض)" : " (بوابة المنشأة)"}
                            </span>
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="flex flex-col gap-1 min-w-[78px]">
                            <span className="text-[11px] font-extrabold text-on-surface">
                              حصة {checkin.sessionNumber}/{ledger.totalSessions}
                            </span>
                            <div className="h-1.5 w-full rounded-full bg-surface-container overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pl-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              checkin.wasOffline
                                ? "bg-amber-50 text-status-warning border border-amber-200"
                                : "bg-emerald-50 text-status-success border border-emerald-200"
                            }`}
                          >
                            {checkin.wasOffline ? "أوفلاين" : "أونلاين ✓"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Left 4 Cols: Not Checked In Yet + Academy Commitment Radar */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Absent / Not Checked In Today */}
          <section className="bg-surface-card rounded-3xl p-5 border border-outline-variant shadow-sm flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-on-surface flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>لم يسجلوا بعد اليوم ({notCheckedInToday.length})</span>
              </h3>
            </div>

            {notCheckedInToday.length === 0 ? (
              <div className="rounded-xl bg-canvas-alabaster p-4 text-center text-xs text-on-surface-variant">
                كل المشتركين النشطين مسجل حضورهم أو لا توجد اشتراكات نشطة حالياً.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {notCheckedInToday.slice(0, 6).map((l) => {
                  const gateStat = evaluateLedgerGateStatus(l);
                  const waStatus = waFeedbackByLedger[l.id];
                  const waBusy = sendingWaLedgerId === l.id;
                  return (
                    <div
                      key={l.id}
                      className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-surface-card border border-outline-variant text-on-surface font-bold text-[11px] flex items-center justify-center shrink-0">
                            {getInitials(l.athleteNameAr)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-on-surface truncate">
                              {l.athleteNameAr}
                            </div>
                            <div className="text-[10px] text-on-surface-variant truncate">
                              {l.linkedEntityNameAr || l.trackLabelAr || "النادي"} • متبقي{" "}
                              {gateStat.remainingSessions}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={waBusy}
                            onClick={() => void dispatchServerAbsentReminder(l)}
                            title="إرسال تنبيه داخل المنصة للمشترك"
                            className="px-2 py-1.5 rounded-xl bg-primary hover:bg-tertiary disabled:opacity-60 text-on-primary text-[10px] font-bold"
                          >
                            {waBusy ? "..." : "تنبيه"}
                          </button>
                          <button
                            type="button"
                            onClick={() => sendWhatsappAbsentReminder(l)}
                            title="تنبيه يدوي عبر واتساب"
                            className="w-8 h-8 rounded-xl bg-emerald-50 text-status-success border border-emerald-200 flex items-center justify-center hover:bg-emerald-100"
                          >
                            <Icon name="chat" className="text-[15px]" />
                          </button>
                          {!isGeneralStaff ? (
                            <button
                              type="button"
                              onClick={() =>
                                onExceptionalCheckin(l.id, "تسجيل حضور استثنائي من غرفة العمليات")
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-surface-card hover:bg-lime-tint text-primary border border-primary/25 text-[10px] font-bold"
                            >
                              تحضير
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              aria-disabled="true"
                              title="التحضير الاستثنائي (تجاوز حد الـ 3 ساعات) متاح للمالك أو مسؤول الاشتراكات فقط"
                              className="px-2.5 py-1.5 rounded-xl bg-surface-container text-on-surface-variant border border-outline-variant text-[10px] font-bold cursor-not-allowed"
                            >
                              تحضير مقيّد
                            </button>
                          )}
                        </div>
                      </div>
                      {waStatus && (
                        <div
                          className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${
                            waStatus.ok
                              ? "bg-emerald-50 text-status-success border border-emerald-200"
                              : "bg-amber-50 text-status-warning border border-amber-200"
                          }`}
                        >
                          {waStatus.text}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Academy & Coach Commitment Radar */}
          <section className="bg-surface-card rounded-3xl p-5 border border-outline-variant shadow-sm flex flex-col gap-3.5">
            <div>
              <h3 className="font-bold text-sm text-on-surface">رادار التزام الأكاديميات والمدارس</h3>
              <p className="text-[11px] text-on-surface-variant mt-0.5">
                نسبة تسجيل حضور المشتركين بالـ QR لكل جهة اليوم
              </p>
            </div>

            <div className="flex flex-col gap-3">
              {complianceRows.map((row) => (
                <div key={row.entityId} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-on-surface truncate">{row.displayNameAr}</span>
                    <span
                      className={`font-extrabold text-[11px] ${
                        row.compliancePct >= 80
                          ? "text-primary"
                          : row.compliancePct > 0
                          ? "text-status-warning"
                          : "text-on-surface-variant"
                      }`}
                    >
                      {row.compliancePct}% ({row.swimmersCount})
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        row.compliancePct >= 80
                          ? "bg-primary"
                          : row.compliancePct > 0
                          ? "bg-amber-500"
                          : "bg-outline-variant"
                      }`}
                      style={{ width: `${Math.max(4, row.compliancePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
