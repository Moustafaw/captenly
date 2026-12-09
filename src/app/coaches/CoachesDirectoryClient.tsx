"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { VerifiedCoachCard } from "@/components/editorial/VerifiedCoachCard";
import { FacilityCard } from "@/components/editorial/FacilityCard";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";
import { EGYPT_CITY_PRESETS } from "@/lib/maps";
import { filterAndSortExploreCoaches } from "@/lib/coachSearch";

export default function CoachesDirectoryPage() {
  const { coaches, facilities, isAuthenticated, currentPersona, userLocation, publicSupplyHydrated } =
    useCaptenly();
  const isFacilityManager = isAuthenticated && currentPersona.role === "facility_manager";
  const isCoachRole = isAuthenticated && currentPersona.role === "coach";
  const isAthleteOrParent =
    isAuthenticated &&
    (currentPersona.role === "adult_athlete" || currentPersona.role === "parent");
  const [cityFilter, setCityFilter] = useState("الكل");
  const [specialtyFilter, setSpecialtyFilter] = useState("الكل");
  const [searchQ, setSearchQ] = useState("");
  const [tab, setTab] = useState<"coaches" | "facilities">("coaches");

  const availableSpecialties = useMemo(() => {
    const counts = new Map<string, number>();
    coaches.forEach((c) => {
      c.specialties.forEach((s) => {
        const label = s.nameAr?.trim();
        if (!label) return;
        counts.set(label, (counts.get(label) ?? 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([name]) => name);
  }, [coaches]);

  const matchingCoaches = useMemo(() => {
    const base = filterAndSortExploreCoaches(
      coaches,
      { searchQuery: searchQ, city: cityFilter },
      userLocation
    );
    if (specialtyFilter === "الكل") return base;
    return base.filter((c) =>
      c.specialties.some((s) => s.nameAr?.trim() === specialtyFilter)
    );
  }, [coaches, cityFilter, specialtyFilter, searchQ, userLocation]);

  const filteredFacilities = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return facilities.filter((f) => {
      if (f.sportSector === "fitness") return false;
      if (q) {
        const hay = `${f.nameAr} ${f.city} ${f.governorate} ${f.district}`.toLowerCase();
        if (!hay.includes(q)) return false;
      } else if (cityFilter !== "الكل" && f.city !== cityFilter) {
        return false;
      }
      return true;
    });
  }, [facilities, cityFilter, searchQ]);

  return (
    <div className="min-h-screen bg-canvas-alabaster pt-6 pb-16">
      <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop py-space-lg flex flex-col gap-space-lg">
        {/* Header Hero */}
        <section className="rounded-[20px] bg-dark-slate text-surface-card p-8 md:p-10 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col gap-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-deep-carbon text-electric-volt font-badge-label text-badge-label w-fit">
              <Icon name="verified" className="text-[16px]" />
              <span>دليل الكباتن المعتمدين والأندية — صفر حسابات وهمية</span>
            </div>
            <h1 className="font-hero-headline text-[30px] md:text-[34px] text-surface-card leading-tight">
              دليل الكباتن والأكاديميات الموثقة في مصر
            </h1>
            <p className="font-body-default text-surface-container-high">
              يظهر ملف الكابتن هنا فور إنشاء حسابه على المنصة دون قيود، بينما يحصل الكباتن الموثقون بالشارات الخضراء على أولوية الترتيب وثقة أعلى أمام السباحين.
            </p>
          </div>

          <div className="flex flex-col gap-2 shrink-0">
            {isFacilityManager ? (
              <Link
                href="/dashboard/facility"
                className="px-6 py-3 rounded-full bg-electric-volt text-dark-slate font-card-title-sm text-center hover:brightness-105 transition-all shadow-md"
              >
                أضف كباتن منشأتك من لوحة التحكم
              </Link>
            ) : isCoachRole ? (
              <Link
                href="/dashboard/coach"
                className="px-6 py-3 rounded-full bg-electric-volt text-dark-slate font-card-title-sm text-center hover:brightness-105 transition-all shadow-md"
              >
                فتح لوحة الكابتن الخاصة بك
              </Link>
            ) : isAthleteOrParent ? (
              <Link
                href="/explore"
                className="px-6 py-3 rounded-full bg-electric-volt text-dark-slate font-card-title-sm text-center hover:brightness-105 transition-all shadow-md"
              >
                استكشف المسابح والأندية القريبة
              </Link>
            ) : (
              <>
                <Link
                  href="/claim?mode=coach"
                  className="px-6 py-3 rounded-full bg-electric-volt text-dark-slate font-card-title-sm text-center hover:brightness-105 transition-all shadow-md"
                >
                  سجّل ككابتن ووثّق شهاداتك مجاناً
                </Link>
                <Link
                  href="/claim"
                  className="px-6 py-2.5 rounded-full bg-deep-carbon text-surface-card border border-border-hairline/25 font-badge-label text-center hover:bg-surface-card/10 transition-colors"
                >
                  مطالبة إدارة منشأة بصفحتها
                </Link>
              </>
            )}
          </div>
        </section>

        {/* Filters + Tabs */}
        <div className="flex flex-col gap-3 bg-surface-card p-4 rounded-2xl shadow-card border border-border-hairline">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setTab("coaches")}
                className={`px-4 py-2 rounded-full font-badge-label text-badge-label transition-colors ${
                  tab === "coaches"
                    ? "bg-dark-slate text-electric-volt"
                    : "bg-surface-snow text-text-muted hover:text-dark-slate border border-border-hairline"
                }`}
              >
                الكباتن والمدربون ({matchingCoaches.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("facilities")}
                className={`px-4 py-2 rounded-full font-badge-label text-badge-label transition-colors ${
                  tab === "facilities"
                    ? "bg-dark-slate text-electric-volt"
                    : "bg-surface-snow text-text-muted hover:text-dark-slate border border-border-hairline"
                }`}
              >
                الأندية والأكاديميات ({filteredFacilities.length})
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-surface-snow rounded-full px-3.5 py-1.5 border border-border-hairline">
                <Icon name="search" className="text-text-muted ml-1.5 text-[15px]" />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="ابحث في كل مصر بالاسم أو المدينة..."
                  className="bg-transparent outline-none text-xs text-dark-slate w-44"
                />
              </div>
              {["الكل", ...EGYPT_CITY_PRESETS.slice(0, 7).map((p) => p.city)].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCityFilter(c)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors border ${
                    cityFilter === c
                      ? "bg-lime-tint text-deep-olive border-primary/25"
                      : "bg-surface-snow text-text-muted border-border-hairline hover:text-dark-slate"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {tab === "coaches" && availableSpecialties.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-border-hairline">
              <span className="text-micro-caption font-bold text-text-muted">التخصص:</span>
              {["الكل", ...availableSpecialties].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpecialtyFilter(sp)}
                  className={`px-3 py-1 rounded-full text-micro-caption font-bold transition-colors border ${
                    specialtyFilter === sp
                      ? "bg-dark-slate text-electric-volt border-dark-slate"
                      : "bg-surface-snow text-text-muted border-border-hairline hover:text-dark-slate"
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Coaches Tab */}
        {tab === "coaches" && (
          <section className="flex flex-col gap-space-md">
            <h2 className="sr-only">قائمة الكباتن والمدربين</h2>
            {!publicSupplyHydrated && coaches.length === 0 ? (
              <ScreenLoadingSkeleton
                cards={4}
                columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                label="جاري تحميل قائمة الكباتن والمدربين..."
              />
            ) : matchingCoaches.length > 0 ? (
              <>
                <div className="lg:hidden grid grid-cols-2 gap-2.5 items-stretch">
                  {matchingCoaches.map((coach) => (
                    <VerifiedCoachCard key={coach.id} coach={coach} layout="compact-grid" />
                  ))}
                </div>
                <div className="hidden lg:grid lg:grid-cols-4 gap-gutter-desktop">
                  {matchingCoaches.map((coach) => (
                    <VerifiedCoachCard key={coach.id} coach={coach} />
                  ))}
                </div>
              </>
            ) : (
              <ScreenEmptyState
                icon="workspace_premium"
                titleAr={
                  searchQ.trim() || cityFilter !== "الكل" || specialtyFilter !== "الكل"
                    ? "لا يوجد كباتن مطابقون لبحثك في هذا النطاق حالياً"
                    : "لا يوجد كباتن مسجلون حتى الآن"
                }
                descriptionAr="يظهر أي كابتن مسجل فور إنشائه الحساب على كابتنلي، مع أولوية الظهور للكباتن الموثقين بالشارات الخضراء."
                actionLabelAr={
                  searchQ.trim() || cityFilter !== "الكل" || specialtyFilter !== "الكل"
                    ? "إعادة ضبط الفلاتر"
                    : isFacilityManager
                    ? "إدارة كباتن الأكاديمية الآن"
                    : isCoachRole
                    ? "لوحة الكابتن"
                    : !isAthleteOrParent
                    ? "كن أول كابتن موثق في مدينتك الآن"
                    : undefined
                }
                onAction={
                  searchQ.trim() || cityFilter !== "الكل" || specialtyFilter !== "الكل"
                    ? () => {
                        setSearchQ("");
                        setCityFilter("الكل");
                        setSpecialtyFilter("الكل");
                      }
                    : undefined
                }
                actionHref={
                  searchQ.trim() || cityFilter !== "الكل" || specialtyFilter !== "الكل"
                    ? undefined
                    : isFacilityManager
                    ? "/dashboard/facility"
                    : isCoachRole
                    ? "/dashboard/coach"
                    : !isAthleteOrParent
                    ? "/claim?mode=coach"
                    : undefined
                }
                secondaryLabelAr={`تصفح الأندية والأكاديميات (${filteredFacilities.length})`}
                onSecondaryAction={() => setTab("facilities")}
              />
            )}
          </section>
        )}

        {/* Facilities Tab */}
        {tab === "facilities" && (
          <section className="flex flex-col gap-space-md">
            <h2 className="sr-only">دليل المنشآت والأندية</h2>
            {!publicSupplyHydrated && facilities.length === 0 ? (
              <ScreenLoadingSkeleton cards={3} label="جاري تحميل دليل الأندية والأكاديميات..." />
            ) : filteredFacilities.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-desktop">
                {filteredFacilities.map((fac) => (
                  <FacilityCard key={fac.id} facility={fac} />
                ))}
              </div>
            ) : (
              <ScreenEmptyState
                icon="domain"
                titleAr="لا توجد منشآت مطابقة لبحثك في هذا النطاق حالياً"
                descriptionAr="جرّب مسح نص البحث أو اختيار كل المدن لعرض جميع الأندية والأكاديميات المتاحة."
                actionLabelAr={
                  searchQ.trim() || cityFilter !== "الكل" ? "عرض كل المنشآت" : "استكشف الخريطة"
                }
                onAction={
                  searchQ.trim() || cityFilter !== "الكل"
                    ? () => {
                        setSearchQ("");
                        setCityFilter("الكل");
                      }
                    : undefined
                }
                actionHref={searchQ.trim() || cityFilter !== "الكل" ? undefined : "/explore"}
                secondaryLabelAr="العودة لقائمة الكباتن"
                onSecondaryAction={() => setTab("coaches")}
              />
            )}
          </section>
        )}
      </div>
    </div>
  );
}
