"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import { useCaptenly } from "@/context/CaptenlyContext";
import type { Coach, Facility } from "@/types/captenly";

export type HomeMobileCat = "all" | "swimming" | "kids" | "heated" | "ladies";

function HomeBelowHeroSkeleton() {
  return (
    <div className="max-w-[1280px] w-full mx-auto px-margin lg:px-margin-desktop pb-24 lg:pb-12">
      <section aria-hidden="true" className="grid grid-cols-1 md:grid-cols-3 gap-4 min-h-[320px]">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-72 rounded-[20px] bg-white border border-[#0F172A]/6 p-5 flex flex-col justify-between"
          >
            <div className="h-36 rounded-xl bg-[#F7F9FA]" />
            <div className="space-y-2">
              <div className="h-4 w-3/4 rounded bg-[#F7F9FA]" />
              <div className="h-3 w-1/2 rounded bg-[#F7F9FA]" />
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

const DynamicDesktop24 = dynamic(() => import("@/screens/D24"), {
  ssr: false,
  loading: () => <HomeBelowHeroSkeleton />,
});

const DynamicPhone21 = dynamic(() => import("@/screens/P21"), {
  ssr: false,
  loading: () => <HomeBelowHeroSkeleton />,
});

function HomeHeroBanner({
  mobileCat,
  onSelectMobileCat,
}: {
  mobileCat: HomeMobileCat;
  onSelectMobileCat: (cat: HomeMobileCat) => void;
}) {
  const router = useRouter();
  const { currentPersona, isAuthenticated, setFilterModalOpen } = useCaptenly();
  const [q, setQ] = useState("");

  const isFacilityManager = isAuthenticated && currentPersona.role === "facility_manager";
  const isCoachRole = isAuthenticated && currentPersona.role === "coach";
  const isAthleteOrParent =
    isAuthenticated &&
    (currentPersona.role === "adult_athlete" || currentPersona.role === "parent");

  const secondaryHref = isFacilityManager
    ? "/dashboard/facility"
    : isCoachRole
      ? "/dashboard/coach"
      : isAthleteOrParent
        ? "/dashboard/athlete"
        : "/claim";

  const secondaryLabelDesktop = isFacilityManager
    ? "إدارة منشأتك والمشتركين"
    : isCoachRole
      ? "لوحة الكابتن والشهادات"
      : isAthleteOrParent
        ? "حسابي ودفتر الحصص"
        : "وثّق ناديك أو سجّل ككابتن";

  const secondaryLabelMobile = isFacilityManager
    ? "لوحة إدارة منشأتك"
    : isCoachRole
      ? "لوحة الكابتن والشهادات"
      : isAthleteOrParent
        ? "حسابي ودفتر الحصص"
        : "وثّق ناديك أو سجّل ككابتن";

  const mobileCats: { key: HomeMobileCat; label: string; icon?: string }[] = [
    { key: "all", label: "الكل" },
    { key: "swimming", label: "سباحة", icon: "pool" },
    { key: "kids", label: "تأسيس أطفال", icon: "child_care" },
    { key: "heated", label: "مدفأ شتاءً", icon: "thermostat" },
    { key: "ladies", label: "ساعات سيدات", icon: "female" },
  ];

  const triggerSearch = () => {
    router.push(q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : "/explore");
  };

  return (
    <div className="w-full flex flex-col gap-4">
      {/* Persistent Responsive SSR Dark Full-Bleed Hero Banner — matches P01-desktop & P01-mobile */}
      <section className="relative w-full overflow-hidden bg-dark-slate text-on-primary">
        <CaptenlyImage
          src="/screens/2c0d763d9374.jpg"
          alt="حوض سباحة أولمبي معتمد في مصر"
          fill
          priority
          fetchPriority="high"
          sizes="100vw"
          className="object-cover object-center opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-dark-slate/85 via-dark-slate/45 to-dark-slate/75 pointer-events-none"
        />

        <div className="relative z-10 max-w-[1280px] w-full mx-auto px-margin lg:px-margin-desktop py-8 lg:py-14 flex flex-col gap-4 lg:gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary text-on-primary font-badge-label text-[11px] lg:text-xs shadow-sm">
              <Icon name="verified" className="text-[14px]" />
              <span>منصة السباحة والرياضات الموثقة في مصر</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-deep-carbon/90 text-electric-volt font-badge-label text-[11px] lg:text-xs border border-surface-card/15">
              <Icon name="thermostat" className="text-[14px]" />
              <span>فحص 28.5°C شتاءً</span>
            </span>
          </div>

          <h1 className="font-hero-headline-mobile text-hero-headline-mobile lg:font-hero-headline lg:text-hero-headline text-on-primary leading-snug lg:leading-tight max-w-2xl">
            اكتشف أفضل الأندية والمدارس الرياضية الموثقة حولك في مصر
          </h1>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-2 lg:gap-5 text-on-primary/95 font-body-compact text-xs lg:text-sm font-bold">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="check_circle" className="text-[16px] text-electric-volt" />
              <span>أسعار واضحة دون عمولات وساطة</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="workspace_premium" className="text-[16px] text-electric-volt" />
              <span>كباتن مسجلون وموثقون بالشارات</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="qr_code_2" className="text-[16px] text-electric-volt" />
              <span>دفتر حصص QR أوفلاين</span>
            </span>
          </div>

          <div className="flex flex-col lg:flex-row flex-wrap items-stretch lg:items-center gap-2.5 lg:gap-3 pt-1">
            <Link
              href="/explore"
              className="inline-flex items-center justify-center gap-2 px-7 py-3 lg:py-0 lg:h-12 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs lg:text-card-title font-extrabold lg:font-card-title shadow-sm transition-colors"
            >
              <span>استكشف المنشآت القريبة منك</span>
              <Icon name="arrow_back" className="text-[16px] lg:text-[20px]" />
            </Link>
            <Link
              href={secondaryHref}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 lg:py-0 lg:h-12 rounded-full bg-surface-card text-dark-slate hover:bg-lime-tint text-xs lg:text-card-title-sm font-bold lg:font-card-title-sm transition-colors"
            >
              <span className="lg:hidden">{secondaryLabelMobile}</span>
              <span className="hidden lg:inline">{secondaryLabelDesktop}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Mobile Search + Filter Pill & Category Chips below Hero (matches P01-mobile) */}
      <div className="lg:hidden max-w-[1280px] w-full mx-auto px-margin pt-1 pb-2 flex flex-col gap-3">
        <div
          role="search"
          className="flex items-center gap-2 bg-surface-card rounded-full px-3.5 py-2 shadow-sm border border-border-hairline"
        >
          <button
            type="button"
            onClick={triggerSearch}
            aria-label="بحث"
            className="text-outline flex items-center justify-center shrink-0"
          >
            <Icon name="search" className="text-[18px]" />
          </button>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                triggerSearch();
              }
            }}
            placeholder="ابحث عن كابتن سباحة، نادي، أو مسبح..."
            className="flex-1 min-w-0 bg-transparent outline-none text-xs text-dark-slate placeholder:text-outline"
          />
          <button
            type="button"
            onClick={() => setFilterModalOpen(true)}
            aria-label="فلاتر البحث"
            className="w-8 h-8 rounded-full bg-lime-tint text-primary flex items-center justify-center shrink-0"
          >
            <Icon name="tune" className="text-[16px]" />
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none -mx-margin px-margin">
          {mobileCats.map((item) => {
            const active = mobileCat === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectMobileCat(item.key)}
                className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1 transition-all border ${
                  active
                    ? "bg-primary border-primary text-on-primary shadow-sm"
                    : "bg-surface-card border-border-hairline text-on-surface-variant hover:text-primary"
                }`}
              >
                {item.icon && <Icon name={item.icon} className="text-[14px]" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function HomeScreenClient({
  initialFacilities,
  initialCoaches,
}: {
  initialFacilities: Facility[];
  initialCoaches: Coach[];
}) {
  const [viewport, setViewport] = useState<"desktop" | "phone" | null>(null);
  const [mobileCat, setMobileCat] = useState<HomeMobileCat>("all");

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setViewport(mq.matches ? "desktop" : "phone");
    sync();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  return (
    <div className="screen-root w-full bg-canvas-alabaster font-body-default text-on-surface antialiased min-h-screen">
      <HomeHeroBanner mobileCat={mobileCat} onSelectMobileCat={setMobileCat} />
      {viewport === "phone" ? (
        <DynamicPhone21
          initialFacilities={initialFacilities}
          initialCoaches={initialCoaches}
          omitHero
          controlledCat={mobileCat}
        />
      ) : viewport === "desktop" ? (
        <DynamicDesktop24
          initialFacilities={initialFacilities}
          initialCoaches={initialCoaches}
          omitHero
        />
      ) : (
        <HomeBelowHeroSkeleton />
      )}
    </div>
  );
}
