"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCaptenly } from "@/context/CaptenlyContext";
import { Icon } from "@/components/Icon";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import { AvatarUploader } from "@/components/editorial/AvatarUploader";
import { AthleteProfileSocialEditor } from "@/components/editorial/AthleteProfileSocialEditor";
import { BioEditorModal } from "@/components/editorial/BioEditorModal";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";
import { isMemberAccountRole } from "@/types/captenly";

export default function SettingsHubPage() {
  const router = useRouter();
  const {
    currentPersona,
    updateCurrentPersonaProfile,
    facilities,
    updateFacilityHeroImage,
    userLocation,
    userSettings,
    setLocationModalOpen,
    minorAthletes,
    isAuthenticated,
    myStaffAssignments,
    activeStaffAssignment,
    switchToStaffMode,
    respondToStaffInvitation,
    signOutToGuest,
    deleteCurrentAccount,
  } = useCaptenly();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmDeleteChecked, setConfirmDeleteChecked] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [showDeletePasswordFallback, setShowDeletePasswordFallback] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const [bioSavedNotice, setBioSavedNotice] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("editBio") === "1") {
      setBioModalOpen(true);
    }
  }, []);

  const needsPasswordInput = currentPersona.authProvider !== "google" || showDeletePasswordFallback;

  const handleConfirmDelete = async () => {
    if (!confirmDeleteChecked) return;
    if (needsPasswordInput && !deletePassword.trim()) {
      setDeleteError("يرجى إدخال كلمة المرور الحالية لتأكيد حذف الحساب.");
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await deleteCurrentAccount({
        confirmDelete: true,
        ...(deletePassword ? { password: deletePassword } : {}),
      });
      if (res.ok) {
        router.push("/");
      } else {
        if (res.error === "reauth_required") {
          setShowDeletePasswordFallback(true);
        }
        setDeleteError(
          res.messageAr || "حدث خطأ أثناء حذف الحساب من الخادم. يرجى المحاولة مرة أخرى."
        );
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen
        titleAr="إعدادات الحساب وصورة البروفايل"
        descriptionAr="سجّل دخولك أو أنشئ حسابك على Captenly لإدارة صورتك الشخصية، بياناتك، وإعدادات الأمان."
      />
    );
  }

  const isFacility = currentPersona.role === "facility_manager";
  const isCoach = currentPersona.role === "coach";
  const dashboardHref = isFacility
    ? "/dashboard/facility"
    : isCoach
    ? "/dashboard/coach"
    : "/dashboard/athlete";
  const dashboardLabel = isFacility
    ? "لوحة إدارة المنشأة"
    : isCoach
    ? "لوحة الكابتن"
    : "ملفي الرياضي والجواز";

  const settingsLinks = [
    ...(isMemberAccountRole(currentPersona.role)
      ? [
          {
            href: "/dashboard/athlete/settings/family",
            titleAr: "إدارة العائلة والأبناء (اختياري)",
            descAr: "بيانات الأبناء وموافقات ولي الأمر ومتابعة سجلاتهم الرياضية",
            icon: "family_restroom",
            badgeAr: `${minorAthletes.length} مسجلين`,
            badgeColor: "bg-lime-tint text-primary border border-primary/20",
          },
        ]
      : []),
    {
      href: "/dashboard/athlete/settings/notifications",
      titleAr: "تفضيلات الإشعارات داخل المنصة",
      descAr: "تنبيهات حضور الحصص، قرب انتهاء الباقة (قبل أسبوع من الحصص)، وانتهاء الاشتراك (واتساب الآلي مؤجل)",
      icon: "notifications",
      badgeAr:
        userSettings.notifyWhatsappSessions || userSettings.notifyWhatsappRenewals
          ? "إشعارات المنصة مفعّلة"
          : "متوقفة",
      badgeColor:
        userSettings.notifyWhatsappSessions || userSettings.notifyWhatsappRenewals
          ? "bg-lime-tint text-primary"
          : "bg-canvas-alabaster text-on-surface-variant",
    },
    {
      href: "/dashboard/athlete/settings/security",
      titleAr: "الخصوصية والأمان وكلمة المرور",
      descAr: "تأكيد رقم الهاتف، إعدادات الخصوصية الافتراضية، وتنزيل نسخة من بياناتك",
      icon: "shield_lock",
      badgeAr: currentPersona.phone ? "رقم مؤكد" : "حماية الحساب",
      badgeColor: currentPersona.phone
        ? "bg-lime-tint text-primary"
        : "bg-canvas-alabaster text-on-surface-variant",
    },
    {
      href: "/dashboard/athlete/settings/history",
      titleAr: "أرشيف الإيصالات والاشتراكات السابقة",
      descAr: "سجل الحوالات (إنستاباي وفودافون كاش) وإيصالات الدفع الموثقة للأكاديميات",
      icon: "receipt_long",
      badgeAr: "أرشيف دائم",
      badgeColor: "bg-canvas-alabaster text-on-surface-variant",
    },
  ];

  const isIdentityVerified = Boolean(
    currentPersona.phone || currentPersona.linkedFacilityId || currentPersona.linkedCoachId
  );
  const linkedFacility = currentPersona.linkedFacilityId
    ? facilities.find((f) => f.id === currentPersona.linkedFacilityId)
    : undefined;

  return (
    <div className="min-h-screen bg-canvas-alabaster">
      <div className="flex w-full max-w-4xl mx-auto px-margin lg:px-6 pt-6 pb-16 flex-col gap-6" dir="rtl">
        {/* 1. Page Header & Identity Card */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-cairo font-bold text-section-title text-on-surface">
              {isFacility
                ? "إعدادات الحساب والمنشأة"
                : isCoach
                ? "إعدادات الحساب والملف التدريبي"
                : "إعدادات الحساب والملف الرياضي"}
            </h1>
            <p className="text-body-compact text-on-surface-variant mt-0.5">
              {isMemberAccountRole(currentPersona.role)
                ? "إدارة بيانات العائلة، تفضيلات الإشعارات، والخصوصية الرقمية"
                : "إدارة بيانات الحساب، تفضيلات الإشعارات، والخصوصية الرقمية"}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 text-micro-caption font-extrabold">
            الحساب: {currentPersona.shortLabelAr}
          </span>
        </div>

        {/* 1.5 Bio Card (First Interactive Item at Top of Settings, Popup Modal Trigger) */}
        <div className="w-full bg-surface-card rounded-[24px] p-5 border border-primary/20 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-lime-tint text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <Icon name="edit_note" className="text-[22px]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-cairo font-bold text-sm text-on-surface">
                  النبذة التعريفية لحسابك
                </h2>
                {bioSavedNotice && (
                  <span className="px-2.5 py-0.5 rounded-full bg-lime-tint text-primary border border-primary/20 text-[11px] font-bold">
                    تم حفظ النبذة ✓
                  </span>
                )}
              </div>
              {currentPersona.bioAr ? (
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed line-clamp-2">
                  {currentPersona.bioAr}
                </p>
              ) : (
                <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                  أضف نبذة تعريفية قصيرة تعبّر عنك في مجتمع السباحة لتظهر في أعلى ملفك.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBioModalOpen(true)}
            className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-xs shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Icon name={currentPersona.bioAr ? "edit" : "add"} className="text-[15px]" />
            <span>{currentPersona.bioAr ? "تعديل النبذة" : "إضافة نبذة تعريفية +"}</span>
          </button>
        </div>

        {/* 2. Identity Snapshot Card */}
        <div className="w-full bg-surface-card rounded-[24px] p-5 md:p-6 border border-outline-variant shadow-sm relative overflow-hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <AvatarUploader size="lg" labelAr="تغيير الصورة الشخصية" />
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-cairo font-bold text-card-title text-on-surface">
                  {currentPersona.fullNameAr}
                </h2>
                {isIdentityVerified && (
                  <span className="px-2 py-0.5 rounded-full bg-lime-tint text-primary text-micro-caption font-extrabold">
                    موثق ✓
                  </span>
                )}
              </div>
              <p className="text-body-compact text-on-surface-variant">
                {currentPersona.personaTitleAr}
                {currentPersona.phone ? ` • ${currentPersona.phone}` : ""}
              </p>
              <div className="flex items-center gap-2 text-micro-caption text-on-surface-variant pt-0.5">
                <Icon name="location_on" className="text-[15px] text-primary" />
                <span>
                  {userLocation.isSpecified
                    ? `النطاق: ${userLocation.city} (${userLocation.governorate})`
                    : "النطاق: كل مصر (نطاق مفتوح)"}
                </span>
                <button
                  type="button"
                  onClick={() => setLocationModalOpen(true)}
                  className="text-primary font-bold hover:underline mr-1"
                >
                  تغيير
                </button>
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
            <Link
              href={dashboardHref}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-body-compact text-center transition-colors shadow-sm"
            >
              {dashboardLabel}
            </Link>
            <Link
              href="/auth"
              className="flex-1 sm:flex-none px-4 py-2 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface hover:text-primary border border-outline-variant font-bold text-body-compact text-center transition-colors"
            >
              تسجيل الدخول بحساب آخر
            </Link>
          </div>
        </div>

        {/* Linked Facility Cover/Logo Card (for facility owners/admins) */}
        {linkedFacility && (
          <div className="w-full bg-surface-card rounded-[24px] p-5 md:p-6 border border-primary/20 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <AvatarUploader
                size="lg"
                shape="rounded"
                initialUrl={linkedFacility.heroImage}
                titleAr="ضبط وتكبير شعار أو صورة المنشأة"
                labelAr="تغيير صورة المنشأة"
                onLocalSelect={(dataUrl) =>
                  updateFacilityHeroImage(linkedFacility.id, dataUrl)
                }
              />
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-lime-tint text-primary text-[11px] font-extrabold">
                  <Icon name="pool" className="text-[13px]" />
                  <span>شعار وصورة المنشأة العامة</span>
                </span>
                <h3 className="font-cairo font-bold text-base text-on-surface">
                  {linkedFacility.nameAr}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  تظهر هذه الصورة في كروت البحث والصفحة العامة للمنشأة، بينما الصورة بالأعلى تخص حسابك الشخصي.
                </p>
              </div>
            </div>
            <Link
              href={`/academy/${linkedFacility.slug}`}
              className="w-full sm:w-auto px-4 py-2.5 rounded-full bg-lime-tint hover:bg-lime-tint/80 text-primary font-bold text-xs text-center transition-colors shrink-0"
            >
              معاينة صفحة المنشأة ←
            </Link>
          </div>
        )}

        {/* Staff Role Account Switcher inside Settings */}
        {(myStaffAssignments.length > 0 || activeStaffAssignment) && (
          <div className="w-full bg-lime-tint/80 rounded-2xl p-5 border border-primary/25 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-cairo font-bold text-sm text-on-surface flex items-center gap-2">
                  <Icon name="swap_horiz" className="text-[18px] text-primary" />
                  <span>تبديل الحساب الوظيفي بالمنشأة</span>
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {activeStaffAssignment
                    ? `أنت تعمل حالياً بصلاحية «${activeStaffAssignment.roleTitleAr}» في ${activeStaffAssignment.facilityNameAr}.`
                    : "يمكنك قبول دعوات الإدارة أو التبديل لواجهة المنشأة لأداء مهامك الوظيفية بصلاحياتك المحددة."}
                </p>
              </div>
              {activeStaffAssignment && (
                <button
                  type="button"
                  onClick={() => switchToStaffMode(null)}
                  className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold shrink-0"
                >
                  العودة لحسابي الشخصي ↩
                </button>
              )}
            </div>

            {!activeStaffAssignment && (
              <div className="flex flex-col gap-2">
                {myStaffAssignments.map((st) =>
                  st.invitationStatus === "pending" ? (
                    <div
                      key={st.id}
                      className="rounded-xl bg-surface-card p-3 border border-primary/20 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="text-xs">
                        <span className="font-bold text-on-surface">
                          دعوة وظيفية: {st.roleTitleAr}
                        </span>{" "}
                        <span className="text-on-surface-variant">({st.facilityNameAr})</span>
                      </div>
                      <div className="flex items-center gap-2">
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
                    </div>
                  ) : (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        switchToStaffMode(st.id);
                        router.push("/dashboard/facility");
                      }}
                      className="w-fit px-4 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold"
                    >
                      التبديل لوظيفة: {st.roleTitleAr} ({st.facilityNameAr}) ←
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. Settings Navigation Sub-Pages Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {settingsLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="bg-surface-card rounded-[20px] p-5 border border-outline-variant shadow-sm hover:border-primary/35 hover:shadow-md transition-all flex flex-col justify-between group gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-12 h-12 rounded-2xl bg-lime-tint text-primary flex items-center justify-center transition-colors shrink-0">
                  <Icon name={link.icon} className="text-[22px]" />
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${link.badgeColor}`}>
                  {link.badgeAr}
                </span>
              </div>

              <div>
                <h3 className="font-cairo font-bold text-card-title text-on-surface group-hover:text-primary transition-colors">
                  {link.titleAr}
                </h3>
                <p className="text-micro-caption text-on-surface-variant mt-1 leading-relaxed">
                  {link.descAr}
                </p>
              </div>

              <div className="flex items-center justify-between text-micro-caption font-bold text-primary pt-2 border-t border-outline-variant">
                <span>فتح الإعدادات</span>
                <Icon name="arrow_forward" className="text-[16px] rtl:rotate-180 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          ))}
        </div>

        {/* 4. Bio & Social Links Editor */}
        <AthleteProfileSocialEditor />

        {/* 5. Legal, Child Safety & Verification Standards */}
        <div className="bg-surface-card rounded-[24px] p-5 md:p-6 border border-outline-variant shadow-sm flex flex-col gap-3">
          <div>
            <h3 className="font-cairo font-bold text-card-title-sm text-on-surface">
              الخصوصية والشروط ومعايير التوثيق
            </h3>
            <p className="text-micro-caption text-on-surface-variant mt-0.5">
              يمكنك مراجعة سياسة الخصوصية والشروط والأحكام ومعايير شارات التوثيق في أي وقت.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              { href: "/privacy", icon: "shield", label: "الخصوصية وحماية القُصّر" },
              { href: "/terms", icon: "gavel", label: "الشروط والأحكام" },
              { href: "/badges", icon: "verified", label: "معايير الشارات والتوثيق" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl bg-canvas-alabaster hover:bg-lime-tint border border-outline-variant hover:border-primary/25 text-xs font-bold text-on-surface hover:text-primary transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon name={item.icon} className="text-[16px] text-primary shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                <Icon name="chevron_left" className="text-[15px] text-on-surface-variant shrink-0" />
              </Link>
            ))}
          </div>
        </div>

        {/* 6. Discreet Self-Upgrade Section (Athlete / Parent only, zero public ads) */}
        {!isFacility && !isCoach && (
          <div className="p-5 rounded-[24px] bg-surface-card border border-outline-variant shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-cairo font-bold text-card-title-sm text-on-surface">
                ترقية الحساب (كابتن معتمد أو إدارة منشأة / نادي / مدرسة)
              </h3>
              <p className="text-micro-caption text-on-surface-variant mt-0.5">
                التوثيق مخصص فقط للكباتن والمنشآت والأندية والأكاديميات والمدارس — حساب السبّاح وولي الأمر يعمل مباشرة دون حاجة لتوثيق.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Link
                href="/claim?mode=coach"
                className="px-4 py-2 rounded-full bg-lime-tint hover:bg-lime-tint/80 text-primary text-xs font-bold border border-primary/20 transition-colors"
              >
                توثيق حساب كابتن
              </Link>
              <Link
                href="/claim"
                className="px-4 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold shadow-sm transition-colors"
              >
                إدارة منشأة / نادي / مدرسة
              </Link>
            </div>
          </div>
        )}

        {/* 7. Sign Out & Permanent Account Deletion (M11 Explicit Confirmation) */}
        <div className="p-5 rounded-[24px] bg-surface-card border border-error/25 shadow-sm flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-cairo font-bold text-card-title-sm text-on-surface">
                الجلسة وحذف الحساب
              </h3>
              <p className="text-micro-caption text-on-surface-variant mt-0.5 leading-relaxed">
                تسجيل الخروج يحفظ حسابك وكافة عملياتك كما هي عند عودتك. حذف الحساب يمسح الحساب وجميع السجلات نهائياً.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                disabled={signingOut}
                onClick={async () => {
                  if (signingOut) return;
                  setSigningOut(true);
                  try {
                    await signOutToGuest();
                    window.location.assign("/");
                  } finally {
                    setSigningOut(false);
                  }
                }}
                className="px-4 py-2 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface text-xs font-bold border border-outline-variant transition-colors cursor-pointer disabled:opacity-50"
              >
                {signingOut ? "جاري الخروج..." : "تسجيل الخروج"}
              </button>
              {!confirmDeleteOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteChecked(false);
                    setDeletePassword("");
                    setDeleteError(null);
                    setShowDeletePasswordFallback(false);
                    setConfirmDeleteOpen(true);
                  }}
                  className="px-4 py-2 rounded-full bg-status-danger text-on-primary text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  حذف الحساب نهائياً
                </button>
              )}
            </div>
          </div>

          {confirmDeleteOpen && (
            <div className="p-4 rounded-xl bg-error-container border border-error/25 flex flex-col gap-3">
              <p className="text-xs font-bold text-on-error-container">
                سيتم حذف حسابك وكل عملياتك وسجلاتك المحفوظة نهائياً ولا يمكن استرجاعها.
              </p>
              {needsPasswordInput && (
                <div className="space-y-1">
                  <label
                    htmlFor="settings-delete-password"
                    className="block text-micro-caption font-bold text-on-error-container"
                  >
                    كلمة المرور الحالية (مطلوبة لتأكيد الحذف)
                  </label>
                  <input
                    id="settings-delete-password"
                    type="password"
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="أدخل كلمة المرور الحالية"
                    className="w-full max-w-sm px-3 py-2 rounded-xl border border-outline-variant bg-surface-card text-xs text-on-surface"
                  />
                </div>
              )}
              <label className="inline-flex items-start gap-2 text-xs font-bold text-on-error-container cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmDeleteChecked}
                  onChange={(e) => setConfirmDeleteChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-status-danger rounded"
                />
                <span>أفهم وأؤكد رغبتي في حذف الحساب وجميع السجلات نهائياً</span>
              </label>
              {deleteError && (
                <p className="text-xs font-bold text-status-danger">{deleteError}</p>
              )}
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  disabled={deletingAccount || !confirmDeleteChecked}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-full bg-status-danger text-on-primary text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  {deletingAccount
                    ? "جاري الحذف..."
                    : "تأكيد حذف الحساب وجميع البيانات نهائياً"}
                </button>
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => {
                    setConfirmDeleteOpen(false);
                    setConfirmDeleteChecked(false);
                    setDeletePassword("");
                    setDeleteError(null);
                    setShowDeletePasswordFallback(false);
                  }}
                  className="px-4 py-2 rounded-full bg-surface-card text-on-surface border border-outline-variant text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 8. Platform Info, Verification Standards & Legal Docs (Moved from mobile footer) */}
        <section
          aria-labelledby="settings-about-captenly"
          className="p-5 md:p-6 rounded-[24px] bg-surface-card border border-outline-variant shadow-xs flex flex-col gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <CaptenlyImage
                alt="شعار كابتنلي"
                width={148}
                height={36}
                loading="lazy"
                className="h-9 w-auto object-contain self-start"
                src="/images/logo/captenly-logo-horizontal-dark.png"
              />
              <h2
                id="settings-about-captenly"
                className="font-cairo font-bold text-card-title-sm text-primary"
              >
                اختار صح.. وثّق تطورك.. واحفظ حقك
              </h2>
              <p className="text-micro-caption text-on-surface-variant leading-relaxed">
                عن كابتنلي — 0% عمولة وساطة، ودفتر حصص QR أوفلاين عند المسبح.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-lime-tint text-primary font-badge-label text-[11px]">
                <Icon name="verified" className="text-[14px]" />
                <span>معايير التدريب والإنقاذ المائي ✓</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-badge-label text-[11px] border border-outline-variant">
                <Icon name="shield" className="text-[14px] text-primary" />
                <span>خصوصية وحماية البيانات ✓</span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-outline-variant">
            {[
              { href: "/about", label: "عن منصة كابتنلي", icon: "info" },
              { href: "/badges", label: "معايير توثيق الكباتن والمنشآت", icon: "verified" },
              { href: "/magazine", label: "المجلة والأدلة الرياضية", icon: "article" },
              { href: "/support", label: "مركز الدعم والوثائق", icon: "help" },
              { href: "/privacy", label: "الخصوصية وحماية القُصّر", icon: "shield" },
              { href: "/terms", label: "الشروط والأحكام", icon: "description" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-2 rounded-2xl bg-canvas-alabaster hover:bg-lime-tint border border-outline-variant px-3.5 py-3 text-xs font-bold text-on-surface hover:text-primary transition-colors"
              >
                <Icon name={item.icon} className="text-[17px] text-primary shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <BioEditorModal
        open={bioModalOpen}
        onClose={() => setBioModalOpen(false)}
        initialBio={currentPersona.bioAr || ""}
        onSave={(bio) => {
          const res = updateCurrentPersonaProfile({ bioAr: bio });
          if (res.ok) {
            setBioSavedNotice(true);
            setTimeout(() => setBioSavedNotice(false), 3000);
          }
          return res;
        }}
      />
    </div>
  );
}
