"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { FacilityCard } from "@/components/editorial/FacilityCard";
import { VerifiedCoachCard } from "@/components/editorial/VerifiedCoachCard";
import {
  ArticleCard,
  ScreenEmptyState,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";
import { GuestAccountGateScreen } from "@/components/auth/GuestAccountGateScreen";

export default function Desktop16() {
  const {
    facilities,
    coaches,
    articles,
    savedFavoriteIds,
    toggleFavorite,
    isAuthenticated,
    publicSupplyHydrated,
    storageHydrated,
  } = useCaptenly();

  if (!isAuthenticated) {
    return (
      <GuestAccountGateScreen
        titleAr="يرجى إنشاء حساب أو تسجيل الدخول لعرض المفضلة"
        descriptionAr="سجّل دخولك أو أنشئ حسابك المجاني على Captenly لحفظ المسابح والأكاديميات والكباتن المفضلة لديك والرجوع إليها في أي وقت."
      />
    );
  }

  const savedFacilities = facilities.filter((f) => savedFavoriteIds.includes(f.id));
  const savedCoaches = coaches.filter((c) => savedFavoriteIds.includes(c.id));
  const savedArticles = articles.filter((a) => savedFavoriteIds.includes(a.id));
  const totalCount = savedFacilities.length + savedCoaches.length + savedArticles.length;

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-body-default text-on-surface antialiased min-h-screen pt-6 pb-16">
      <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-space-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-hero-headline text-[28px] text-dark-slate">
              قائمة المحفوظات والمفضلة ({totalCount})
            </h1>
            <p className="font-body-compact text-text-muted mt-1">
              الأكاديميات، الكباتن، والمقالات التي قمت بحفظها للرجوع السريع والمقارنة
            </p>
          </div>
          <Link
            href="/explore"
            className="px-5 py-2.5 rounded-full bg-dark-slate hover:bg-deep-carbon text-electric-volt text-xs font-bold w-fit inline-flex items-center gap-1.5 transition-colors"
          >
            <span>استكشف المزيد</span>
            <Icon name="arrow_back" className="text-[15px]" />
          </Link>
        </div>

        {(!publicSupplyHydrated || !storageHydrated) && totalCount === 0 ? (
          <ScreenLoadingSkeleton cards={3} label="جاري تحميل قائمة المحفوظات..." />
        ) : totalCount === 0 ? (
          <ScreenEmptyState
            icon="bookmark_border"
            titleAr="قائمة المفضلة فارغة حالياً"
            descriptionAr="اضغط على علامة الحفظ في أي منشأة أو كابتن أو مقال لإضافته هنا ومقارنته والرجوع إليه لاحقاً."
            actionLabelAr="استكشف المنشآت"
            actionHref="/explore"
            secondaryLabelAr="تصفح دليل الكباتن"
            secondaryHref="/coaches"
          />
        ) : (
          <div className="flex flex-col gap-space-xl">
            {savedFacilities.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="font-section-title text-dark-slate">
                  المنشآت والأندية المحفوظة ({savedFacilities.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-desktop">
                  {savedFacilities.map((f) => (
                    <FacilityCard key={f.id} facility={f} />
                  ))}
                </div>
              </section>
            )}

            {savedCoaches.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="font-section-title text-dark-slate">
                  الكباتن المحفوظون ({savedCoaches.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-desktop">
                  {savedCoaches.map((c) => (
                    <VerifiedCoachCard key={c.id} coach={c} />
                  ))}
                </div>
              </section>
            )}

            {savedArticles.length > 0 && (
              <section className="flex flex-col gap-4">
                <h2 className="font-section-title text-dark-slate">
                  المقالات والأدلة المحفوظة ({savedArticles.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-desktop">
                  {savedArticles.map((art) => (
                    <ArticleCard
                      key={art.id}
                      article={art}
                      isSaved
                      onToggleSave={() => toggleFavorite(art.id)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
