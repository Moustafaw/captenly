"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { FacilityCard } from "@/components/editorial/FacilityCard";
import { ShareButton } from "@/components/editorial/ShareButton";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import {
  ArticleCard,
  ScreenEmptyState,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";

export default function Desktop21() {
  const {
    articles,
    facilities,
    isFavorite,
    toggleFavorite,
    subscribeNewsletterAsync,
    currentPersona,
    publicSupplyHydrated,
  } = useCaptenly();
  const [selectedCat, setSelectedCat] = useState("الكل");
  const [searchQ, setSearchQ] = useState("");
  const [email, setEmail] = useState("");
  const [newsletterMsg, setNewsletterMsg] = useState<string | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(articles.map((a) => a.categoryAr)));
    return ["الكل", ...unique];
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return articles.filter((a) => {
      if (selectedCat !== "الكل" && a.categoryAr !== selectedCat) return false;
      if (q && !`${a.titleAr} ${a.excerptAr} ${a.categoryAr}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [articles, selectedCat, searchQ]);

  const featured = articles[0];
  const gridArticles =
    featured && selectedCat === "الكل" && !searchQ.trim()
      ? filteredArticles.filter((a) => a.id !== featured.id)
      : filteredArticles;

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await subscribeNewsletterAsync(email);
    setNewsletterMsg(res.messageAr);
    if (res.ok) setEmail("");
  };

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-body-default text-dark-slate antialiased min-h-screen pt-6 pb-24 lg:pb-16">
      <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop py-space-lg flex flex-col gap-7">
        {/* Header & Search */}
        <header className="flex flex-col gap-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex flex-col gap-2 max-w-2xl">
              <h1 className="font-hero-headline text-[28px] md:text-[36px] font-black text-dark-slate tracking-tight leading-tight">
                مجلة كابتنلي الرياضية
              </h1>
              <p className="font-body-default text-sm text-outline leading-relaxed">
                أدلة عملية وإرشادية لأولياء الأمور والسباحين في مصر لاختيار المسبح الآمن، التحقق من الكباتن، تغذية الناشئين، واستخدام دفتر الحصص أوفلاين.
              </p>
            </div>

            <div className="w-full md:w-auto shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {(currentPersona.role === "coach" || currentPersona.role === "facility_manager") && (
                <Link
                  href={currentPersona.role === "coach" ? "/dashboard/coach" : "/dashboard/facility"}
                  className="px-4 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-xs inline-flex items-center justify-center gap-1.5 shadow-sm transition shrink-0"
                >
                  <Icon name="edit_note" className="text-[17px]" />
                  <span>+ كتابة أو تعديل مقالاتي</span>
                </Link>
              )}
              <div className="relative flex items-center bg-surface-card rounded-full shadow-sm px-4 py-2.5 border border-border-hairline focus-within:border-primary w-full sm:w-72 transition">
                <Icon name="search" className="text-outline ml-2 text-[18px] shrink-0" />
                <input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="ابحث في موضوعات ومقالات السباحة..."
                  className="w-full bg-transparent outline-none text-xs sm:text-sm text-dark-slate placeholder:text-outline"
                />
                {searchQ && (
                  <button
                    type="button"
                    onClick={() => setSearchQ("")}
                    aria-label="مسح البحث"
                    className="text-outline hover:text-dark-slate mr-1 cursor-pointer"
                  >
                    <Icon name="close" className="text-[16px]" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {categories.map((cat) => {
              const active = selectedCat === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCat(cat)}
                  className={`shrink-0 px-4 py-2 rounded-full font-badge-label text-xs transition-all cursor-pointer border ${
                    active
                      ? "bg-primary text-on-primary border-primary shadow-sm"
                      : "bg-surface-card text-outline border-border-hairline hover:text-dark-slate hover:border-primary/40"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </header>

        {/* Featured Article */}
        {featured && selectedCat === "الكل" && !searchQ.trim() && (
          <article className="relative w-full rounded-2xl bg-surface-card border border-border-hairline overflow-hidden shadow-card grid grid-cols-1 lg:grid-cols-12 min-h-[290px]">
            {featured.imageUrl && (
              <div className="lg:col-span-5 relative min-h-[230px] lg:min-h-full order-1 lg:order-2 overflow-hidden">
                <Link href={`/magazine/${featured.slug}`} className="block relative w-full h-full min-h-[230px]">
                  <CaptenlyImage
                    src={featured.imageUrl}
                    alt={featured.titleAr}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 480px"
                    className="object-cover hover:scale-105 transition-transform duration-500"
                  />
                </Link>
                <span className="absolute top-3.5 right-3.5 inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary text-on-primary font-bold text-[11px] shadow-md">
                  <Icon name="star" className="text-[13px] text-electric-volt" />
                  <span>مقال الأسبوع المختار</span>
                </span>
                <div className="absolute top-3.5 left-3.5 flex items-center gap-1.5">
                  <ShareButton
                    title={featured.titleAr}
                    text={featured.excerptAr}
                    url={`/magazine/${featured.slug}`}
                    variant="icon"
                    ariaLabel="مشاركة المقال المختار"
                  />
                </div>
              </div>
            )}

            <div
              className={`${
                featured.imageUrl ? "lg:col-span-7 order-2 lg:order-1" : "lg:col-span-12"
              } p-6 md:p-9 flex flex-col justify-between gap-5`}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  {!featured.imageUrl && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary text-on-primary font-bold text-[11px]">
                      <Icon name="star" className="text-[13px]" />
                      <span>مقال الأسبوع المختار</span>
                    </span>
                  )}
                  <span className="px-3 py-1 rounded-full bg-lime-tint border border-primary/20 text-primary font-bold text-xs">
                    {featured.categoryAr}
                  </span>
                  <span className="text-xs text-outline font-semibold inline-flex items-center gap-1">
                    <Icon name="schedule" className="text-[14px] text-primary" />
                    <span>{featured.readingMinutes} دقائق قراءة</span>
                  </span>
                </div>
                <Link href={`/magazine/${featured.slug}`}>
                  <h2 className="font-section-title text-[20px] md:text-[26px] font-black text-dark-slate hover:text-primary transition-colors leading-snug">
                    {featured.titleAr}
                  </h2>
                </Link>
                <p className="font-body-default text-sm text-text-muted leading-relaxed line-clamp-3">
                  {featured.excerptAr}
                </p>
              </div>

              <div className="pt-4 border-t border-border-hairline flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-lime-tint text-primary font-black text-xs flex items-center justify-center border border-primary/20 shrink-0">
                    {featured.authorNameAr.slice(0, 2)}
                  </div>
                  <div>
                    <div className="font-black text-xs sm:text-sm text-dark-slate">
                      {featured.authorNameAr}
                    </div>
                    <div className="text-[11px] text-outline">{featured.authorRoleAr}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!featured.imageUrl && (
                    <ShareButton
                      title={featured.titleAr}
                      text={featured.excerptAr}
                      url={`/magazine/${featured.slug}`}
                      variant="icon"
                      ariaLabel="مشاركة المقال المختار"
                    />
                  )}
                  <Link
                    href={`/magazine/${featured.slug}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-xs shadow-sm transition"
                  >
                    <span>اقرأ الدليل كاملاً</span>
                    <Icon name="arrow_back" className="text-[16px]" />
                  </Link>
                </div>
              </div>
            </div>
          </article>
        )}

        {/* Latest Articles Section */}
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="font-section-title text-xl md:text-2xl font-black text-dark-slate">
                {selectedCat === "الكل" ? "أحدث المقالات والأدلة الرياضية" : selectedCat}
              </h2>
              <p className="text-xs text-outline mt-0.5">
                مقالات وأدلة تخصصية مكتوبة وموثقة لمساعدتك في اتخاذ قرارات تدريبية سليمة.
              </p>
            </div>
            {(selectedCat !== "الكل" || searchQ.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCat("الكل");
                  setSearchQ("");
                }}
                className="text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                عرض كافة المقالات ←
              </button>
            )}
          </div>

          {!publicSupplyHydrated && articles.length === 0 ? (
            <ScreenLoadingSkeleton cards={3} label="جاري تحميل مقالات المجلة الرياضية..." />
          ) : gridArticles.length === 0 ? (
            <ScreenEmptyState
              icon="menu_book"
              titleAr="لا توجد مقالات مطابقة لبحثك"
              descriptionAr="جرّب تغيير كلمة البحث أو اختيار تصنيف آخر لعرض الأدلة الإرشادية المتاحة."
              actionLabelAr="إعادة ضبط الفلاتر"
              onAction={() => {
                setSelectedCat("الكل");
                setSearchQ("");
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {gridArticles.map((art) => (
                <ArticleCard
                  key={art.id}
                  article={art}
                  isSaved={isFavorite(art.id)}
                  onToggleSave={() => toggleFavorite(art.id)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Nearby Recommended Facilities */}
        {facilities.length > 0 && (
          <section className="flex flex-col gap-4 pt-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="font-section-title text-lg md:text-2xl font-black text-dark-slate">
                  منشآت ومسابح مرتبطة بالأدلة الإرشادية
                </h2>
                <p className="text-xs text-outline mt-0.5">
                  مسابح وأكاديميات سباحة مسجّلة على المنصة لاستكشاف المواعيد والباقات
                </p>
              </div>
              <Link href="/explore" className="text-xs font-black text-primary hover:underline">
                تصفح كل المسابح ←
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {facilities.slice(0, 3).map((f) => (
                <FacilityCard key={f.id} facility={f} />
              ))}
            </div>
          </section>
        )}

        {/* Newsletter — Option B Bright Card */}
        <section className="rounded-2xl bg-surface-card border border-border-hairline shadow-card p-6 md:p-9 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-xl flex items-start gap-3.5">
            <span className="w-11 h-11 rounded-2xl bg-lime-tint border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <Icon name="mail" className="text-[22px]" />
            </span>
            <div className="flex flex-col gap-1">
              <span className="font-bold text-xs text-primary">نشرة مجلة كابتنلي (قائمة الاهتمام)</span>
              <h2 className="font-section-title text-lg md:text-2xl font-black text-dark-slate">
                سجّل بريدك لقائمة نشرة كابتنلي القادمة
              </h2>
              <p className="text-xs text-outline">
                أدلة اختيار الأكاديميات الآمنة وبرامج تغذية الناشئين — يُحفظ بريدك في قاعدة بيانات كابتنلي لتلقي ملخصات المجلة فور إرسال الأعداد الجديدة.
              </p>
            </div>
          </div>

          <div className="w-full lg:w-auto">
            {newsletterMsg ? (
              <div className="px-5 py-3 rounded-full bg-lime-tint border border-primary/25 text-primary font-bold text-xs sm:text-sm">
                ✓ {newsletterMsg}
              </div>
            ) : (
              <form onSubmit={handleNewsletter} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="أدخل بريدك الإلكتروني..."
                  className="rounded-full bg-surface-snow px-5 py-3 text-sm text-dark-slate outline-none border border-border-hairline focus:border-primary w-full sm:w-72"
                />
                <button
                  type="submit"
                  className="px-6 py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-xs sm:text-sm shrink-0 shadow-sm transition cursor-pointer"
                >
                  حفظ البريد للتحديثات المستقبلية
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
