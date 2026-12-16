"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { ProfileSocialPillsRow } from "@/components/editorial/AthleteProfileSocialEditor";
import { BioEditorModal } from "@/components/editorial/BioEditorModal";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";
import { RoleAccessDeniedScreen } from "@/components/auth/RoleAccessDeniedScreen";
import { FullScreenQrModal } from "@/components/qr/FullScreenQrModal";
import {
  ScreenEmptyState,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";
import { isMemberAccountRole } from "@/types/captenly";

function calcMobileImprovementPct(
  previousValue: number,
  currentValue: number,
  unitAr?: string
): number | null {
  if (!previousValue || previousValue <= 0) return null;
  const normalizedUnit = (unitAr || "").trim();
  const higherIsBetter = ["متر", "سم", "كجم", "نقطة", "مرة", "تكرار", "لفة"].some((u) =>
    normalizedUnit.includes(u)
  );
  const pct = higherIsBetter
    ? ((currentValue - previousValue) / previousValue) * 100
    : ((previousValue - currentValue) / previousValue) * 100;
  return Number(pct.toFixed(1));
}

export default function Phone2() {
  const router = useRouter();
  const {
    currentPersona,
    updateCurrentPersonaProfile,
    userLocation,
    isAuthenticated,
    storageHydrated,
    minorAthletes,
    addMinorAthlete,
    pbRecords,
    addNewPBRecord,
    getSkillEvaluationForAthlete,
    sessionLedgers,
    myStaffAssignments,
    activeStaffAssignment,
    switchToStaffMode,
    respondToStaffInvitation,
  } = useCaptenly();

  const canManageFamily = isMemberAccountRole(currentPersona.role);
  const isParentOnlyIntent = currentPersona.accountIntent === "parent_only";
  const [tab, setTab] = useState<"overview" | "ledgers" | "analytics" | "family">("overview");
  const [selectedAthleteId, setSelectedAthleteId] = useState<string>(() =>
    isParentOnlyIntent && minorAthletes.length > 0 ? minorAthletes[0].id : ""
  );
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [bioModalOpen, setBioModalOpen] = useState(false);

  const [childName, setChildName] = useState("");
  const [childAge, setChildAge] = useState("8");
  const [childLaw151Accepted, setChildLaw151Accepted] = useState(true);

  const [eventTitle, setEventTitle] = useState("");
  const [newVal, setNewVal] = useState("");
  const [prevVal, setPrevVal] = useState("");
  const [pbUnitAr, setPbUnitAr] = useState("ثانية");
  const [pbTargetAthleteId, setPbTargetAthleteId] = useState<string>("");

  const effectiveAthleteId = useMemo(() => {
    if (canManageFamily && selectedAthleteId && minorAthletes.some((m) => m.id === selectedAthleteId)) {
      return selectedAthleteId;
    }
    if (canManageFamily && isParentOnlyIntent && minorAthletes.length > 0 && selectedAthleteId !== "self") {
      return minorAthletes[0].id;
    }
    return currentPersona.id;
  }, [canManageFamily, selectedAthleteId, minorAthletes, currentPersona.id, isParentOnlyIntent]);

  const selectedAthleteName = useMemo(() => {
    if (effectiveAthleteId === currentPersona.id) return currentPersona.fullNameAr;
    return minorAthletes.find((m) => m.id === effectiveAthleteId)?.fullNameAr || currentPersona.fullNameAr;
  }, [effectiveAthleteId, currentPersona.id, currentPersona.fullNameAr, minorAthletes]);

  const myLedgers = sessionLedgers.filter((l) => {
    if (canManageFamily && selectedAthleteId && selectedAthleteId !== "self") {
      return l.athleteId === selectedAthleteId;
    }
    if (canManageFamily && selectedAthleteId === "self") {
      return (
        l.athleteId === currentPersona.id ||
        (Boolean(currentPersona.memberCode) &&
          l.memberCode?.toUpperCase() === currentPersona.memberCode?.toUpperCase())
      );
    }
    return (
      l.athleteId === currentPersona.id ||
      (currentPersona.memberCode &&
        l.memberCode?.toUpperCase() === currentPersona.memberCode.toUpperCase()) ||
      (canManageFamily && minorAthletes.some((m) => m.id === l.athleteId))
    );
  });

  const myPBs = useMemo(() => {
    if (canManageFamily && selectedAthleteId && selectedAthleteId !== "self") {
      return pbRecords.filter((p) => p.athleteId === effectiveAthleteId);
    }
    if (canManageFamily && selectedAthleteId === "self") {
      return pbRecords.filter((p) => p.athleteId === currentPersona.id);
    }
    return pbRecords.filter(
      (p) =>
        p.athleteId === currentPersona.id ||
        (canManageFamily && minorAthletes.some((m) => m.id === p.athleteId))
    );
  }, [pbRecords, currentPersona.id, canManageFamily, minorAthletes, selectedAthleteId, effectiveAthleteId]);

  const activeSkillEvaluation = useMemo(
    () => getSkillEvaluationForAthlete(effectiveAthleteId),
    [getSkillEvaluationForAthlete, effectiveAthleteId]
  );

  const hasSkillEvaluation = useMemo(
    () => activeSkillEvaluation.metrics.some((m) => m.score > 0),
    [activeSkillEvaluation]
  );

  const avgScore = useMemo(() => {
    if (!activeSkillEvaluation.metrics.length) return "0";
    const sum = activeSkillEvaluation.metrics.reduce((s, m) => s + m.score, 0);
    return (sum / activeSkillEvaluation.metrics.length).toFixed(1);
  }, [activeSkillEvaluation]);

  const primaryActiveLedger = useMemo(
    () =>
      myLedgers.find((l) => l.status === "active" || l.status === "renewal_due") ||
      myLedgers[0] ||
      null,
    [myLedgers]
  );

  if (!storageHydrated) {
    return (
      <div className="screen-root bg-canvas-alabaster min-h-screen px-margin pt-4 pb-24 flex flex-col gap-4" dir="rtl">
        <ScreenLoadingSkeleton cards={2} columnsClass="grid-cols-1" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen
        titleAr="ملفك الرياضي وجواز السفر المائي"
        descriptionAr="أنشئ حسابك أو سجّل دخولك في Captenly للحصول على كود عضوية فريد ومتابعة أرقامك القياسية."
      />
    );
  }

  if (currentPersona.role === "coach" || currentPersona.role === "facility_manager") {
    return (
      <RoleAccessDeniedScreen
        titleAr="لوحة السبّاح وولي الأمر"
        descriptionAr="هذه الصفحة مخصصة لحسابات السبّاحين وأولياء الأمور."
        fallbackHref={
          currentPersona.role === "facility_manager" ? "/dashboard/facility" : "/dashboard/coach"
        }
        fallbackLabelAr={
          currentPersona.role === "facility_manager" ? "الانتقال للوحة المنشأة" : "الانتقال للوحة الكابتن"
        }
      />
    );
  }

  const primaryRemaining = primaryActiveLedger
    ? Math.max(0, primaryActiveLedger.totalSessions - primaryActiveLedger.completedSessions)
    : 0;

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-on-surface min-h-screen px-margin pt-4 pb-24 flex flex-col gap-4" dir="rtl">
      {/* Answer-First Status Hero Card */}
      <section className="rounded-xl bg-primary text-on-primary p-4 flex flex-col gap-3 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-micro-caption text-on-primary/80">الوضع الحالي لاشتراكاتك</span>
            {primaryActiveLedger ? (
              <p className="font-card-title-sm text-on-primary mt-0.5">
                متبقي {primaryRemaining} من {primaryActiveLedger.totalSessions} حصة ·{" "}
                {primaryActiveLedger.facilityNameAr || primaryActiveLedger.coachNameAr}
              </p>
            ) : (
              <p className="font-card-title-sm text-on-primary mt-0.5">
                لا توجد باقات مفعلة بعد — كودك {currentPersona.memberCode || ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="px-3.5 py-2 rounded-full bg-surface-card text-primary font-badge-label text-xs shrink-0 inline-flex items-center gap-1"
          >
            <Icon name="qr_code_2" className="text-[15px]" />
            <span>شاشة QR</span>
          </button>
        </div>
      </section>

      {/* Profile Header Card */}
      <section className="rounded-xl bg-surface-card p-4 border border-outline-variant flex flex-col gap-3">
        <div className="flex items-start gap-3">
          {currentPersona.avatarUrl ? (
            <img
              src={currentPersona.avatarUrl}
              alt={currentPersona.fullNameAr}
              className="w-14 h-14 rounded-full object-cover border-2 border-primary shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-lime-tint text-primary flex items-center justify-center font-bold text-sm border border-primary/25 shrink-0">
              {currentPersona.fullNameAr?.slice(0, 2) || "سب"}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              {currentPersona.memberCode && (
                <span className="px-2 py-0.5 rounded-full bg-lime-tint text-primary font-mono text-[10px] font-bold">
                  {currentPersona.memberCode}
                </span>
              )}
              {currentPersona.city && (
                <span className="text-[10px] font-bold text-on-surface-variant">{currentPersona.city}</span>
              )}
            </div>
            <h1 className="font-card-title text-on-surface mt-0.5 leading-snug">
              {currentPersona.fullNameAr}
            </h1>
            {currentPersona.bioAr ? (
              <div className="flex items-start gap-1.5 flex-wrap mt-0.5">
                <p
                  onClick={() => setBioModalOpen(true)}
                  className="text-[11px] text-on-surface-variant line-clamp-2 cursor-pointer"
                >
                  {currentPersona.bioAr}
                </p>
                <button
                  type="button"
                  onClick={() => setBioModalOpen(true)}
                  className="text-[11px] text-primary font-bold hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                >
                  <Icon name="edit" className="text-[11px]" />
                  <span>تعديل</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setBioModalOpen(true)}
                className="text-[11px] text-primary font-bold mt-0.5 inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <Icon name="edit" className="text-[12px]" />
                <span>أضف نبذة تعريفية +</span>
              </button>
            )}
            <ProfileSocialPillsRow />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg bg-surface-container-low border border-border-hairline py-2 text-center">
            <div className="text-sm font-black text-primary tabular-nums">{myPBs.length}</div>
            <div className="text-[10px] font-bold text-on-surface-variant">أرقام PB</div>
          </div>
          <div className="rounded-lg bg-surface-container-low border border-border-hairline py-2 text-center">
            <div className="text-sm font-black text-primary tabular-nums">
              {hasSkillEvaluation ? `${avgScore}/5` : "—"}
            </div>
            <div className="text-[10px] font-bold text-on-surface-variant">المهارة</div>
          </div>
          <div className="rounded-lg bg-surface-container-low border border-border-hairline py-2 text-center">
            <div className="text-sm font-black text-primary tabular-nums">{myLedgers.length}</div>
            <div className="text-[10px] font-bold text-on-surface-variant">حصص QR</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Link
            href="/dashboard/ledger"
            className="py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold text-center transition-colors"
          >
            دفتر الحصص QR
          </Link>
          <Link
            href="/dashboard/athlete/settings"
            className="py-2.5 rounded-full bg-surface-container-low border border-outline-variant text-on-surface text-xs font-bold text-center hover:bg-lime-tint transition-colors"
          >
            الإعدادات والملف
          </Link>
        </div>
      </section>

      {/* Staff Role Account Switcher */}
      {myStaffAssignments.some((st) => st.invitationStatus !== "declined") && (
        <section className="rounded-xl bg-lime-tint border border-primary/25 p-4 flex flex-col gap-2.5">
          <div className="text-xs font-extrabold text-on-surface flex items-center gap-1.5">
            <Icon name="swap_horiz" className="text-[18px] text-primary" />
            <span>دعوات وصلاحيات العمل بالمنشأة</span>
          </div>
          {myStaffAssignments
            .filter((st) => st.invitationStatus !== "declined")
            .map((st) =>
              st.invitationStatus === "pending" ? (
                <div
                  key={st.id}
                  className="rounded-lg bg-surface-card p-3 border border-primary/20 flex flex-col gap-2"
                >
                  <div className="text-xs font-bold text-on-surface">
                    دعوة: {st.roleTitleAr} ({st.facilityNameAr})
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => respondToStaffInvitation(st.facilityId, st.id, "accepted")}
                      className="flex-1 py-2 rounded-full bg-primary text-on-primary text-xs font-bold"
                    >
                      قبول ✓
                    </button>
                    <button
                      type="button"
                      onClick={() => respondToStaffInvitation(st.facilityId, st.id, "declined")}
                      className="flex-1 py-2 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                    >
                      رفض ✕
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    switchToStaffMode(st.id);
                    router.push("/dashboard/facility");
                  }}
                  className={`w-full py-2.5 px-3 rounded-full text-xs font-bold ${
                    activeStaffAssignment?.id === st.id
                      ? "bg-tertiary text-on-primary"
                      : "bg-primary text-on-primary"
                  }`}
                >
                  تبديل إلى: {st.roleTitleAr} ({st.facilityNameAr}) ←
                </button>
              )
            )}
        </section>
      )}

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { key: "overview", label: "الكل" },
          { key: "ledgers", label: `حصصي QR (${myLedgers.length})` },
          { key: "analytics", label: "الأرقام والأداء" },
          ...(canManageFamily ? [{ key: "family", label: `الأبناء والأسرة (${minorAthletes.length})` }] : []),
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as typeof tab)}
            className={`px-4 py-2 rounded-full text-xs font-bold shrink-0 border transition-colors ${
              tab === item.key
                ? "bg-primary border-primary text-on-primary"
                : "bg-surface-card border-outline-variant text-on-surface-variant"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {(tab === "overview" || tab === "ledgers") && (
        <section className="bg-surface-card rounded-xl p-4 flex flex-col gap-3 border border-outline-variant">
          <div className="flex items-center justify-between">
            <span className="font-card-title-sm text-on-surface">دفاتر الحصص وأكواد الاشتراك</span>
            <Link
              href="/dashboard/ledger"
              className="px-3 py-1.5 rounded-full bg-primary text-on-primary text-[11px] font-bold"
            >
              الدفتر الكامل ←
            </Link>
          </div>
          {myLedgers.length > 0 ? (
            myLedgers.map((l) => {
              const isExpired = Boolean(
                l.isCodeExpired || l.status === "completed" || l.completedSessions >= l.totalSessions
              );
              return (
                <div
                  key={l.id}
                  className="rounded-lg bg-surface-container-low p-3.5 border border-border-hairline flex justify-between items-center gap-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-on-surface">{l.facilityNameAr}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold border ${
                          isExpired
                            ? "bg-error-container text-on-error-container border-error/25 line-through"
                            : "bg-lime-tint text-primary border-primary/20"
                        }`}
                      >
                        {l.subscriptionCode || l.ledgerCode}
                      </span>
                    </div>
                    <div className="text-[11px] text-on-surface-variant mt-0.5">{l.packageTitleAr}</div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-sm font-black text-primary tabular-nums">
                      {Math.max(0, l.totalSessions - l.completedSessions)} متبقية
                    </div>
                    <div className="text-[10px] text-on-surface-variant">من {l.totalSessions} حصة</div>
                  </div>
                </div>
              );
            })
          ) : (
            <ScreenEmptyState
              icon="qr_code_2"
              titleAr="مفيش دفاتر حصص على حسابك"
              descriptionAr={`شارك كود عضويتك (${currentPersona.memberCode || ""}) مع الأكاديمية أو الكابتن لتفعيل أول باقة.`}
              actionLabelAr="استكشف الأندية"
              actionHref="/explore"
            />
          )}
        </section>
      )}

      {(tab === "overview" || tab === "analytics") && (
        <>
          {canManageFamily && minorAthletes.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedAthleteId("");
                  setPbTargetAthleteId("");
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 border ${
                  !selectedAthleteId ? "bg-primary border-primary text-on-primary" : "bg-surface-card border-outline-variant text-on-surface"
                }`}
              >
                كل الأسرة
              </button>
              {!isParentOnlyIntent && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAthleteId("self");
                    setPbTargetAthleteId("self");
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 border ${
                    selectedAthleteId === "self"
                      ? "bg-primary border-primary text-on-primary"
                      : "bg-surface-card border-outline-variant text-on-surface"
                  }`}
                >
                  حسابي ({currentPersona.fullNameAr.split(" ")[0]})
                </button>
              )}
              {minorAthletes.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => {
                    setSelectedAthleteId(child.id);
                    setPbTargetAthleteId(child.id);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 border ${
                    selectedAthleteId === child.id
                      ? "bg-primary border-primary text-on-primary"
                      : "bg-surface-card border-outline-variant text-on-surface"
                  }`}
                >
                  {child.fullNameAr}
                </button>
              ))}
            </div>
          )}

          <section className="bg-surface-card rounded-xl p-4 border border-outline-variant flex flex-col gap-3">
            <h2 className="font-card-title text-on-surface">أرقامي القياسية (PB)</h2>
            {myPBs.length > 0 ? (
              <div className="flex flex-col gap-2">
                {myPBs.map((rec) => {
                  const pct = calcMobileImprovementPct(rec.previousValue, rec.currentValue, rec.unitAr);
                  return (
                    <div key={rec.id} className="rounded-lg bg-surface-container-low border border-border-hairline p-3 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-xs text-on-surface">{rec.eventTitleAr}</div>
                        <div className="text-[10px] text-on-surface-variant">
                          {rec.athleteNameAr}{" "}
                          {pct !== null && pct > 0 ? `• ↑ تطور +${pct}%` : ""}
                        </div>
                      </div>
                      <div className="font-black text-base text-primary tabular-nums">
                        {rec.currentValue} {rec.unitAr}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-on-surface-variant">لا توجد أرقام قياسية مسجلة بعد.</p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!eventTitle.trim() || !Number(newVal)) return;
                const targetId =
                  canManageFamily && pbTargetAthleteId && pbTargetAthleteId !== "self"
                    ? pbTargetAthleteId
                    : effectiveAthleteId;
                const targetName =
                  targetId === currentPersona.id
                    ? currentPersona.fullNameAr
                    : minorAthletes.find((m) => m.id === targetId)?.fullNameAr || selectedAthleteName;
                addNewPBRecord({
                  athleteId: targetId,
                  athleteNameAr: targetName,
                  sportType: "swimming",
                  eventTitleAr: eventTitle.trim(),
                  currentValue: Number(newVal) || 0,
                  previousValue: Number(prevVal) || 0,
                  unitAr: pbUnitAr,
                  verificationSource: "self_entered",
                  verificationLabelAr: "سجل شخصي من الموبايل",
                  coachNameAr: "متابعة ذاتية",
                  facilityNameAr: userLocation.isSpecified ? userLocation.city : "تسجيل شخصي",
                });
                setEventTitle("");
                setNewVal("");
                setPrevVal("");
              }}
              className="grid grid-cols-2 gap-2.5 pt-3 border-t border-border-hairline"
            >
              {canManageFamily && minorAthletes.length > 0 && (
                <div className="col-span-2 flex flex-col gap-1">
                  <label htmlFor="p2-pb-athlete" className="text-[11px] font-bold text-on-surface-variant">
                    السبّاح المستهدف
                  </label>
                  <select
                    id="p2-pb-athlete"
                    aria-label="السبّاح المستهدف"
                    value={pbTargetAthleteId || (effectiveAthleteId === currentPersona.id ? "self" : effectiveAthleteId)}
                    onChange={(e) => setPbTargetAthleteId(e.target.value)}
                    className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs font-bold text-on-surface outline-none border border-outline-variant focus:border-primary"
                  >
                    {!isParentOnlyIntent && (
                      <option value="self">السبّاح: {currentPersona.fullNameAr} (حسابي)</option>
                    )}
                    {minorAthletes.map((child) => (
                      <option key={child.id} value={child.id}>
                        الابن: {child.fullNameAr}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="col-span-2 flex flex-col gap-1">
                <label htmlFor="p2-pb-event" className="text-[11px] font-bold text-on-surface-variant">
                  السباق أو التمرين *
                </label>
                <input
                  id="p2-pb-event"
                  aria-label="السباق أو التمرين"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="مثال: 50م سباحة حرة"
                  className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs text-on-surface outline-none border border-outline-variant focus:border-primary"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="p2-pb-unit" className="text-[11px] font-bold text-on-surface-variant">
                  الوحدة
                </label>
                <select
                  id="p2-pb-unit"
                  aria-label="وحدة القياس"
                  value={pbUnitAr}
                  onChange={(e) => setPbUnitAr(e.target.value)}
                  className="w-full rounded-lg bg-surface-card px-2.5 py-2 text-xs font-bold text-on-surface outline-none border border-outline-variant"
                >
                  <option value="ثانية">ثانية</option>
                  <option value="متر">متر</option>
                  <option value="لفة">لفة</option>
                  <option value="تكرار">تكرار</option>
                  <option value="نقطة">نقطة</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="p2-pb-new" className="text-[11px] font-bold text-on-surface-variant">
                  الرقم الجديد ({pbUnitAr}) *
                </label>
                <input
                  id="p2-pb-new"
                  aria-label={`الرقم الجديد (${pbUnitAr})`}
                  required
                  type="number"
                  step="0.1"
                  value={newVal}
                  onChange={(e) => setNewVal(e.target.value)}
                  placeholder="مثال: 29.5"
                  className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs text-on-surface outline-none border border-outline-variant focus:border-primary"
                />
              </div>
              <div className="col-span-2 flex flex-col gap-1">
                <label htmlFor="p2-pb-prev" className="text-[11px] font-bold text-on-surface-variant">
                  الرقم السابق (اختياري)
                </label>
                <input
                  id="p2-pb-prev"
                  aria-label="الرقم السابق للمقارنة (اختياري)"
                  type="number"
                  step="0.1"
                  value={prevVal}
                  onChange={(e) => setPrevVal(e.target.value)}
                  placeholder="مثال: 31.0"
                  className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs text-on-surface outline-none border border-outline-variant focus:border-primary"
                />
              </div>
              <button
                type="submit"
                className="col-span-2 px-3.5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors cursor-pointer"
              >
                + تسجيل رقم قياسي
              </button>
            </form>
          </section>

          <section className="bg-surface-card rounded-xl p-4 border border-outline-variant flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-card-title-sm text-on-surface">التقييم المهاري (5 محاور)</h2>
              <span className="text-xs font-bold text-primary px-2.5 py-0.5 rounded-full bg-lime-tint">
                {hasSkillEvaluation ? `${avgScore} / 5` : "لم يُقيّم بعد"}
              </span>
            </div>
            {activeSkillEvaluation.metrics.map((m) => (
              <div key={m.labelAr} className="flex flex-col gap-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-on-surface">{m.labelAr}</span>
                  <span className="text-primary">{m.score}/5</span>
                </div>
                <div className="h-2 rounded-full bg-lime-tint overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all"
                    style={{ width: `${(m.score / 5) * 100}%` }}
                  />
                </div>
              </div>
            ))}
            {hasSkillEvaluation && activeSkillEvaluation.coachFeedbackAr ? (
              <p className="text-[11px] text-on-surface-variant bg-surface-container-low border border-border-hairline p-3 rounded-lg leading-relaxed">
                {activeSkillEvaluation.coachNameAr && (
                  <strong className="text-on-surface">
                    ملاحظة الكابتن ({activeSkillEvaluation.coachNameAr}):{" "}
                  </strong>
                )}
                {activeSkillEvaluation.coachFeedbackAr}
              </p>
            ) : (
              <p className="text-[11px] text-on-surface-variant bg-surface-container-low border border-border-hairline p-3 rounded-lg leading-relaxed">
                لم يُسجّل تقييم مهاري من الكابتن بعد.
              </p>
            )}
          </section>
        </>
      )}

      {canManageFamily && tab === "family" && (
        <section className="bg-surface-card rounded-xl p-4 flex flex-col gap-3 border border-outline-variant">
          <div className="flex items-center justify-between">
            <div className="font-card-title-sm text-on-surface">متابعة الأبناء (اختياري)</div>
            <Link
              href="/dashboard/athlete/settings/family"
              className="text-[11px] font-bold text-primary hover:underline"
            >
              إدارة وتعديل ←
            </Link>
          </div>
          {minorAthletes.length > 0 ? (
            minorAthletes.map((child) => {
              const childLedger = sessionLedgers.find((l) => l.athleteId === child.id);
              const facLabel = childLedger?.facilityNameAr || child.activeFacilityNameAr;
              const coachLabel = childLedger?.coachNameAr || child.activeCoachNameAr;
              return (
                <div
                  key={child.id}
                  className="rounded-lg bg-surface-container-low border border-border-hairline p-3.5 flex justify-between items-center gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-on-surface">
                        {child.fullNameAr} ({child.age} سنوات)
                      </span>
                      {child.childMemberCode && (
                        <code
                          dir="ltr"
                          className="px-2 py-0.5 rounded-full bg-lime-tint text-primary font-mono text-[10px] font-bold"
                        >
                          {child.childMemberCode}
                        </code>
                      )}
                    </div>
                    <div className="text-[10px] text-on-surface-variant mt-0.5">
                      {coachLabel || facLabel
                        ? [coachLabel, facLabel].filter(Boolean).join(" • ")
                        : "غير مربوط بأكاديمية بعد"}
                    </div>
                  </div>
                  <Icon name="verified" className="text-primary text-[18px] shrink-0" />
                </div>
              );
            })
          ) : (
            <p className="text-xs text-on-surface-variant">لا توجد ملفات أبناء مضافة حتى الآن.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!childName.trim() || !childLaw151Accepted) return;
              const clampedAge = Math.min(17, Math.max(3, Number(childAge) || 8));
              addMinorAthlete({
                fullNameAr: childName.trim(),
                age: clampedAge,
                gender: "male",
                primarySport: "swimming",
              });
              setChildName("");
            }}
            className="flex flex-col gap-2.5 pt-3 border-t border-border-hairline"
          >
            <div className="flex gap-2">
              <input
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                placeholder="اسم الطفل الثلاثي"
                className="flex-1 rounded-lg bg-surface-card px-3 py-2 text-xs text-on-surface outline-none border border-outline-variant focus:border-primary"
              />
              <input
                type="number"
                min={3}
                max={17}
                value={childAge}
                onChange={(e) => setChildAge(e.target.value)}
                className="w-16 rounded-lg bg-surface-card px-2 py-2 text-xs font-bold text-on-surface text-center outline-none border border-outline-variant"
              />
            </div>
            <label className="flex items-start gap-2 text-[11px] text-on-surface-variant">
              <input
                type="checkbox"
                required
                checked={childLaw151Accepted}
                onChange={(e) => setChildLaw151Accepted(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>موافقة ولي الأمر على إنشاء ملف الطفل ومتابعة حصصه.</span>
            </label>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors cursor-pointer"
            >
              + إضافة ابن/ابنة
            </button>
          </form>
        </section>
      )}

      <FullScreenQrModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        currentPersona={currentPersona}
        minorAthletes={minorAthletes}
        ledgers={myLedgers}
        initialAthleteId={effectiveAthleteId}
      />

      <BioEditorModal
        open={bioModalOpen}
        onClose={() => setBioModalOpen(false)}
        initialBio={currentPersona.bioAr || ""}
        onSave={(bio) => updateCurrentPersonaProfile({ bioAr: bio })}
      />
    </div>
  );
}
