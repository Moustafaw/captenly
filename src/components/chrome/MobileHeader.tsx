"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { isChromeless } from "./chromeRoutes";
import { GoogleMark, GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import { useBackButtonDismiss } from "@/hooks/useBackButtonDismiss";
import { GlobalSearchBar } from "./GlobalSearchBar";

export function MobileHeader() {
  const pathname = usePathname() || "/";
  const {
    userLocation,
    setLocationModalOpen,
    unreadNotificationsCount,
    savedFavoriteIds,
    currentPersona,
    isAuthenticated,
    openAuthGateModal,
    effectiveOffline,
    signOutToGuest,
    myStaffAssignments,
    activeStaffAssignment,
    switchToStaffMode,
    respondToStaffInvitation,
  } = useCaptenly();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useBackButtonDismiss(sheetOpen, () => setSheetOpen(false), "mobile-header-drawer");
  useBackButtonDismiss(searchSheetOpen, () => setSearchSheetOpen(false), "mobile-search-sheet");

  useEffect(() => {
    setSheetOpen(false);
    setSearchSheetOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  if (isChromeless(pathname)) return null;

  return (
    <>
      <header className="lg:hidden sticky top-0 z-40 w-full bg-surface-card/95 backdrop-blur-md border-b border-border-hairline shadow-sm">
        {effectiveOffline && (
          <div className="bg-amber-50 text-status-warning border-b border-border-hairline px-margin py-1 flex items-center justify-between gap-2 text-[11px] font-bold">
            <div className="flex items-center gap-1.5">
              <Icon name="wifi_off" className="text-[14px]" />
              <span>غير متصل — دفتر QR يعمل محلياً</span>
            </div>
            <span className="w-2 h-2 rounded-full bg-status-warning" />
          </div>
        )}
        <div className="h-[58px] px-margin flex items-center justify-between gap-1.5">
          <Link href="/" className="relative z-10 shrink-0 flex items-center cursor-pointer">
            <CaptenlyImage
              src="/images/logo/captenly-logo-horizontal-dark.png"
              alt="كابتنلي"
              width={136}
              height={32}
              priority
              className="h-6 w-auto object-contain"
            />
          </Link>

          <button
            type="button"
            onClick={() => setLocationModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-full bg-lime-tint/70 border border-border-hairline text-on-surface text-[11px] font-bold shrink-0 max-w-[125px] hover:border-primary/40 transition-colors"
          >
            <Icon name="location_on" className="text-primary text-[13px] shrink-0" />
            <span className="truncate whitespace-nowrap">
              {userLocation.isSpecified ? userLocation.city : "كل مصر"}
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSearchSheetOpen(true)}
              aria-label="البحث الشامل في مصر"
              className="w-8 h-8 rounded-full bg-canvas-alabaster border border-border-hairline text-on-surface hover:bg-lime-tint hover:text-primary flex items-center justify-center transition-colors"
            >
              <Icon name="search" className="text-[17px]" />
            </button>
            {isAuthenticated ? (
              <>
                {activeStaffAssignment && (
                  <Link
                    href="/dashboard/facility"
                    className="px-2 py-1 rounded-full bg-primary text-on-primary text-[10px] font-bold whitespace-nowrap"
                  >
                    وضع موظف ✓
                  </Link>
                )}
                {effectiveOffline && (
                  <Link
                    href="/dashboard/ledger"
                    aria-label="وضع الأوفلاين"
                    className="w-8 h-8 rounded-full bg-amber-100 text-status-warning flex items-center justify-center"
                  >
                    <Icon name="wifi_off" className="text-[15px]" />
                  </Link>
                )}

                <Link
                  href="/favorites"
                  aria-label={savedFavoriteIds.length > 0 ? `المفضلة (${savedFavoriteIds.length})` : "المفضلة"}
                  className="relative w-8 h-8 rounded-full bg-canvas-alabaster border border-border-hairline text-on-surface hover:bg-lime-tint hover:text-primary flex items-center justify-center transition-colors"
                >
                  <Icon name="bookmark" className="text-[17px]" />
                  {savedFavoriteIds.length > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-on-primary text-[9px] font-bold flex items-center justify-center"
                    >
                      {savedFavoriteIds.length}
                    </span>
                  )}
                </Link>

                <Link
                  href="/notifications"
                  aria-label={unreadNotificationsCount > 0 ? `الإشعارات (${unreadNotificationsCount})` : "الإشعارات"}
                  className="relative w-8 h-8 rounded-full bg-canvas-alabaster border border-border-hairline text-on-surface hover:bg-lime-tint hover:text-primary flex items-center justify-center transition-colors"
                >
                  <Icon name="notifications" className="text-[17px]" />
                  {unreadNotificationsCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-on-primary text-[9px] font-bold flex items-center justify-center"
                    >
                      {unreadNotificationsCount}
                    </span>
                  )}
                </Link>

                <button
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  aria-label="قائمة الحساب والأقسام"
                  className="w-8 h-8 rounded-full bg-primary overflow-hidden border border-primary/30 flex items-center justify-center text-on-primary"
                >
                  {currentPersona.avatarUrl ? (
                    <img
                      src={currentPersona.avatarUrl}
                      alt={currentPersona.fullNameAr}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Icon name="person" className="text-[17px]" />
                  )}
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="px-2 py-1 rounded-full bg-canvas-alabaster border border-border-hairline text-on-surface text-[10px] font-bold whitespace-nowrap"
                >
                  دخول
                </Link>
                <Link
                  href="/auth/register"
                  className="px-2.5 py-1 rounded-full bg-primary hover:bg-tertiary text-on-primary text-[10px] font-extrabold whitespace-nowrap shadow-sm transition-colors"
                >
                  حساب جديد
                </Link>
                <button
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  aria-label="القائمة الجانبية"
                  className="w-7 h-7 rounded-full bg-canvas-alabaster border border-border-hairline flex items-center justify-center text-on-surface"
                >
                  <Icon name="menu" className="text-[17px]" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Global Search Overlay (Dismissible via mobile Back button) */}
      {searchSheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-dark-slate/45 backdrop-blur-sm flex items-start justify-center p-4 pt-16"
          onClick={() => setSearchSheetOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-surface-card p-4 shadow-2xl border border-border-hairline space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-primary">
                بحث شامل في كل مصر (نوادي، كباتن، أعضاء)
              </span>
              <button
                type="button"
                onClick={() => setSearchSheetOpen(false)}
                aria-label="إغلاق البحث"
                className="w-7 h-7 rounded-full bg-canvas-alabaster flex items-center justify-center text-on-surface"
              >
                <Icon name="close" className="text-[16px]" />
              </button>
            </div>
            <GlobalSearchBar
              variant="mobile"
              autoFocus
              onNavigate={() => setSearchSheetOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Mobile Full Drawer / Side Sheet (Zero duplication with Bottom Dock!) */}
      {sheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-dark-slate/45 backdrop-blur-sm flex justify-end"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-[86%] max-w-sm h-full bg-surface-card p-5 overflow-y-auto flex flex-col gap-4 shadow-2xl border-r border-border-hairline"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <Link
                href="/"
                onClick={() => setSheetOpen(false)}
                className="shrink-0 flex items-center cursor-pointer"
              >
                <img
                  src="/images/logo/captenly-logo-horizontal-dark.png"
                  alt="كابتنلي"
                  className="h-8 w-auto object-contain"
                />
              </Link>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="إغلاق القائمة"
                className="w-8 h-8 rounded-full bg-canvas-alabaster text-on-surface hover:bg-lime-tint flex items-center justify-center transition-colors border border-border-hairline"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            {isAuthenticated ? (
              <div className="rounded-2xl bg-lime-tint border border-primary/15 text-on-surface p-4 flex items-center gap-3">
                <div className="w-11 h-11 rounded-full overflow-hidden bg-surface-card flex items-center justify-center shrink-0 border border-primary/30">
                  {currentPersona.avatarUrl ? (
                    <img
                      src={currentPersona.avatarUrl}
                      alt={currentPersona.fullNameAr}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Icon name="person" className="text-primary text-[20px]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-card-title-sm truncate">{currentPersona.fullNameAr}</div>
                  {currentPersona.email && (
                    <div className="flex items-center gap-1 text-[10px] font-mono text-outline truncate" dir="ltr">
                      <GoogleMark className="w-3 h-3 shrink-0" />
                      <span className="truncate">{currentPersona.email}</span>
                    </div>
                  )}
                  {currentPersona.memberCode && currentPersona.role !== "facility_manager" && (
                    <div className="text-[11px] font-mono text-primary font-bold mt-0.5">
                      {currentPersona.memberCode}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-lime-tint border border-primary/15 text-on-surface p-4 flex flex-col gap-2.5">
                <div className="font-card-title-sm text-primary font-extrabold">مرحباً بك في كابتنلي</div>
                <p className="text-[11px] text-on-surface-variant leading-relaxed">
                  أنشئ حسابك المجاني لحفظ المفضلة ومقارنة المنشآت والحصول على كود العضوية ودفتر الحصص الـ QR.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    href="/auth/login"
                    onClick={() => setSheetOpen(false)}
                    className="py-2 rounded-full bg-surface-card border border-border-hairline text-on-surface font-bold text-xs text-center"
                  >
                    تسجيل دخول
                  </Link>
                  <Link
                    href="/auth/register"
                    onClick={() => setSheetOpen(false)}
                    className="py-2 rounded-full bg-primary text-on-primary font-extrabold text-xs text-center shadow-sm"
                  >
                    إنشاء حساب
                  </Link>
                </div>
              </div>
            )}

            {isAuthenticated && myStaffAssignments.length > 0 && (
              <div className="rounded-2xl bg-lime-tint/70 border border-primary/20 p-3 flex flex-col gap-2">
                <div className="text-[11px] font-bold text-primary flex items-center gap-1.5">
                  <Icon name="swap_horiz" className="text-[16px]" />
                  <span>تبديل الحساب الوظيفي بالمنشأة</span>
                </div>
                {myStaffAssignments.map((assign) => {
                  if (assign.invitationStatus === "pending") {
                    return (
                      <div
                        key={assign.id}
                        className="w-full p-2.5 rounded-xl bg-surface-card border border-primary/25 flex flex-col gap-1.5"
                      >
                        <span className="text-xs font-bold text-on-surface truncate">
                          دعوة: {assign.roleTitleAr} ({assign.facilityNameAr})
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              respondToStaffInvitation(assign.facilityId, assign.id, "accepted")
                            }
                            className="flex-1 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold"
                          >
                            قبول الدعوة ✓
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              respondToStaffInvitation(assign.facilityId, assign.id, "declined")
                            }
                            className="flex-1 py-1.5 rounded-lg bg-error-container text-on-error-container text-xs font-bold"
                          >
                            رفض ✕
                          </button>
                        </div>
                      </div>
                    );
                  }
                  const isCurrent = activeStaffAssignment?.id === assign.id;
                  return (
                    <Link
                      key={assign.id}
                      href={isCurrent ? "/dashboard/athlete" : "/dashboard/facility"}
                      onClick={() => {
                        switchToStaffMode(isCurrent ? null : assign.id);
                        setSheetOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between ${
                        isCurrent
                          ? "bg-primary text-on-primary"
                          : "bg-surface-card text-on-surface border border-border-hairline"
                      }`}
                    >
                      <span className="truncate">{assign.facilityNameAr} ({assign.roleTitleAr})</span>
                      <span className="text-[10px] shrink-0 mr-1">
                        {isCurrent ? "العودة لحسابي ↩" : "التبديل للوظيفة ➔"}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Side Drawer Sections — Strictly Clean Non-Duplicating Navigation */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-outline px-2 mb-1">أقسام المنصة</span>
              {[
                { href: "/coaches", icon: "sports", label: "الكباتن الموثقون", gated: false },
                { href: "/compare", icon: "compare_arrows", label: "قارن بين المنشآت", gated: false },
                { href: "/dashboard/ledger", icon: "qr_code_2", label: "دفتر الحصص QR", gated: true },
                { href: "/magazine", icon: "menu_book", label: "المجلة الرياضية", gated: false },
                { href: "/favorites", icon: "bookmark", label: "المفضلة", gated: true },
                { href: "/notifications", icon: "notifications", label: "مركز الإشعارات", gated: true },
                ...(isAuthenticated
                  ? [
                      {
                        href: "/dashboard/athlete/settings",
                        icon: "settings",
                        label: "إعدادات الحساب",
                        gated: true,
                      },
                    ]
                  : []),
                ...(!isAuthenticated
                  ? [
                      {
                        href: "/claim",
                        icon: "verified",
                        label: "وثّق أكاديميتك أو حسابك ككابتن",
                        gated: true,
                      },
                    ]
                  : []),
                { href: "/support", icon: "help_outline", label: "مركز الدعم والمساعدة", gated: false },
                { href: "/about", icon: "info", label: "عن كابتنلي", gated: false },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => {
                    setSheetOpen(false);
                    if (item.gated && !isAuthenticated) {
                      e.preventDefault();
                      openAuthGateModal(item.label);
                    }
                  }}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-lime-tint text-on-surface hover:text-primary text-sm font-bold transition-colors"
                >
                  <Icon name={item.icon} className="text-primary text-[18px]" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>

            <div className="flex flex-col gap-2 mt-1">
              {isAuthenticated ? (
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={async () => {
                    if (signingOut) return;
                    setSigningOut(true);
                    try {
                      await signOutToGuest();
                      setSheetOpen(false);
                      window.location.assign("/");
                    } finally {
                      setSigningOut(false);
                    }
                  }}
                  className="w-full py-2.5 rounded-full bg-error-container/40 hover:bg-error-container text-status-danger font-bold text-xs text-center transition-colors disabled:opacity-50"
                >
                  {signingOut ? "جاري الخروج..." : "تسجيل الخروج"}
                </button>
              ) : (
                <GoogleSignInButton
                  compact
                  labelAr="المتابعة السريعة عبر Google"
                  className="w-full py-2.5"
                  onSuccessNavigate={() => setSheetOpen(false)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
