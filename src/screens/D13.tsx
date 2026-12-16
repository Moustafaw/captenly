"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";
import { RoleAccessDeniedScreen } from "@/components/auth/RoleAccessDeniedScreen";
import { DynamicScheduleCardsBuilder } from "@/components/editorial/DynamicScheduleCardsBuilder";
import { AuthorArticlesManager } from "@/components/editorial/AuthorArticlesManager";
import { BioEditorModal } from "@/components/editorial/BioEditorModal";
import { QrCameraScannerModal } from "@/components/qr/QrCameraScannerModal";
import { CoachHostLinksPanel } from "@/components/coach-desk/CoachHostLinksPanel";
import { CoachCvManager } from "@/components/coach/CoachCvManager";
import { CoachJobsTab } from "@/components/coach/CoachJobsTab";
import { useCoachPoolsideData } from "@/components/coach-desk/useCoachPoolsideData";
import {
  ScreenEmptyState,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";

type CoachDesktopTab = "overview" | "roster" | "hosts" | "skills" | "jobs" | "profile";

export default function Desktop13() {
  const {
    coaches,
    facilities,
    sessionLedgers,
    memberRegistry,
    facilityLinks,
    enrollSwimmerByMemberCode,
    checkInSession,
    checkInBySubscriptionCode,
    renewSwimmerSubscription,
    validateAndSaveCoachBio,
    recordCoachSkillAndPB,
    requestCoachHostClubLink,
    verifiedLeads,
    currentPersona,
    updateCurrentPersonaProfile,
    isAuthenticated,
    storageHydrated,
    effectiveOffline,
    syncLedgersFromServer,
  } = useCaptenly();

  const [activeTab, setActiveTab] = useState<CoachDesktopTab>("overview");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const qTab = new URLSearchParams(window.location.search).get("tab");
    if (
      qTab === "overview" ||
      qTab === "roster" ||
      qTab === "hosts" ||
      qTab === "skills" ||
      qTab === "jobs" ||
      qTab === "profile"
    ) {
      setActiveTab(qTab);
    }
  }, []);

  const activeCoach = useMemo(
    () => coaches.find((c) => c.id === currentPersona.linkedCoachId) || null,
    [coaches, currentPersona.linkedCoachId]
  );

  // Manual Subscription Code Check-in
  const [manualSubCode, setManualSubCode] = useState("");
  const [manualSubNote, setManualSubNote] = useState("");

  // Member Code enrollment
  const [memberCode, setMemberCode] = useState("");
  const [athleteNameInput, setAthleteNameInput] = useState("");
  const [selectedFacId, setSelectedFacId] = useState(
    currentPersona.linkedFacilityId || facilities[0]?.id || ""
  );
  const [packageTitle, setPackageTitle] = useState("");
  const [sessionsCount, setSessionsCount] = useState<8 | 12 | 24>(8);
  const [feeEgp, setFeeEgp] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [rosterGroupFilter, setRosterGroupFilter] = useState<string>("all");

  // Bio check
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const [bioDraft, setBioDraft] = useState(
    activeCoach?.bioAr || currentPersona.bioAr || ""
  );

  // Coach PB & Skill Assessment logger
  const [pbSelectedAthleteId, setPbSelectedAthleteId] = useState("");
  const [pbSwimmerName, setPbSwimmerName] = useState("");
  const [pbEventTitle, setPbEventTitle] = useState("");
  const [pbTimeSeconds, setPbTimeSeconds] = useState("");
  const [pbUnitAr, setPbUnitAr] = useState("ثانية");
  const [pbRatingOverall, setPbRatingOverall] = useState("5");
  const [pbSkills, setPbSkills] = useState<[number, number, number, number, number]>([
    5, 5, 4, 5, 5,
  ]);
  const [pbFeedbackNote, setPbFeedbackNote] = useState("");

  const linkedCoachId = currentPersona.linkedCoachId || currentPersona.id;
  const coachDisplayName = activeCoach?.fullNameAr || currentPersona.fullNameAr;

  const {
    myApprovedLinks,
    coachLedgers,
    coachSwimmers,
    getLedgerScanPermission,
    getFacilityEnrollPricing,
  } = useCoachPoolsideData({
    facilities,
    facilityLinks,
    sessionLedgers,
    linkedCoachId,
    activeCoach,
    coachFullNameAr: currentPersona.fullNameAr,
  });

  const enrollPricingPreview = useMemo(
    () => getFacilityEnrollPricing(selectedFacId, sessionsCount, Number(feeEgp) || 0),
    [getFacilityEnrollPricing, selectedFacId, sessionsCount, feeEgp]
  );

  const visibleLedgers = useMemo(() => {
    if (rosterGroupFilter === "all") return coachLedgers;
    if (rosterGroupFilter === "private") {
      return coachLedgers.filter((l) => !l.linkedEntityId);
    }
    return coachLedgers.filter((l) => l.linkedEntityId === rosterGroupFilter);
  }, [coachLedgers, rosterGroupFilter]);

  const matchedMember = useMemo(
    () =>
      memberRegistry.find(
        (m) => m.memberCode.toUpperCase() === memberCode.trim().toUpperCase()
      ),
    [memberRegistry, memberCode]
  );

  const handleEnroll = (e: React.FormEvent) => {
    e.preventDefault();
    const { hostLink, pricingSnapshot, calc } = enrollPricingPreview;
    const res = enrollSwimmerByMemberCode({
      memberCode: memberCode.trim() || `CAP-M-${Math.floor(1000 + Math.random() * 8999)}`,
      athleteNameAr: athleteNameInput.trim() || matchedMember?.fullNameAr || "سباح متدرب",
      facilityId: selectedFacId,
      coachId: activeCoach?.id || currentPersona.id,
      packageTitleAr: packageTitle.trim() || `باقة ${sessionsCount} حصص`,
      totalSessions: sessionsCount,
      amountEgp: calc.netTotalEgp,
      linkedEntityId: hostLink?.id,
      linkedEntityNameAr: hostLink?.displayNameAr,
      agreementTypeAtEnroll: hostLink?.agreementType,
      pricingSnapshot,
    });
    setStatusMsg({ ok: res.ok, msg: res.messageAr });
    if (res.ok) {
      setMemberCode("");
      setAthleteNameInput("");
      setPackageTitle("");
    }
  };

  if (!storageHydrated) {
    return (
      <div className="screen-root bg-canvas-alabaster min-h-screen pt-8 pb-20" dir="rtl">
        <div className="max-w-[1280px] mx-auto px-4 md:px-6">
          <ScreenLoadingSkeleton cards={4} label="جاري تحميل لوحة الكابتن..." />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen
        titleAr="لوحة الكابتن وتفعيل دفاتر الحصص"
        descriptionAr="سجّل دخولك أو أنشئ حساب كابتن على Captenly لإدارة عروض حصصك وتفعيل دفاتر المتدربين ونشر مقالاتك الرياضية."
      />
    );
  }

  if (currentPersona.role !== "coach") {
    return (
      <RoleAccessDeniedScreen
        titleAr="لوحة إدارة الكابتن المعتمد"
        descriptionAr="هذه الصفحة مخصصة لحسابات الكباتن والمدربين المعتمدين لإدارة المتدربين، المسح بالـ QR، وتسجيل الأرقام القياسية."
        fallbackHref={
          currentPersona.role === "facility_manager" ? "/dashboard/facility" : "/dashboard/athlete"
        }
        fallbackLabelAr={
          currentPersona.role === "facility_manager" ? "الانتقال للوحة المنشأة" : "العودة لحسابي"
        }
      />
    );
  }

  const coachAvatarUrl = currentPersona.avatarUrl || activeCoach?.avatarUrl;
  const activeSubscribersCount = coachLedgers.filter((l) => l.status !== "completed").length;

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-on-surface antialiased min-h-screen pt-6 pb-20" dir="rtl">
      <div className="max-w-[1280px] mx-auto px-4 md:px-6 flex flex-col gap-6">
        {/* Coach Header (C01 Light Surface) */}
        {!activeCoach ? (
          <section className="rounded-2xl bg-surface-card text-on-surface p-5 md:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 border border-outline-variant">
            <div className="flex items-center gap-4">
              {coachAvatarUrl ? (
                <img
                  src={coachAvatarUrl}
                  alt={currentPersona.fullNameAr}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-primary/25 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-lime-tint text-primary flex items-center justify-center font-black text-xl border border-primary/20 shrink-0">
                  {currentPersona.fullNameAr.slice(0, 2)}
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 text-xs font-bold w-fit">
                    بوابة الكابتن وتفعيل السباحين
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      effectiveOffline
                        ? "bg-amber-100 text-amber-900 border border-amber-300"
                        : "bg-surface-container-low text-on-surface-variant border border-outline-variant"
                    }`}
                  >
                    {effectiveOffline ? "وضع الأوفلاين الميداني نشط" : "متصل سحابياً ✓"}
                  </span>
                </div>
                <h1 className="text-xl md:text-2xl font-black text-on-surface">
                  أهلاً كابتن {currentPersona.fullNameAr} — وثّق ملفك لإصدار الشارات الخضراء
                </h1>
                <p className="text-xs text-on-surface-variant max-w-2xl leading-relaxed">
                  أكمل توثيق شهاداتك ورقم التواصل ليظهر ملفك العام للجمهور وتتمكن من نشر بطاقات
                  المواعيد والأسعار ومقالاتك الرياضية والربط بالأندية المضيفة.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setBioModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-lime-tint text-primary hover:bg-primary/15 text-xs font-bold border border-primary/20 transition-colors cursor-pointer"
              >
                <Icon name="edit" className="text-[14px]" />
                <span>{currentPersona.bioAr ? "تعديل النبذة المهنية" : "أضف نبذتك المهنية +"}</span>
              </button>
              <Link
                href="/claim?mode=coach"
                className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-black text-xs text-center transition-colors shadow-xs"
              >
                وثّق حسابك ككابتن الآن ✓
              </Link>
              <Link
                href="/dashboard/athlete/settings"
                className="px-4 py-2.5 rounded-full bg-canvas-alabaster text-on-surface hover:bg-lime-tint hover:text-primary text-xs font-bold border border-outline-variant transition-colors"
              >
                إعدادات الحساب والصورة
              </Link>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl bg-surface-card text-on-surface p-5 md:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 border border-outline-variant">
            <div className="flex items-center gap-4">
              {coachAvatarUrl ? (
                <img
                  src={coachAvatarUrl}
                  alt={activeCoach.fullNameAr}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-primary/25 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-lime-tint text-primary flex items-center justify-center font-black text-xl border border-primary/20 shrink-0">
                  {activeCoach.fullNameAr.slice(0, 2)}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      activeCoach.isVerifiedCoach
                        ? "bg-lime-tint text-primary border border-primary/20"
                        : "bg-surface-container-low text-on-surface border border-outline-variant"
                    }`}
                  >
                    {activeCoach.isVerifiedCoach
                      ? `✓ كابتن موثق (${activeCoach.SingleCoachId})`
                      : `● حساب كابتن نشط (${activeCoach.SingleCoachId}) — ظاهر في البحث`}
                  </span>
                  <span className="text-xs font-bold text-on-surface-variant">
                    {activeCoach.city} • الشارات النشطة: {activeCoach.badges.length}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      effectiveOffline
                        ? "bg-amber-100 text-amber-900 border border-amber-300"
                        : "bg-lime-tint text-primary border border-primary/20"
                    }`}
                  >
                    {effectiveOffline ? "أوفلاين" : "مزامن ✓"}
                  </span>
                </div>
                <h1 className="text-xl md:text-2xl font-black leading-snug text-on-surface mt-1.5">
                  أهلاً كابتن {activeCoach.fullNameAr}
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-black cursor-pointer shadow-xs transition-colors"
              >
                <Icon name="qr_code_scanner" size={17} />
                <span>مسح QR بالكاميرا</span>
              </button>
              <Link
                href={`/c/${activeCoach.slug}`}
                className="px-4 py-2.5 rounded-full bg-lime-tint text-primary hover:bg-primary/15 font-bold text-xs border border-primary/20 transition-colors"
              >
                {activeCoach.isVerifiedCoach ? "عرض ملفي العام بالشارات" : "عرض ملفي العام"}
              </Link>
              <Link
                href="/dashboard/athlete/settings"
                className="px-4 py-2.5 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface hover:text-primary text-xs font-bold border border-outline-variant transition-colors"
              >
                إعدادات البروفايل والصورة
              </Link>
              <button
                type="button"
                onClick={() => setBioModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface hover:text-primary text-xs font-bold border border-outline-variant transition-colors cursor-pointer"
              >
                <Icon name="edit" className="text-[14px]" />
                <span>{activeCoach.bioAr ? "تعديل النبذة المهنية" : "أضف نبذتك المهنية +"}</span>
              </button>
            </div>
          </section>
        )}

        {/* Real KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
            <span className="text-[11px] font-bold text-on-surface-variant">الباقات النشطة</span>
            <span className="text-2xl font-black text-primary tabular-nums">{activeSubscribersCount}</span>
          </div>
          <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
            <span className="text-[11px] font-bold text-on-surface-variant">إجمالي دفاتر الحصص</span>
            <span className="text-2xl font-black text-on-surface tabular-nums">{coachLedgers.length}</span>
          </div>
          <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
            <span className="text-[11px] font-bold text-on-surface-variant">الأندية المرتبطة</span>
            <span className="text-2xl font-black text-on-surface tabular-nums">{myApprovedLinks.length}</span>
          </div>
          <div className="rounded-2xl bg-surface-card border border-outline-variant p-4 flex flex-col gap-1">
            <span className="text-[11px] font-bold text-on-surface-variant">استفسارات واتساب</span>
            <span className="text-2xl font-black text-on-surface tabular-nums">{verifiedLeads.length}</span>
          </div>
        </div>

        {/* Workspace Tab Navigation */}
        <nav className="flex flex-wrap items-center gap-2 bg-surface-card p-2 rounded-2xl border border-outline-variant shadow-sm">
          {(
            [
              { id: "overview", label: "نظرة عامة وحضور QR", icon: "qr_code_scanner" },
              { id: "roster", label: `المشتركون والباقات (${coachLedgers.length})`, icon: "groups" },
              { id: "hosts", label: `الربط مع الأندية (${myApprovedLinks.length})`, icon: "hub" },
              { id: "skills", label: "الأرقام القياسية والمهارات", icon: "trophy" },
              { id: "jobs", label: "طلباتي للوظائف", icon: "work_outline" },
              { id: "profile", label: "ملفي والسيرة والمقالات", icon: "tune" },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:bg-lime-tint hover:text-primary"
                }`}
              >
                <Icon name={t.icon} size={16} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {activeCoach && !activeCoach.isVerifiedCoach && (
          <div className="rounded-2xl bg-lime-tint border border-primary/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Icon name="verified" size={20} className="text-primary shrink-0 mt-0.5" />
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-black text-on-surface">
                  ملفك منشور وظاهر الآن للسباحين في الرئيسية والبحث ودفتر الكباتن
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  التوثيق اختياري بالكامل، وإكماله يمنحك الشارة الخضراء وأولوية أعلى في نتائج
                  الظهور.
                </span>
              </div>
            </div>
            <Link
              href="/claim?mode=coach"
              className="shrink-0 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold text-center hover:bg-tertiary transition-colors"
            >
              توثيق الحساب (اختياري) ←
            </Link>
          </div>
        )}

        {statusMsg && (
          <div
            className={`rounded-2xl p-4 flex items-center justify-between border ${
              statusMsg.ok
                ? "bg-emerald-50 border-emerald-200 text-status-success"
                : "bg-error-container border-error/25 text-on-error-container"
            }`}
          >
            <span className="text-sm font-bold">{statusMsg.msg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="text-xs underline cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}

        {activeTab === "hosts" && (
          <CoachHostLinksPanel
            facilities={facilities}
            facilityLinks={facilityLinks}
            coachId={linkedCoachId}
            coachMemberCode={activeCoach?.SingleCoachId}
            coachNameAr={coachDisplayName}
            onRequestHostLink={requestCoachHostClubLink}
            onFeedback={setStatusMsg}
          />
        )}

        {activeTab === "overview" && (
          <>
            {/* Direct Manual Subscription Code Check-in Bar */}
            <section className="rounded-3xl bg-primary text-on-primary p-5 shadow-sm border border-primary/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-surface-card/15 text-on-primary flex items-center justify-center shrink-0">
                  <Icon name="keyboard" size={20} />
                </div>
                <div>
                  <h2 className="font-black text-sm text-on-primary">
                    خصم الحصة بإدخال كود الاشتراك يدوياً أو بمسح الـ QR
                  </h2>
                  <p className="text-xs text-on-primary/85 mt-0.5">
                    لحصصك الخاصة أو المجموعات المفوّض بمسحها داخل الأندية (مثل{" "}
                    <span className="font-mono font-bold text-on-primary">SUB-4821-08</span>).
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!manualSubCode.trim()) return;
                  const res = checkInBySubscriptionCode(
                    manualSubCode.trim(),
                    undefined,
                    manualSubNote.trim() || "حضور مسجل بواسطة الكابتن بكود الاشتراك",
                    linkedCoachId,
                    { scanSource: "coach_poolside" }
                  );
                  setStatusMsg({ ok: res.ok, msg: res.messageAr });
                  if (res.ok) {
                    setManualSubCode("");
                    setManualSubNote("");
                  }
                }}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <input
                  required
                  value={manualSubCode}
                  onChange={(e) => setManualSubCode(e.target.value)}
                  placeholder="SUB-XXXX-XX"
                  className="rounded-xl bg-surface-card/10 text-on-primary placeholder:text-on-primary/65 px-3.5 py-2.5 text-xs font-mono border border-surface-card/20 outline-none w-full sm:w-44"
                />
                <input
                  value={manualSubNote}
                  onChange={(e) => setManualSubNote(e.target.value)}
                  placeholder="ملاحظة الحصة (اختياري)"
                  className="rounded-xl bg-surface-card/10 text-on-primary placeholder:text-on-primary/65 px-3.5 py-2.5 text-xs border border-surface-card/20 outline-none w-full sm:w-44"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-surface-card text-deep-carbon text-xs font-black hover:bg-lime-tint shrink-0 cursor-pointer transition-colors"
                >
                  خصم حصة ✓
                </button>
              </form>
            </section>

            {/* Enroll Swimmer Card */}
            <form
              onSubmit={handleEnroll}
              className="bg-surface-card rounded-3xl p-6 shadow-sm flex flex-col gap-4 border border-outline-variant"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg font-black text-on-surface">
                    إضافة مشترك جديد وتوليد كود اشتراك متجدد (SUB-XXXX)
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    امسح QR السباح أو أدخل اسمه وكود عضويته لتفعيل باقة جديدة بحساب مية المنشأة
                    ومقابل التدريب شفافاً.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary text-on-primary text-xs font-bold hover:bg-tertiary cursor-pointer transition-colors"
                  >
                    <Icon name="qr_code_scanner" size={16} />
                    <span>مسح QR</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncingCloud}
                    onClick={async () => {
                      setSyncingCloud(true);
                      await syncLedgersFromServer();
                      setSyncingCloud(false);
                    }}
                    title="مزامنة الدفاتر من السحابة"
                    className="w-8 h-8 rounded-full bg-canvas-alabaster border border-outline-variant flex items-center justify-center text-primary hover:bg-lime-tint disabled:opacity-50 cursor-pointer"
                  >
                    <Icon name="sync" size={15} className={syncingCloud ? "animate-spin" : ""} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-on-surface">اسم السباح *</label>
                  <input
                    required={!matchedMember}
                    value={athleteNameInput}
                    onChange={(e) => setAthleteNameInput(e.target.value)}
                    placeholder={matchedMember?.fullNameAr || "اسم السباح المتدرب"}
                    className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-on-surface">
                    كود عضوية السباح أو الابن (اختياري)
                  </label>
                  <input
                    value={memberCode}
                    onChange={(e) => setMemberCode(e.target.value)}
                    placeholder="CAP-M-XXXX أو CAP-JR-XXXX"
                    className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 font-mono text-xs outline-none border border-outline-variant"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-on-surface">
                    مكان التدريب (النادي / المسبح)
                  </label>
                  <select
                    value={selectedFacId}
                    onChange={(e) => setSelectedFacId(e.target.value)}
                    className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant"
                  >
                    {facilities.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nameAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-bold text-on-surface">الحصص</label>
                    <select
                      value={sessionsCount}
                      onChange={(e) => setSessionsCount(Number(e.target.value) as 8 | 12 | 24)}
                      className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
                    >
                      <option value={8}>8 حصص</option>
                      <option value={12}>12 حصة</option>
                      <option value={24}>24 حصة</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-bold text-on-surface">مقابل التدريب (ج.م)</label>
                    <input
                      type="number"
                      min={0}
                      value={feeEgp}
                      onChange={(e) => setFeeEgp(e.target.value)}
                      placeholder="650"
                      className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-on-surface">اسم الباقة (اختياري)</label>
                <input
                  value={packageTitle}
                  onChange={(e) => setPackageTitle(e.target.value)}
                  placeholder={`مثال: باقة تأسيس ${sessionsCount} حصص`}
                  className="rounded-xl bg-canvas-alabaster px-3.5 py-2 text-xs outline-none border border-outline-variant"
                />
              </div>

              <div className="rounded-2xl bg-lime-tint border border-primary/25 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 text-on-surface">
                <div>
                  {enrollPricingPreview.hostLink ? (
                    <span>
                      مرتبط بـ <strong>{enrollPricingPreview.hostLink.displayNameAr}</strong> (
                      {enrollPricingPreview.hostLink.agreementType === "fixed_monthly"
                        ? "اتفاق شهري مقطوع"
                        : "مية بالحصة"}
                      )
                    </span>
                  ) : (
                    <span>حسبة ديناميكية حسب تسعير المية المحدد في المنشأة</span>
                  )}
                </div>
                <div className="font-black tabular-nums text-primary">
                  مية ({enrollPricingPreview.calc.waterTotalEgp} ج) + تدريب (
                  {enrollPricingPreview.calc.trainingFeeEgp} ج) = الإجمالي{" "}
                  {enrollPricingPreview.calc.netTotalEgp} ج.م
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-full bg-primary text-on-primary font-black text-xs hover:bg-tertiary shadow-sm cursor-pointer transition-colors"
              >
                تفعيل الباقة وإصدار كود الاشتراك والـ QR للسباح فوراً ✓
              </button>
            </form>
          </>
        )}

        {activeTab === "skills" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const chosenSwimmer = coachSwimmers.find((s) => s.id === pbSelectedAthleteId);
              const swimmerName =
                chosenSwimmer?.nameAr || pbSwimmerName.trim() || "سبّاح متدرب";
              const targetAthleteId = chosenSwimmer?.id || `athlete-${Date.now()}`;
              recordCoachSkillAndPB({
                athleteId: targetAthleteId,
                swimmerNameAr: swimmerName,
                eventTitleAr: pbEventTitle.trim() || "سباق حر",
                currentValue: Number(pbTimeSeconds) || 0,
                unitAr: pbUnitAr,
                coachNameAr: coachDisplayName,
                facilityNameAr:
                  facilities.find((f) => f.id === selectedFacId)?.nameAr || currentPersona.city,
                skills: {
                  athleteId: targetAthleteId,
                  evaluatedDateAr: "اليوم — تقييم الكابتن",
                  coachNameAr: coachDisplayName,
                  metrics: [
                    { labelAr: "التنفس والانسيابية", score: pbSkills[0] },
                    { labelAr: "ضربة الرجلين", score: pbSkills[1] },
                    { labelAr: "دوران الذراعين", score: pbSkills[2] },
                    { labelAr: "الغطس والدوران", score: pbSkills[3] },
                    { labelAr: "التحمل والسرعة", score: pbSkills[4] },
                  ],
                  coachFeedbackAr:
                    pbFeedbackNote.trim() ||
                    `تقييم موثق لقيمة ${pbTimeSeconds} ${pbUnitAr} في سباق ${pbEventTitle}.`,
                },
              });
              setStatusMsg({
                ok: true,
                msg: `تم تسجيل الرقم القياسي (${pbTimeSeconds} ${pbUnitAr}) والتقييم المهاري للسباح «${swimmerName}» ومزامنته لحسابه بنجاح!`,
              });
              setPbSwimmerName("");
              setPbEventTitle("");
              setPbTimeSeconds("");
              setPbFeedbackNote("");
            }}
            className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4"
          >
            <div>
              <h2 className="font-black text-lg text-on-surface">
                تسجيل رقم قياسي وتقييم مهاري موثق للسباح
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                أدخل الزمن أو المسافة وتقييم المهارات الخمس ليظهر مباشرة في سجل السباح وولي الأمر.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {coachSwimmers.length > 0 ? (
                <select
                  value={pbSelectedAthleteId}
                  onChange={(e) => setPbSelectedAthleteId(e.target.value)}
                  className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
                >
                  <option value="">اختر سبّاحاً من متدربيك (أو أدخل يدوياً)</option>
                  {coachSwimmers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameAr}
                    </option>
                  ))}
                </select>
              ) : null}
              {(!pbSelectedAthleteId || coachSwimmers.length === 0) && (
                <input
                  required={!pbSelectedAthleteId}
                  value={pbSwimmerName}
                  onChange={(e) => setPbSwimmerName(e.target.value)}
                  placeholder="اسم السباح"
                  className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
                />
              )}
              <input
                required
                value={pbEventTitle}
                onChange={(e) => setPbEventTitle(e.target.value)}
                placeholder="السباق / التمرين (50م حرة)"
                className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
              />
              <input
                required
                type="number"
                step="0.1"
                value={pbTimeSeconds}
                onChange={(e) => setPbTimeSeconds(e.target.value)}
                placeholder="القيمة (مثلاً: 31.8)"
                className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
              />
              <select
                value={pbUnitAr}
                onChange={(e) => setPbUnitAr(e.target.value)}
                className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs font-bold outline-none border border-outline-variant"
              >
                <option value="ثانية">الوحدة: ثانية (الأقل أسرع)</option>
                <option value="متر">الوحدة: متر</option>
                <option value="لفة">الوحدة: لفة</option>
                <option value="تكرار">الوحدة: تكرار</option>
                <option value="نقطة">الوحدة: نقطة</option>
              </select>
              <select
                value={pbRatingOverall}
                onChange={(e) => {
                  const v = Number(e.target.value) || 4;
                  setPbRatingOverall(e.target.value);
                  setPbSkills([v, v, v, v, v]);
                }}
                className="rounded-xl bg-canvas-alabaster px-3 py-2.5 text-xs outline-none border border-outline-variant"
              >
                <option value="5">التقييم العام: 5/5 ممتاز</option>
                <option value="4">التقييم العام: 4/5 متقدم</option>
                <option value="3">التقييم العام: 3/5 جيد</option>
              </select>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {["التنفس", "الرجلين", "الذراعين", "الدوران", "التحمل"].map((label, idx) => (
                <div key={label} className="flex flex-col gap-1 text-center">
                  <span className="text-[11px] font-bold text-on-surface-variant">{label}</span>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={pbSkills[idx]}
                    onChange={(e) => {
                      const next = [...pbSkills] as [number, number, number, number, number];
                      next[idx] = Math.max(1, Math.min(5, Number(e.target.value) || 3));
                      setPbSkills(next);
                    }}
                    className="rounded-xl bg-canvas-alabaster py-2 text-center text-xs font-bold border border-outline-variant"
                  />
                </div>
              ))}
            </div>
            <input
              value={pbFeedbackNote}
              onChange={(e) => setPbFeedbackNote(e.target.value)}
              placeholder="ملاحظة الكابتن للسباح أو ولي الأمر (اختياري)"
              className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs outline-none border border-outline-variant"
            />
            <button
              type="submit"
              className="py-3 rounded-full bg-primary text-on-primary font-black text-xs hover:bg-tertiary cursor-pointer transition-colors"
            >
              اعتماد التوقيت والتقييم للسباح ✓
            </button>
          </form>
        )}

        {activeTab === "roster" && (
          <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-on-surface">
                  قائمة متدربي الكابتن وأكواد اشتراكاتهم ({visibleLedgers.length}) • استفسارات
                  واتساب ({verifiedLeads.length})
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  تظهر هنا حالة خصم الحصص حسب صلاحية كل نادٍ (مباشر من البوابة أو بتفويض مسح للمدرب).
                </p>
              </div>
              <Link
                href="/dashboard/ledger"
                className="text-xs font-bold text-primary hover:underline shrink-0"
              >
                فتح سجل الحصص الكامل ←
              </Link>
            </div>

            {myApprovedLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRosterGroupFilter("all")}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                    rosterGroupFilter === "all"
                      ? "bg-primary text-on-primary"
                      : "bg-canvas-alabaster text-on-surface-variant hover:bg-lime-tint"
                  }`}
                >
                  الكل ({coachLedgers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRosterGroupFilter("private")}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                    rosterGroupFilter === "private"
                      ? "bg-primary text-on-primary"
                      : "bg-canvas-alabaster text-on-surface-variant hover:bg-lime-tint"
                  }`}
                >
                  متدربون خاصون ({coachLedgers.filter((l) => !l.linkedEntityId).length})
                </button>
                {myApprovedLinks.map((lnk) => (
                  <button
                    key={lnk.id}
                    type="button"
                    onClick={() => setRosterGroupFilter(lnk.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                      rosterGroupFilter === lnk.id
                        ? "bg-primary text-on-primary"
                        : "bg-canvas-alabaster text-on-surface-variant hover:bg-lime-tint"
                    }`}
                  >
                    {lnk.facilityNameAr || lnk.displayNameAr}
                  </button>
                ))}
              </div>
            )}

            {visibleLedgers.length === 0 ? (
              <ScreenEmptyState
                icon="groups"
                titleAr="لا توجد دفاتر متدربين مطابقة حالياً"
                descriptionAr="امسح كود عضوية السبّاح أو فعّل له باقة جديدة لتظهر هنا مباشرة."
                actionLabelAr="إضافة مشترك جديد"
                onAction={() => setActiveTab("overview")}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {visibleLedgers.map((l) => {
                  const isExpired = Boolean(
                    l.isCodeExpired || l.status === "completed" || l.completedSessions >= l.totalSessions
                  );
                  const perm = getLedgerScanPermission(l);
                  const lastCheckin = l.checkins[l.checkins.length - 1];
                  return (
                    <div
                      key={l.id}
                      className="rounded-2xl bg-canvas-alabaster p-4 flex flex-col justify-between gap-2.5 border border-outline-variant"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Link
                              href={`/dashboard/ledger?id=${l.id}`}
                              className="font-black text-sm text-on-surface hover:text-primary truncate"
                            >
                              {l.athleteNameAr}
                            </Link>
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-black border ${
                                isExpired
                                  ? "bg-error-container text-on-error-container border-error/25 line-through"
                                  : "bg-lime-tint text-primary border-primary/25"
                              }`}
                            >
                              {l.subscriptionCode || l.ledgerCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-on-surface-variant truncate mt-0.5">
                            {l.facilityNameAr} • {l.completedSessions} من {l.totalSessions} حصص
                          </div>
                          {lastCheckin && (
                            <div className="text-[10px] text-primary mt-0.5">
                              آخر حضور: {lastCheckin.dateAr}
                              {lastCheckin.scannedByNameAr ? ` (${lastCheckin.scannedByNameAr})` : ""}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                        {!isExpired ? (
                          perm.canScan ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = checkInSession(
                                  l.id,
                                  l.pinCode,
                                  "qr_scan",
                                  "حضور مسجل بواسطة الكابتن",
                                  { scanSource: "coach_poolside" }
                                );
                                setStatusMsg({ ok: res.ok, msg: res.messageAr });
                              }}
                              className="px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold hover:bg-tertiary cursor-pointer transition-colors"
                            >
                              خصم حصة ✓
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant text-[10px] font-bold">
                              <Icon name="lock" size={12} />
                              يُمسح عند بوابة المنشأة
                            </span>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const res = renewSwimmerSubscription({
                                ledgerId: l.id,
                                totalSessions: l.totalSessions,
                                packageTitleAr: l.packageTitleAr,
                              });
                              setStatusMsg({ ok: res.ok, msg: res.messageAr });
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-tertiary text-on-primary text-xs font-bold hover:bg-primary cursor-pointer transition-colors"
                          >
                            تجديد بكود جديد ↻
                          </button>
                        )}
                        <Link
                          href={`/dashboard/ledger?id=${l.id}`}
                          className="text-[11px] font-bold text-primary hover:underline"
                        >
                          تفاصيل الدفتر ←
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === "jobs" && <CoachJobsTab onFeedback={setStatusMsg} />}

        {activeTab === "profile" && (
          <div className="flex flex-col gap-5">
            <CoachCvManager onFeedback={setStatusMsg} />
            <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-3">
              <h2 className="font-black text-base text-on-surface">
                تحديث النبذة والسيرة المهنية للكابتن
              </h2>
              <textarea
                rows={3}
                value={bioDraft}
                onChange={(e) => setBioDraft(e.target.value)}
                placeholder="اكتب نبذتك المهنية وتخصصك وخبراتك في السباحة..."
                className="rounded-xl bg-canvas-alabaster p-3 text-xs outline-none border border-outline-variant leading-relaxed"
              />
              <button
                type="button"
                onClick={() => {
                  if (!bioDraft.trim()) {
                    setStatusMsg({ ok: false, msg: "يرجى كتابة النبذة المهنية أولاً قبل الحفظ." });
                    return;
                  }
                  if (activeCoach) {
                    const res = validateAndSaveCoachBio(activeCoach.id, bioDraft);
                    setStatusMsg({ ok: res.ok, msg: res.messageAr });
                  } else {
                    updateCurrentPersonaProfile({ bioAr: bioDraft.trim() });
                    setStatusMsg({
                      ok: true,
                      msg: "تم تحديث وحفظ النبذة المهنية في ملفك ✓",
                    });
                  }
                }}
                className="w-fit px-6 py-2.5 rounded-full bg-primary text-on-primary font-bold text-xs hover:bg-tertiary cursor-pointer transition-colors"
              >
                حفظ النبذة في ملفي العام ✓
              </button>
            </section>

            <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
              <div>
                <h2 className="text-lg font-black text-on-surface">
                  بطاقات عروض الحصص والمواعيد والأسعار على ملفي العام
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  أضف أي عدد من بطاقات المواعيد والأسعار لكل فئة أو توقيت (الساعة، مدة الحصة، السعر،
                  والتفاصيل).
                </p>
              </div>
              <DynamicScheduleCardsBuilder
                mode="coach"
                targetId={activeCoach?.id}
                coachOffers={activeCoach?.sessionOffers || []}
                onFeedback={setStatusMsg}
              />
            </section>

            <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant">
              <AuthorArticlesManager
                authorType="coach"
                authorEntityId={activeCoach?.id}
                authorSlug={activeCoach?.slug}
                authorNameAr={coachDisplayName}
                authorRoleAr={activeCoach?.titleAr || currentPersona.personaTitleAr}
                onFeedback={setStatusMsg}
              />
            </section>
          </div>
        )}
      </div>

      <QrCameraScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        scopeCoachId={linkedCoachId}
        onLedgerCheckedIn={(_ledgerId, messageAr) => {
          setStatusMsg({ ok: true, msg: messageAr });
        }}
        onMemberDetectedForEnroll={({ memberCode: detectedCode, athleteNameAr }) => {
          setActiveTab("overview");
          setMemberCode(detectedCode);
          if (athleteNameAr) setAthleteNameInput(athleteNameAr);
          setStatusMsg({
            ok: true,
            msg: `تم مسح كود العضوية ${detectedCode}${
              athleteNameAr ? ` (${athleteNameAr})` : ""
            } — اضغط تفعيل لإصدار كود الاشتراك فوراً.`,
          });
        }}
      />
      <BioEditorModal
        open={bioModalOpen}
        onClose={() => setBioModalOpen(false)}
        initialBio={activeCoach?.bioAr || currentPersona.bioAr || ""}
        titleAr="النبذة والسيرة المهنية للكابتن"
        subtitleAr="تظهر نبذتك في بطاقة الكابتن وصفحتك العامة للمتدربين وأولياء الأمور"
        placeholderAr="مدرب سباحة معتمد بخبرة 6 سنوات في تأسيس الأطفال وتصحيح التكنيك..."
        suggestionsAr={[
          "مدرب سباحة معتمد متخصص في تأسيس الأطفال وكسر حاجز الخوف بالماء",
          "كابتن إعداد سباحي بطولات • تصحيح تكنيك الحرة والفراشة والصدر",
          "مدرب سباحة وإنقاذ مائي معتمد • تدريب فردي وجماعي لجميع الأعمار",
        ]}
        onSave={(bio) => {
          if (!bio) {
            return { ok: false, messageAr: "يرجى كتابة النبذة المهنية أولاً قبل الحفظ." };
          }
          setBioDraft(bio);
          if (activeCoach) {
            const res = validateAndSaveCoachBio(activeCoach.id, bio);
            setStatusMsg({ ok: res.ok, msg: res.messageAr });
            return { ok: res.ok, messageAr: res.messageAr };
          }
          const res = updateCurrentPersonaProfile({ bioAr: bio });
          if (res.ok) {
            setStatusMsg({ ok: true, msg: "تم تحديث وحفظ النبذة المهنية في ملفك ✓" });
          }
          return res;
        }}
      />
    </div>
  );
}
