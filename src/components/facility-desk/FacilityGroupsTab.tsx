"use client";

import React, { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { ScreenEmptyState } from "@/components/editorial/ScreenStatePrimitives";
import { getFacilityPoolDeskConfig } from "@/lib/poolDeskPricing";
import type {
  Facility,
  FacilityPoolDeskConfig,
  FacilityTrainingGroup,
  SessionLedger,
} from "@/types/captenly";

const TRACK_LABELS: Record<FacilityTrainingGroup["trackType"], string> = {
  school: "مدارس السباحة",
  buds: "البراعم والتأسيس",
  prep: "التجهيزي والمهارات",
  team: "الفرق والبطولات",
  ladies: "مواعيد السيدات",
};

interface FacilityGroupsTabProps {
  facility: Facility;
  ledgers: SessionLedger[];
  readOnly?: boolean;
  onSavePoolDeskConfig: (patch: Partial<FacilityPoolDeskConfig>) => { ok: boolean; messageAr: string };
  onFeedback: (fb: { ok: boolean; msg: string }) => void;
}

/**
 * F04: إدارة مجموعات وحارات التدريب المرتبطة بمسارات المنشأة الحقيقية.
 */
export function FacilityGroupsTab({
  facility,
  ledgers,
  readOnly = false,
  onSavePoolDeskConfig,
  onFeedback,
}: FacilityGroupsTabProps) {
  const poolConfig = getFacilityPoolDeskConfig(facility);
  const groups = useMemo(
    () => (Array.isArray(poolConfig.trainingGroups) ? poolConfig.trainingGroups : []),
    [poolConfig.trainingGroups]
  );

  const [nameAr, setNameAr] = useState("");
  const [trackType, setTrackType] = useState<FacilityTrainingGroup["trackType"]>("school");
  const [coachNameAr, setCoachNameAr] = useState("");
  const [daysAr, setDaysAr] = useState("");
  const [timeSlotAr, setTimeSlotAr] = useState("");
  const [maxCapacity, setMaxCapacity] = useState("12");
  const [notesAr, setNotesAr] = useState("");

  const activeSwimmersByTrack = useMemo(() => {
    const map: Record<string, number> = {
      school: 0,
      buds: 0,
      prep: 0,
      team: 0,
      ladies: 0,
    };
    for (const l of ledgers) {
      if (l.status === "completed") continue;
      const t = l.trackType || "school";
      map[t] = (map[t] || 0) + 1;
    }
    return map;
  }, [ledgers]);

  const activeGroupsCount = groups.filter((g) => g.isActive).length;
  const totalCapacity = groups
    .filter((g) => g.isActive)
    .reduce((sum, g) => sum + Math.max(0, Number(g.maxCapacity || 0)), 0);
  const activeLedgersCount = ledgers.filter((l) => l.status !== "completed").length;

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const cleanName = nameAr.trim();
    const cleanDays = daysAr.trim();
    const cleanTime = timeSlotAr.trim();
    const parsedCap = Math.max(1, Math.min(200, Math.round(Number(maxCapacity || 12))));
    if (!cleanName || !cleanDays || !cleanTime) {
      onFeedback({
        ok: false,
        msg: "يرجى إدخال اسم المجموعة والأيام والموعد قبل الحفظ.",
      });
      return;
    }

    const newGroup: FacilityTrainingGroup = {
      id: `grp-${Date.now()}`,
      nameAr: cleanName,
      trackType,
      ...(coachNameAr.trim() ? { coachNameAr: coachNameAr.trim() } : {}),
      daysAr: cleanDays,
      timeSlotAr: cleanTime,
      maxCapacity: parsedCap,
      ...(notesAr.trim() ? { notesAr: notesAr.trim() } : {}),
      isActive: true,
      createdAtIso: new Date().toISOString(),
    };

    const res = onSavePoolDeskConfig({ trainingGroups: [newGroup, ...groups] });
    onFeedback({
      ok: res.ok,
      msg: res.ok ? `تمت إضافة مجموعة «${cleanName}» بنجاح ✓` : res.messageAr,
    });
    if (res.ok) {
      setNameAr("");
      setCoachNameAr("");
      setDaysAr("");
      setTimeSlotAr("");
      setMaxCapacity("12");
      setNotesAr("");
    }
  };

  const handleToggleGroup = (groupId: string) => {
    if (readOnly) return;
    const next = groups.map((g) => (g.id === groupId ? { ...g, isActive: !g.isActive } : g));
    const res = onSavePoolDeskConfig({ trainingGroups: next });
    onFeedback({
      ok: res.ok,
      msg: res.ok ? "تم تحديث حالة المجموعة التدريبية ✓" : res.messageAr,
    });
  };

  const handleDeleteGroup = (groupId: string) => {
    if (readOnly) return;
    const next = groups.filter((g) => g.id !== groupId);
    const res = onSavePoolDeskConfig({ trainingGroups: next });
    onFeedback({
      ok: res.ok,
      msg: res.ok ? "تم حذف المجموعة من جدول الحارات." : res.messageAr,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Real KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
          <span className="text-xs text-on-surface-variant">المجموعات النشطة</span>
          <div className="text-2xl font-black text-on-surface mt-1 tabular-nums">
            {activeGroupsCount}
            <span className="text-xs font-bold text-outline mr-1.5">من {groups.length}</span>
          </div>
        </div>
        <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
          <span className="text-xs text-on-surface-variant">إجمالي السعة الاستيعابية</span>
          <div className="text-2xl font-black text-primary mt-1 tabular-nums">
            {totalCapacity} سباح
          </div>
        </div>
        <div className="bg-surface-card rounded-2xl p-4 border border-outline-variant shadow-sm">
          <span className="text-xs text-on-surface-variant">الاشتراكات النشطة بالمنشأة</span>
          <div className="text-2xl font-black text-status-success mt-1 tabular-nums">
            {activeLedgersCount} اشتراك
          </div>
        </div>
      </section>

      {/* Add Training Group Form */}
      {!readOnly && (
        <form
          onSubmit={handleCreateGroup}
          className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4"
        >
          <div>
            <h2 className="text-lg font-black text-on-surface">إضافة مجموعة أو حارة تدريبية جديدة</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              نظم المواعيد حسب المسار (مدارس، براعم، تجهيزي، فرق، سيدات) والسعة القصوى للمسبح.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">اسم المجموعة *</label>
              <input
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: براعم الفترة المسائية — حارة 2"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">المسار التدريبي *</label>
              <select
                value={trackType}
                onChange={(e) => setTrackType(e.target.value as FacilityTrainingGroup["trackType"])}
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              >
                {Object.entries(TRACK_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">اسم الكابتن المسؤول (اختياري)</label>
              <input
                value={coachNameAr}
                onChange={(e) => setCoachNameAr(e.target.value)}
                placeholder="اسم الكابتن المشرف"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">الأيام الأسبوعية *</label>
              <input
                required
                value={daysAr}
                onChange={(e) => setDaysAr(e.target.value)}
                placeholder="السبت والاثنين والأربعاء"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">التوقيت *</label>
              <input
                required
                value={timeSlotAr}
                onChange={(e) => setTimeSlotAr(e.target.value)}
                placeholder="5:00 م – 6:00 م"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface">السعة القصوى (سباحين) *</label>
              <input
                type="number"
                min={1}
                max={200}
                required
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(e.target.value)}
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface">ملاحظات الحارة أو المستوى (اختياري)</label>
            <input
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="مثال: يشترط إجادة الطفو وحمل البورد"
              className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant focus:border-primary"
            />
          </div>

          <button
            type="submit"
            className="w-fit px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-black flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Icon name="add_circle" size={16} />
            <span>حفظ المجموعة في الجدول ✓</span>
          </button>
        </form>
      )}

      {/* Real Groups List */}
      <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-base font-black text-on-surface">
            جدول المجموعات والحارات المسجلة ({groups.length})
          </h3>
        </div>

        {groups.length === 0 ? (
          <ScreenEmptyState
            icon="lan"
            titleAr="لا توجد مجموعات أو حارات مسجلة بعد"
            descriptionAr="أضف أول مجموعة تدريبية من النموذج أعلاه لمتابعة التوزيع والالتزام في كل مسار."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {groups.map((grp) => {
              const trackActiveCount = activeSwimmersByTrack[grp.trackType] || 0;
              return (
                <div
                  key={grp.id}
                  className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-on-surface">{grp.nameAr}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            grp.isActive
                              ? "bg-lime-tint text-primary"
                              : "bg-surface-container-low text-outline"
                          }`}
                        >
                          {grp.isActive ? "نشطة" : "متوقفة"}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-primary mt-1">
                        {TRACK_LABELS[grp.trackType]} • {grp.daysAr} ({grp.timeSlotAr})
                      </div>
                      {grp.coachNameAr && (
                        <div className="text-[11px] text-on-surface-variant mt-0.5">
                          المشرف: {grp.coachNameAr}
                        </div>
                      )}
                      {grp.notesAr && (
                        <div className="text-[11px] text-outline mt-1">{grp.notesAr}</div>
                      )}
                    </div>

                    <div className="text-left shrink-0 bg-surface-card rounded-xl px-3 py-1.5 border border-outline-variant">
                      <div className="text-[10px] text-outline">السعة القصوى</div>
                      <div className="text-sm font-black text-on-surface tabular-nums">
                        {grp.maxCapacity} سباح
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-hairline text-[11px]">
                    <span className="text-on-surface-variant font-bold">
                      اشتراكات المسار النشطة بالمنشأة: {trackActiveCount}
                    </span>

                    {!readOnly && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleGroup(grp.id)}
                          className="px-3 py-1 rounded-full bg-surface-card border border-outline-variant text-on-surface font-bold hover:border-primary cursor-pointer"
                        >
                          {grp.isActive ? "إيقاف مؤقت" : "تنشيط"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(grp.id)}
                          className="px-2.5 py-1 rounded-full text-status-danger font-bold hover:bg-error-container cursor-pointer"
                        >
                          حذف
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
    </div>
  );
}
