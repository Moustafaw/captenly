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

function calcImprovementPct(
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

export default function Desktop15() {
  const router = useRouter();
  const {
    currentPersona,
    updateCurrentPersonaProfile,
    userLocation,
    isAuthenticated,
    storageHydrated,
    effectiveOffline,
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
  const [activeTab, setActiveTab] = useState<"overview" | "ledgers" | "analytics" | "family">("overview");
  const [selectedAthleteId, setSelectedAthleteId] = useState<string>(() =>
    isParentOnlyIntent && minorAthletes.length > 0 ? minorAthletes[0].id : ""
  );
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [bioModalOpen, setBioModalOpen] = useState(false);

  // Child form
  const [childFormOpen, setChildFormOpen] = useState(false);
  const [childName, setChildName] = useState("");
  const [childAge, setChildAge] = useState("8");
  const [childLaw151Accepted, setChildLaw151Accepted] = useState(true);

  // Add PB Record form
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

  const avgSkillScore = useMemo(() => {
    if (!activeSkillEvaluation.metrics.length) return 0;
    const total = activeSkillEvaluation.metrics.reduce((sum, m) => sum + m.score, 0);
    return (total / activeSkillEvaluation.metrics.length).toFixed(1);
  }, [activeSkillEvaluation]);

  const primaryActiveLedger = useMemo(
    () =>
      myLedgers.find((l) => l.status === "active" || l.status === "renewal_due") ||
      myLedgers[0] ||
      null,
    [myLedgers]
  );

  const handleAddChild = (e: React.FormEvent) => {
    e.preventDefault();
    if (!childName.trim() || !canManageFamily || !childLaw151Accepted) return;
    const clampedAge = Math.min(17, Math.max(3, Number(childAge) || 8));
    addMinorAthlete({
      fullNameAr: childName.trim(),
      age: clampedAge,
      gender: "male",
      primarySport: "swimming",
    });
    setChildName("");
    setChildFormOpen(false);
  };

  const handleAddPB = (e: React.FormEvent) => {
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
      verificationLabelAr: "سجل شخصي عبر الجواز الرياضي",
      coachNameAr: "متابعة ذاتية",
      facilityNameAr: userLocation.isSpecified ? userLocation.city : "تسجيل شخصي",
    });
    setEventTitle("");
    setNewVal("");
    setPrevVal("");
  };

  if (!storageHydrated) {
    return (
      <div className="screen-root bg-canvas-alabaster min-h-screen pt-6 pb-16" dir="rtl">
        <div className="max-w-[1200px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-6">
          <div className="h-36 rounded-xl bg-surface-card border border-border-hairline animate-pulse" />
          <ScreenLoadingSkeleton cards={3} />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen
        titleAr="ملفك الرياضي وجواز السفر المائي"
        descriptionAr="أنشئ حسابك أو سجّل دخولك في Captenly للحصول على كود عضوية فريد، متابعة الأرقام القياسية، وحفظ دفاتر حصصك."
      />
    );
  }

  if (currentPersona.role === "coach" || currentPersona.role === "facility_manager") {
    return (
      <RoleAccessDeniedScreen
        titleAr="لوحة السبّاح وولي الأمر"
        descriptionAr="هذه الصفحة مخصصة لحسابات السبّاحين وأولياء الأمور لمتابعة الأرقام القياسية ودفاتر الحصص."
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
    <div className="screen-root bg-canvas-alabaster font-body-default text-on-surface antialiased min-h-screen pt-6 pb-16" dir="rtl">
      <div className="max-w-[1200px] mx-auto px-margin lg:px-margin-desktop grid grid-cols-12 gap-6 items-start">
        {/* Persistent Dashboard Sidebar (M01) */}
        <aside className="col-span-12 lg:col-span-3 bg-surface-card border border-outline-variant rounded-xl p-4 flex flex-col gap-4 lg:sticky lg:top-20">
          <div className="p-3.5 rounded-lg bg-lime-tint flex flex-col gap-1">
            <span className="font-badge-label text-[11px] text-primary">
              {canManageFamily ? "سباح / ولي أمر" : "حساب رياضي"}
            </span>
            <span className="font-card-title text-on-surface">{currentPersona.fullNameAr}</span>
            {currentPersona.memberCode && (
              <span className="font-mono text-xs text-on-surface-variant tabular-nums">
                {currentPersona.memberCode}
              </span>
            )}
          </div>

          <nav className="flex flex-col gap-1" aria-label="قائمة مساحتي وحصصي">
            <Link
              href="/dashboard/athlete"
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-primary text-on-primary font-badge-label text-xs"
            >
              <Icon name="home" className="text-[17px]" />
              <span>مساحتي وحصصي</span>
            </Link>
            <Link
              href="/dashboard/ledger"
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary font-badge-label text-xs transition-colors"
            >
              <Icon name="qr_code_scanner" className="text-[17px]" />
              <span>دفتر الحصص QR</span>
            </Link>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary font-badge-label text-xs transition-colors text-right"
            >
              <Icon name="qr_code_2" className="text-[17px]" />
              <span>شاشة الـ QR الكاملة</span>
            </button>
            <Link
              href="/dashboard/athlete/settings/family"
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary font-badge-label text-xs transition-colors"
            >
              <Icon name="family_restroom" className="text-[17px]" />
              <span>الأبناء والأسرة ({minorAthletes.length})</span>
            </Link>
            <Link
              href="/dashboard/athlete/settings"
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary font-badge-label text-xs transition-colors"
            >
              <Icon name="settings" className="text-[17px]" />
              <span>الإعدادات</span>
            </Link>
          </nav>

          <div className="pt-3 border-t border-border-hairline flex items-center justify-between">
            <span className="font-micro-caption text-on-surface-variant">حالة الشبكة</span>
            <span
              className={`px-2.5 py-0.5 rounded-full font-badge-label text-[11px] ${
                effectiveOffline
                  ? "bg-error-container text-on-error-container"
                  : "bg-lime-tint text-primary"
              }`}
            >
              {effectiveOffline ? "أوفلاين" : "متصل ✓"}
            </span>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="col-span-12 lg:col-span-9 flex flex-col gap-5">
          {/* Answer-First Status Hero Banner */}
          <section className="bg-primary text-on-primary rounded-xl p-5 lg:p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
            <div className="flex flex-col gap-1">
              <span className="font-badge-label text-[11px] text-on-primary/80">
                الوضع الحالي لاشتراكاتك
              </span>
              {primaryActiveLedger ? (
                <>
                  <h2 className="font-section-title text-on-primary">
                    متبقي {primaryRemaining} من {primaryActiveLedger.totalSessions} حصة ·{" "}
                    {primaryActiveLedger.packageTitleAr}
                  </h2>
                  <p className="font-body-compact text-on-primary/85">
                    {primaryActiveLedger.facilityNameAr || primaryActiveLedger.coachNameAr} · جاهز للمسح عند البوابة بدون إنترنت
                  </p>
                </>
              ) : (
                <>
                  <h2 className="font-section-title text-on-primary">
                    مساحتك جاهزة — لا توجد باقات حصص مفعلة بعد
                  </h2>
                  <p className="font-body-compact text-on-primary/85">
                    شارك كود عضويتك {currentPersona.memberCode || ""} مع الأكاديمية أو الكابتن لتفعيل دفتر الحصص أوفلاين.
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-surface-card text-primary hover:bg-lime-tint font-badge-label shrink-0 transition-colors"
            >
              <Icon name="qr_code_2" className="text-[18px]" />
              <span>فتح شاشة الـ QR الكاملة</span>
            </button>
          </section>

          {/* Identity Card + Real 3 Metrics */}
          <section className="grid grid-cols-12 gap-4 items-stretch">
            <div className="col-span-12 md:col-span-7 bg-surface-card border border-outline-variant rounded-xl p-5 flex items-start gap-4">
              <div className="relative shrink-0">
                {currentPersona.avatarUrl ? (
                  <img
                    src={currentPersona.avatarUrl}
                    alt={currentPersona.fullNameAr}
                    className="w-16 h-16 rounded-full object-cover border-2 border-primary"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-lime-tint text-primary flex items-center justify-center font-extrabold text-lg border border-primary/25">
                    {currentPersona.fullNameAr?.slice(0, 2) || "سب"}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-section-title text-on-surface leading-snug">
                    {currentPersona.fullNameAr}
                  </h1>
                  {currentPersona.memberCode && (
                    <span className="px-2.5 py-0.5 rounded-full bg-lime-tint text-primary font-mono text-xs font-bold tabular-nums">
                      {currentPersona.memberCode}
                    </span>
                  )}
                </div>
                <p className="font-body-compact text-on-surface-variant">
                  {currentPersona.city || "كل مصر"} · سبّاح / ولي أمر
                </p>
                {currentPersona.bioAr ? (
                  <div className="flex items-start gap-2 flex-wrap">
                    <p
                      onClick={() => setBioModalOpen(true)}
                      className="font-micro-caption text-on-surface-variant line-clamp-2 cursor-pointer hover:text-on-surface transition-colors"
                    >
                      {currentPersona.bioAr}
                    </p>
                    <button
                      type="button"
                      onClick={() => setBioModalOpen(true)}
                      className="text-[11px] text-primary font-bold hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                    >
                      <Icon name="edit" className="text-[12px]" />
                      <span>تعديل</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBioModalOpen(true)}
                    className="text-xs text-primary font-bold hover:underline w-fit inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Icon name="edit" className="text-[13px]" />
                    <span>أضف نبذة تعريفية لملفك +</span>
                  </button>
                )}
                <ProfileSocialPillsRow />
              </div>
            </div>

            <div className="col-span-12 md:col-span-5 grid grid-cols-3 gap-2.5">
              <div className="bg-surface-card border border-outline-variant rounded-xl p-3.5 flex flex-col justify-between">
                <span className="font-micro-caption text-on-surface-variant">أرقام PB</span>
                <span className="font-metric-headline text-primary tabular-nums">{myPBs.length}</span>
                <span className="font-micro-caption text-on-surface-variant">سجل شخصي</span>
              </div>
              <div className="bg-surface-card border border-outline-variant rounded-xl p-3.5 flex flex-col justify-between">
                <span className="font-micro-caption text-on-surface-variant">تقييم المهارة</span>
                <span className="font-metric-headline text-primary tabular-nums">
                  {hasSkillEvaluation ? `${avgSkillScore}/5` : "—"}
                </span>
                <span className="font-micro-caption text-on-surface-variant">5 محاور</span>
              </div>
              <div className="bg-surface-card border border-outline-variant rounded-xl p-3.5 flex flex-col justify-between">
                <span className="font-micro-caption text-on-surface-variant">دفاتر QR</span>
                <span className="font-metric-headline text-primary tabular-nums">
                  {myLedgers.length}
                </span>
                <span className="font-micro-caption text-on-surface-variant">مسجلة الآن</span>
              </div>
            </div>
          </section>

          {/* Staff Role Account Switcher Card */}
          {myStaffAssignments.some((st) => st.invitationStatus !== "declined") && (
            <section className="rounded-xl bg-lime-tint border border-primary/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <Icon name="swap_horiz" className="text-[20px]" />
                </div>
                <div>
                  <h2 className="font-card-title-sm text-on-surface">
                    دعوات وصلاحيات العمل بالمنشأة
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    اقبل الدعوة لتفعيل صلاحيتك أو بدّل لواجهة المنشأة المخصصة لدورك الوظيفي.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {myStaffAssignments
                  .filter((st) => st.invitationStatus !== "declined")
                  .map((st) =>
                    st.invitationStatus === "pending" ? (
                      <div
                        key={st.id}
                        className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-card px-3 py-2 border border-primary/20"
                      >
                        <span className="text-xs font-bold text-on-surface">
                          دعوة: {st.roleTitleAr} ({st.facilityNameAr})
                        </span>
                        <button
                          type="button"
                          onClick={() => respondToStaffInvitation(st.facilityId, st.id, "accepted")}
                          className="px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold"
                        >
                          قبول الدعوة ✓
                        </button>
                        <button
                          type="button"
                          onClick={() => respondToStaffInvitation(st.facilityId, st.id, "declined")}
                          className="px-3 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                        >
                          رفض ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          switchToStaffMode(st.id);
                          router.push("/dashboard/facility");
                        }}
                        className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                          activeStaffAssignment?.id === st.id
                            ? "bg-tertiary text-on-primary"
                            : "bg-primary hover:bg-tertiary text-on-primary"
                        }`}
                      >
                        تبديل الحساب إلى: {st.roleTitleAr} ({st.facilityNameAr}) ←
                      </button>
                    )
                  )}
              </div>
            </section>
          )}

          {/* Tabbed Workspace */}
          <section className="bg-surface-card border border-outline-variant rounded-xl p-5 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
              <div className="flex flex-wrap gap-2" role="tablist">
                {[
                  { key: "overview", label: "نظرة شاملة", icon: "home" },
                  { key: "ledgers", label: `حصصي QR (${myLedgers.length})`, icon: "qr_code_2" },
                  { key: "analytics", label: "أرقامي وتحليل الأداء", icon: "monitoring" },
                  ...(canManageFamily
                    ? [{ key: "family", label: `الأبناء والأسرة (${minorAthletes.length})`, icon: "family_restroom" }]
                    : []),
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.key}
                    onClick={() => setActiveTab(t.key as typeof activeTab)}
                    className={`px-4 py-2 rounded-full font-badge-label text-xs flex items-center gap-1.5 transition-colors ${
                      activeTab === t.key
                        ? "bg-primary text-on-primary"
                        : "bg-surface-container-low text-on-surface-variant hover:text-primary"
                    }`}
                  >
                    <Icon name={t.icon} className="text-[15px]" />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard/ledger"
                  className="text-xs font-bold text-primary hover:underline"
                >
                  عرض دفتر الحصص الكامل ←
                </Link>
              </div>
            </div>

            {canManageFamily && minorAthletes.length > 0 && activeTab !== "family" && (
              <div className="flex flex-wrap items-center gap-2 bg-surface-container-low px-3.5 py-2.5 rounded-lg border border-border-hairline">
                <span className="text-xs font-bold text-on-surface-variant">عرض بيانات:</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAthleteId("");
                    setPbTargetAthleteId("");
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    !selectedAthleteId
                      ? "bg-primary text-on-primary"
                      : "bg-surface-card text-on-surface border border-border-hairline"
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
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      selectedAthleteId === "self"
                        ? "bg-primary text-on-primary"
                        : "bg-surface-card text-on-surface border border-border-hairline"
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
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      selectedAthleteId === child.id
                        ? "bg-primary text-on-primary"
                        : "bg-surface-card text-on-surface border border-border-hairline"
                    }`}
                  >
                    {child.fullNameAr} ({child.age} س)
                  </button>
                ))}
              </div>
            )}

            {/* Tab: QR Ledgers */}
            {(activeTab === "overview" || activeTab === "ledgers") && (
              <div className="flex flex-col gap-4">
                {myLedgers.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myLedgers.map((l) => {
                      const rem = Math.max(0, l.totalSessions - l.completedSessions);
                      const isExpired = Boolean(
                        l.isCodeExpired || l.status === "completed" || l.completedSessions >= l.totalSessions
                      );
                      const pct = l.totalSessions > 0 ? Math.min(100, Math.round((rem / l.totalSessions) * 100)) : 0;
                      return (
                        <article
                          key={l.id}
                          className="rounded-xl bg-surface-container-low p-4 border border-outline-variant flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-card-title-sm text-on-surface">{l.facilityNameAr}</h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-badge-label text-[11px] ${
                                isExpired
                                  ? "bg-error-container text-on-error-container"
                                  : l.status === "renewal_due"
                                    ? "bg-surface-card border border-status-warning/30 text-status-warning"
                                    : "bg-lime-tint text-primary"
                              }`}
                            >
                              {isExpired ? "منتهية" : l.status === "renewal_due" ? "قربت تخلص" : "نشط"}
                            </span>
                          </div>
                          <p className="font-body-compact text-on-surface-variant">
                            {l.packageTitleAr} · {l.athleteNameAr}
                          </p>
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-on-surface tabular-nums">
                              المتبقي: <strong>{rem} من {l.totalSessions}</strong> حصص
                            </span>
                            <span className="font-mono text-primary tabular-nums">
                              {l.subscriptionCode || l.ledgerCode}
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isExpired ? "bg-status-danger" : "bg-primary"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <Link
                              href={`/dashboard/ledger?id=${encodeURIComponent(l.id)}`}
                              className="text-xs font-bold text-primary hover:underline"
                            >
                              عرض التفاصيل والحضور ←
                            </Link>
                            <button
                              type="button"
                              onClick={() => setQrModalOpen(true)}
                              className="px-3 py-1.5 rounded-full bg-surface-card border border-outline-variant text-xs font-bold text-on-surface hover:text-primary"
                            >
                              عرض QR
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <ScreenEmptyState
                    icon="qr_code_2"
                    titleAr="مفيش دفاتر حصص على حسابك"
                    descriptionAr={`شارك كود عضويتك (${currentPersona.memberCode || ""}) مع الأكاديمية أو الكابتن لسه لتفعيل أول دفتر حصص QR.`}
                    actionLabelAr="استكشف الأندية والأكاديميات"
                    actionHref="/explore"
                    secondaryLabelAr="فتح كود العضوية QR"
                    onSecondaryAction={() => setQrModalOpen(true)}
                  />
                )}
              </div>
            )}

            {/* Tab: Analytics & PB */}
            {(activeTab === "overview" || activeTab === "analytics") && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 flex flex-col gap-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="font-card-title text-on-surface">
                      سجل الأرقام القياسية ونسب التطور (PB)
                    </h2>
                    <span className="text-[11px] font-bold text-primary bg-lime-tint px-3 py-1 rounded-full">
                      يُحسب التحسن تلقائياً مع كل سباق
                    </span>
                  </div>

                  {myPBs.length > 0 ? (
                    <div className="flex flex-col gap-3">
                      {myPBs.map((rec) => {
                        const pct = calcImprovementPct(rec.previousValue, rec.currentValue, rec.unitAr);
                        return (
                          <div
                            key={rec.id}
                            className="rounded-xl bg-surface-container-low p-4 flex items-center justify-between gap-3 border border-border-hairline"
                          >
                            <div>
                              <div className="font-card-title-sm text-on-surface flex items-center gap-2 flex-wrap">
                                <span>{rec.eventTitleAr}</span>
                                <span className="text-xs text-primary font-bold">({rec.athleteNameAr})</span>
                                {rec.verificationSource === "coach_reviewed" && (
                                  <span className="px-2 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-bold">
                                    ✓ موثق من كابتن {rec.coachNameAr}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-on-surface-variant mt-0.5">
                                {rec.verificationLabelAr} • {rec.facilityNameAr}
                              </div>
                            </div>
                            <div className="text-left shrink-0">
                              <div className="text-lg font-black text-primary tabular-nums">
                                {rec.currentValue} <span className="text-xs">{rec.unitAr}</span>
                              </div>
                              <div className="flex items-center justify-end gap-1.5 text-[11px]">
                                <span className="text-on-surface-variant">السابق: {rec.previousValue}</span>
                                {pct !== null && pct > 0 && (
                                  <span className="text-status-success font-bold">↑ +{pct}%</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <ScreenEmptyState
                      icon="trophy"
                      titleAr="لا توجد أرقام قياسية مسجلة بعد"
                      descriptionAr="سجّل أول زمن أو مسافة لك من النموذج أدناه لمتابعة تطور مستواك."
                    />
                  )}

                  <form
                    onSubmit={handleAddPB}
                    className="pt-4 border-t border-border-hairline grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    {canManageFamily && minorAthletes.length > 0 && (
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <label htmlFor="d15-pb-athlete" className="text-[11px] font-bold text-on-surface-variant">
                          السبّاح المستهدف
                        </label>
                        <select
                          id="d15-pb-athlete"
                          aria-label="السبّاح المستهدف"
                          value={pbTargetAthleteId || (effectiveAthleteId === currentPersona.id ? "self" : effectiveAthleteId)}
                          onChange={(e) => setPbTargetAthleteId(e.target.value)}
                          className="rounded-lg bg-surface-card px-3 py-2 text-xs font-bold outline-none border border-outline-variant"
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
                    <div className="flex flex-col gap-1">
                      <label htmlFor="d15-pb-event" className="text-[11px] font-bold text-on-surface-variant">
                        اسم السباق أو التمرين *
                      </label>
                      <input
                        id="d15-pb-event"
                        aria-label="اسم السباق أو التمرين"
                        required
                        value={eventTitle}
                        onChange={(e) => setEventTitle(e.target.value)}
                        placeholder="مثال: 50م سباحة حرة"
                        className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs outline-none border border-outline-variant focus:border-primary"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="d15-pb-unit" className="text-[11px] font-bold text-on-surface-variant">
                        وحدة القياس
                      </label>
                      <select
                        id="d15-pb-unit"
                        aria-label="وحدة القياس"
                        value={pbUnitAr}
                        onChange={(e) => setPbUnitAr(e.target.value)}
                        className="w-full rounded-lg bg-surface-card px-2.5 py-2 text-xs font-bold outline-none border border-outline-variant"
                      >
                        <option value="ثانية">ثانية</option>
                        <option value="متر">متر</option>
                        <option value="لفة">لفة</option>
                        <option value="تكرار">تكرار</option>
                        <option value="نقطة">نقطة</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="d15-pb-new" className="text-[11px] font-bold text-on-surface-variant">
                        الرقم الجديد ({pbUnitAr}) *
                      </label>
                      <input
                        id="d15-pb-new"
                        aria-label={`الرقم الجديد (${pbUnitAr})`}
                        required
                        type="number"
                        step="0.1"
                        value={newVal}
                        onChange={(e) => setNewVal(e.target.value)}
                        placeholder="مثال: 29.5"
                        className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs outline-none border border-outline-variant focus:border-primary"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="d15-pb-prev" className="text-[11px] font-bold text-on-surface-variant">
                        الرقم السابق للمقارنة (اختياري)
                      </label>
                      <input
                        id="d15-pb-prev"
                        aria-label="الرقم السابق للمقارنة (اختياري)"
                        type="number"
                        step="0.1"
                        value={prevVal}
                        onChange={(e) => setPrevVal(e.target.value)}
                        placeholder="مثال: 31.0"
                        className="w-full rounded-lg bg-surface-card px-3 py-2 text-xs outline-none border border-outline-variant focus:border-primary"
                      />
                    </div>
                    <button
                      type="submit"
                      className="sm:col-span-2 rounded-full bg-primary hover:bg-tertiary text-on-primary font-badge-label py-2.5 px-4 transition-colors"
                    >
                      + تسجيل رقم قياسي جديد
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-5 bg-surface-container-low rounded-xl p-4 border border-border-hairline flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-card-title text-on-surface">التقييم المهاري (5 محاور)</h2>
                    <span className="text-xs font-bold text-primary bg-lime-tint px-3 py-1 rounded-full">
                      {hasSkillEvaluation ? `${avgSkillScore} / 5` : "لم يُقيّم بعد"}
                    </span>
                  </div>
                  <div className="flex flex-col gap-3">
                    {activeSkillEvaluation.metrics.map((m) => (
                      <div key={m.labelAr} className="flex flex-col gap-1">
                        <div className="flex justify-between text-xs font-bold text-on-surface">
                          <span>{m.labelAr}</span>
                          <span className="text-primary">{m.score} / 5</span>
                        </div>
                        <div className="h-2.5 rounded-full bg-surface-card overflow-hidden border border-border-hairline">
                          <div
                            className="h-full bg-primary rounded-full transition-all"
                            style={{ width: `${(m.score / 5) * 100}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {hasSkillEvaluation && activeSkillEvaluation.coachFeedbackAr ? (
                    <p className="text-xs text-on-surface-variant bg-surface-card border border-border-hairline p-3 rounded-lg leading-relaxed">
                      {activeSkillEvaluation.coachNameAr && (
                        <strong className="text-on-surface">
                          ملاحظة الكابتن ({activeSkillEvaluation.coachNameAr}):{" "}
                        </strong>
                      )}
                      {activeSkillEvaluation.coachFeedbackAr}
                    </p>
                  ) : (
                    <p className="text-xs text-on-surface-variant bg-surface-card border border-border-hairline p-3 rounded-lg leading-relaxed">
                      لم يُسجّل تقييم مهاري من الكابتن بعد.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Tab: Family & Minor Athletes */}
            {canManageFamily && activeTab === "family" && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-card-title text-on-surface">متابعة الأبناء والأسرة (اختياري)</h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      أضف ملفات أبنائك (3 إلى 17 سنة) لتوليد كود CAP-JR ومتابعة الحصص بسهولة.
                    </p>
                  </div>
                  <Link
                    href="/dashboard/athlete/settings/family"
                    className="text-xs font-bold text-primary hover:underline shrink-0"
                  >
                    إدارة كاملة لملفات الأبناء ←
                  </Link>
                </div>

                {minorAthletes.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {minorAthletes.map((child) => {
                      const childLedger = sessionLedgers.find((l) => l.athleteId === child.id);
                      const facLabel = childLedger?.facilityNameAr || child.activeFacilityNameAr;
                      const coachLabel = childLedger?.coachNameAr || child.activeCoachNameAr;
                      return (
                        <div
                          key={child.id}
                          className="rounded-xl bg-surface-container-low border border-border-hairline p-4 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-card-title-sm text-on-surface">
                                {child.fullNameAr} ({child.age} سنوات)
                              </span>
                              {child.childMemberCode && (
                                <code
                                  dir="ltr"
                                  className="px-2 py-0.5 rounded bg-lime-tint text-primary font-mono text-[11px] font-bold"
                                >
                                  {child.childMemberCode}
                                </code>
                              )}
                            </div>
                            {(coachLabel || facLabel) ? (
                              <div className="text-[11px] text-on-surface-variant mt-1">
                                {[coachLabel, facLabel].filter(Boolean).join(" • ")}
                              </div>
                            ) : (
                              <div className="text-[11px] text-on-surface-variant mt-1">
                                غير مربوط بأكاديمية أو كابتن بعد
                              </div>
                            )}
                          </div>
                          <Icon name="verified" className="text-primary text-[20px] shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <ScreenEmptyState
                    icon="family_restroom"
                    titleAr="لا توجد ملفات أبناء مضافة"
                    descriptionAr="يمكنك إضافة ملف ابن/ابنة لتوليد كود CAP-JR مستقل وربطه بدفاتر الحصص."
                  />
                )}

                {childFormOpen ? (
                  <form onSubmit={handleAddChild} className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant">
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        required
                        value={childName}
                        onChange={(e) => setChildName(e.target.value)}
                        placeholder="اسم الطفل الثلاثي"
                        className="flex-1 min-w-[180px] rounded-lg bg-surface-card px-3.5 py-2 text-xs outline-none border border-outline-variant focus:border-primary"
                      />
                      <input
                        type="number"
                        min={3}
                        max={17}
                        value={childAge}
                        onChange={(e) => setChildAge(e.target.value)}
                        className="w-20 rounded-lg bg-surface-card px-3 py-2 text-xs outline-none border border-outline-variant"
                      />
                    </div>
                    <label className="flex items-start gap-2 text-xs text-on-surface-variant cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={childLaw151Accepted}
                        onChange={(e) => setChildLaw151Accepted(e.target.checked)}
                        className="mt-0.5 accent-primary"
                      />
                      <span>
                        أوافق بصفتي ولي الأمر على إنشاء وحفظ ملف الطفل لمتابعة حصصه ونتائجه عبر كابتنلي.
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold"
                      >
                        حفظ الطفل
                      </button>
                      <button
                        type="button"
                        onClick={() => setChildFormOpen(false)}
                        className="text-xs text-on-surface-variant underline"
                      >
                        إلغاء
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setChildFormOpen(true)}
                    className="px-4 py-2 rounded-full bg-lime-tint hover:bg-primary hover:text-on-primary text-primary border border-primary/20 text-xs font-bold w-fit transition-colors"
                  >
                    + إضافة ابن/ابنة للمتابعة العائلية
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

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
