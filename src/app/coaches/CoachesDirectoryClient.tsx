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
        {/* Header Row — P04 Light Identity */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lime-tint text-primary font-badge-label text-[11px] border border-primary/20 w-fit">
              <Icon name="verified" className="text-[15px]" />
              <span>صفر حسابات وهمية • تواصل مباشر بـ 0% عمولة</span>
            </div>
            <h1 className="font-hero-headline-mobile md:font-hero-headline text-2xl md:text-[30px] text-on-surface leading-tight">
              دليل الكباتن والأكاديميات الموثقة في مصر
            </h1>
            <p className="font-body-default text-sm text-on-surface-variant">
              يظهر ملف الكابتن فور تسجيله على المنصة، مع أولوية الترتيب للكباتن الموثقين بالشارات الخضراء.
            </p>
          </div>

          <div className="w-full md:w-80 shrink-0">
            <div className="flex items-center bg-surface-card rounded-full px-4 py-2.5 border border-outline-variant focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15 transition-all shadow-xs">
              <Icon name="search" className="text-on-surface-variant ml-2 text-[17px] shrink-0" />
              <input
                aria-label="ابحث في كل مصر بالاسم أو المدينة"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="ابحث في كل مصر بالاسم أو المدينة..."
                className="w-full bg-transparent border-0 outline-none text-xs md:text-sm text-on-surface placeholder:text-on-surface-variant"
              />
              {searchQ && (
                <button
                  type="button"
                  onClick={() => setSearchQ("")}
                  aria-label="مسح البحث"
                  className="text-on-surface-variant hover:text-primary px-1 cursor-pointer"
                >
                  <Icon name="close" className="text-[15px]" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Tabs + Role CTA (P04 Light Surface) */}
        <section className="flex items-center justify-between gap-3 flex-wrap border-b border-outline-variant pb-3.5">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setTab("coaches")}
              className={`px-4 py-2 rounded-full font-badge-label text-xs font-extrabold transition-colors cursor-pointer ${
                tab === "coaches"
                  ? "bg-primary text-on-primary shadow-xs"
                  : "bg-surface-card text-on-surface border border-outline-variant hover:border-primary/40"
              }`}
            >
              الكباتن والمدربون ({matchingCoaches.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("facilities")}
              className={`px-4 py-2 rounded-full font-badge-label text-xs font-extrabold transition-colors cursor-pointer ${
                tab === "facilities"
                  ? "bg-primary text-on-primary shadow-xs"
                  : "bg-surface-card text-on-surface border border-outline-variant hover:border-primary/40"
              }`}
            >
              الأندية والأكاديميات ({filteredFacilities.length})
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs font-extrabold">
            {isFacilityManager ? (
              <Link
                href="/dashboard/facility?tab=coaches"
                className="inline-flex items-center gap-1.5 text-primary hover:underline"
              >
                <Icon name="add_circle" className="text-[17px]" />
                <span>أضف كباتن منشأتك من لوحة التحكم</span>
              </Link>
            ) : isCoachRole ? (
              <Link
                href="/dashboard/coach"
                className="inline-flex items-center gap-1.5 text-primary hover:underline"
              >
                <Icon name="sports_score" className="text-[17px]" />
                <span>فتح لوحة الكابتن الخاصة بك</span>
              </Link>
            ) : isAthleteOrParent ? (
              <Link
                href="/explore"
                className="inline-flex items-center gap-1.5 text-primary hover:underline"
              >
                <Icon name="explore" className="text-[17px]" />
                <span>استكشف المسابح والأندية القريبة</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/claim?mode=coach"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline"
                >
                  <Icon name="add_circle" className="text-[17px]" />
                  <span>سجّل ووثّق ملفك ككابتن</span>
                </Link>
                <Link
                  href="/claim"
                  className="px-3.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-on-surface hover:border-primary/40 transition-colors"
                >
                  إدارة منشأة / نادي
                </Link>
              </>
            )}
          </div>
        </section>

        {/* City Chips & Specialty Chips (P04) */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {searchQ.trim().length > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-lime-tint text-primary border border-primary/20 text-[11px] font-extrabold whitespace-nowrap shrink-0">
                <Icon name="public" className="text-[14px]" />
                <span>بحث شامل في كل مصر</span>
              </span>
            )}
            {["الكل", ...EGYPT_CITY_PRESETS.slice(0, 8).map((p) => p.city)].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCityFilter(c)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
                  cityFilter === c
                    ? "bg-primary text-on-primary border-primary shadow-xs"
                    : "bg-surface-card text-on-surface-variant border-outline-variant hover:border-primary/40 hover:text-primary"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {tab === "coaches" && availableSpecialties.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-micro-caption font-bold text-on-surface-variant">التخصص:</span>
              {["الكل", ...availableSpecialties].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpecialtyFilter(sp)}
                  className={`px-3 py-1 rounded-full text-micro-caption font-bold transition-colors border cursor-pointer ${
                    specialtyFilter === sp
                      ? "bg-lime-tint text-primary border-primary/30"
                      : "bg-surface-card text-on-surface-variant border-outline-variant hover:text-primary"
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
