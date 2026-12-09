"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { FacilityCard } from "@/components/editorial/FacilityCard";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import { facilityMatchesCity } from "@/lib/maps";

export default function Desktop4() {
  const { facilities, compareFacilityIds, userLocation, publicSupplyHydrated } = useCaptenly();
  const [city, setCity] = useState(
    userLocation.isSpecified && userLocation.city && userLocation.city !== "كل مصر"
      ? userLocation.city
      : "الكل"
  );
  const [heatedOnly, setHeatedOnly] = useState(false);
  const [ladiesOnly, setLadiesOnly] = useState(false);
  const [kidsOnly, setKidsOnly] = useState(false);

  const cityTabs = useMemo(() => {
    const dynamicCities = Array.from(
      new Set(
        facilities
          .filter((f) => f.sportSector !== "fitness" && f.city)
          .map((f) => f.city.trim())
      )
    );
    const preferred = [
      ...(userLocation.isSpecified && userLocation.city && userLocation.city !== "كل مصر"
        ? [userLocation.city.replace(/\s*\(GPS\)/g, "").trim()]
        : []),
      "القاهرة",
      "الجيزة",
      "الإسكندرية",
      "طنطا",
      "المحلة الكبرى",
    ].filter((c) => dynamicCities.includes(c));
    return ["الكل", ...Array.from(new Set([...preferred, ...dynamicCities])).slice(0, 6)];
  }, [facilities, userLocation.isSpecified, userLocation.city]);

  const poolFacilities = useMemo(() => {
    return facilities.filter((f) => {
      if (f.sportSector === "fitness") return false;
      if (city !== "الكل" && !facilityMatchesCity(f, city)) return false;
      if (heatedOnly && !f.poolSpecs?.isHeatedWinter) return false;
      if (ladiesOnly && !f.poolSpecs?.hasLadiesOnlySlots) return false;
      if (kidsOnly && !f.specialtiesAr.some((s) => s.includes("أطفال") || s.includes("تأسيس"))) {
        return false;
      }
      return true;
    });
  }, [facilities, city, heatedOnly, ladiesOnly, kidsOnly]);

  const hasActiveFilters = city !== "الكل" || heatedOnly || ladiesOnly || kidsOnly;
  const resetFilters = () => {
    setCity("الكل");
    setHeatedOnly(false);
    setLadiesOnly(false);
    setKidsOnly(false);
  };

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-body-default text-on-surface antialiased">
      <div className="w-full pt-6 bg-canvas-alabaster min-h-screen pb-16">
        <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop py-space-lg flex flex-col gap-space-lg">
          {/* Header Banner (P03 Light Surface) */}
          <section className="rounded-2xl bg-surface-card text-on-surface p-6 lg:p-8 shadow-xs border border-outline-variant grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 flex flex-col gap-3">
              <span className="px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 font-badge-label text-xs w-fit">
                دليل المسابح ومدارس السباحة • {userLocation.isSpecified ? userLocation.city : "كل مصر"}
              </span>
              <h1 className="font-hero-headline text-[26px] md:text-[34px] text-on-surface leading-tight">
                مسابح أوليمبية ونصف أوليمبية ومدفأة شتاءً لتأسيس الأطفال والأبطال
              </h1>
              <p className="font-body-default text-on-surface-variant leading-relaxed">
                قارن نوع المسبح (50م / 25م / تعليمي)، التدفئة الشتوية، كثافة الحارة، والباقات الشهرية المتاحة قبل التسجيل.
              </p>
            </div>
            <div className="lg:col-span-4 h-44 rounded-2xl overflow-hidden relative border border-outline-variant">
              <CaptenlyImage
                src="/screens/20b781f698f9.jpg"
                alt="مسبح مدفأ"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 420px"
                className="object-cover"
              />
              <div className="absolute bottom-3 right-3 px-3 py-1 rounded-lg bg-surface-card/95 border border-outline-variant text-primary text-xs font-bold shadow-xs">
                {!publicSupplyHydrated && poolFacilities.length === 0
                  ? "جاري التحميل..."
                  : `${poolFacilities.length} حمام سباحة متاح`}
              </div>
            </div>
          </section>

          {/* Interactive Filters Bar */}
          <section className="bg-surface-card rounded-2xl p-4 shadow-card border border-border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {cityTabs.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCity(c)}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                    city === c
                      ? "bg-primary text-on-primary"
                      : "bg-surface-snow text-text-muted hover:text-dark-slate border border-border-hairline"
                  }`}
                >
                  {c}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setHeatedOnly((v) => !v)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-colors inline-flex items-center gap-1.5 border ${
                  heatedOnly
                    ? "bg-lime-tint text-deep-olive border-primary/25"
                    : "bg-surface-snow text-text-muted border-border-hairline hover:text-dark-slate"
                }`}
              >
                <Icon name="thermostat" className="text-[14px]" />
                <span>مدفأ شتاءً</span>
              </button>

              <button
                type="button"
                onClick={() => setLadiesOnly((v) => !v)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-colors inline-flex items-center gap-1.5 border ${
                  ladiesOnly
                    ? "bg-lime-tint text-deep-olive border-primary/25"
                    : "bg-surface-snow text-text-muted border-border-hairline hover:text-dark-slate"
                }`}
              >
                <Icon name="female" className="text-[14px]" />
                <span>ساعات سيدات</span>
              </button>

              <button
                type="button"
                onClick={() => setKidsOnly((v) => !v)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-colors inline-flex items-center gap-1.5 border ${
                  kidsOnly
                    ? "bg-lime-tint text-deep-olive border-primary/25"
                    : "bg-surface-snow text-text-muted border-border-hairline hover:text-dark-slate"
                }`}
              >
                <Icon name="child_care" className="text-[14px]" />
                <span>تأسيس أطفال</span>
              </button>
            </div>

            {compareFacilityIds.length > 0 && (
              <Link
                href="/compare"
                className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-tertiary transition-colors"
              >
                <Icon name="compare_arrows" className="text-[15px]" />
                <span>جدول المقارنة ({compareFacilityIds.length} من 4)</span>
              </Link>
            )}
          </section>

          {/* Grid / States */}
          {!publicSupplyHydrated && poolFacilities.length === 0 ? (
            <ScreenLoadingSkeleton cards={6} label="جاري تحميل دليل المسابح..." />
          ) : poolFacilities.length === 0 ? (
            <ScreenEmptyState
              icon="pool"
              titleAr={
                hasActiveFilters
                  ? "لا توجد مسابح مطابقة للفلاتر المختارة حالياً"
                  : "لا توجد مسابح منشورة في الدليل حالياً"
              }
              descriptionAr={
                hasActiveFilters
                  ? "جرّب توسيع المدينة أو إزالة أحد الفلاتر للوصول إلى جميع المسابح المتاحة."
                  : "تابع دليل الاستكشاف الشامل أو أضف منشأتك الرياضية للظهور في دليل كابتنلي."
              }
              actionLabelAr={hasActiveFilters ? "عرض كل المسابح" : "استكشف الخريطة والدليل"}
              onAction={hasActiveFilters ? resetFilters : undefined}
              actionHref={hasActiveFilters ? undefined : "/explore"}
              secondaryLabelAr="تصفح دليل المدربين"
              secondaryHref="/coaches"
            />
          ) : (
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-desktop">
              {poolFacilities.map((fac) => (
                <FacilityCard key={fac.id} facility={fac} />
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
