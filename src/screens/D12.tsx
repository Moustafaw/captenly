"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { FacilityImageOrFallback } from "@/components/editorial/FacilityCard";
import { ScreenEmptyState, ScreenLoadingSkeleton } from "@/components/editorial/ScreenStatePrimitives";
import { getFacilityBookablePackages, getFacilityStartingPriceEgp } from "@/lib/facilityPricing";

export default function Desktop12() {
  const {
    facilities,
    compareFacilityIds,
    toggleCompareFacility,
    clearComparison,
    createStructuredWhatsappLead,
    currentPersona,
    isAuthenticated,
    minorAthletes,
    publicSupplyHydrated,
  } = useCaptenly();

  const compared = facilities.filter((f) => compareFacilityIds.includes(f.id));
  const availableToAdd = facilities.filter((f) => !compareFacilityIds.includes(f.id));

  const getPrice = (f: (typeof facilities)[number]): number | null => {
    const p = getFacilityStartingPriceEgp(f);
    return p > 0 ? p : null;
  };
  const numericPrices = compared.map((f) => getPrice(f)).filter((p): p is number => p !== null);
  const lowestPrice = numericPrices.length > 1 ? Math.min(...numericPrices) : null;

  const openWhatsapp = (f: (typeof facilities)[number]) => {
    const { whatsappUrl } = createStructuredWhatsappLead({
      targetType: "facility",
      targetId: f.id,
      targetNameAr: f.nameAr,
      whatsappNumber: f.whatsappNumber,
      inquirerNameAr: currentPersona.fullNameAr,
      inquirerPhone: currentPersona.phone,
      athleteAge: minorAthletes[0]?.age || 25,
      requestedSpecialtyAr: f.specialtiesAr[0] || "اشتراك",
      preferredScheduleAr: "بالتنسيق",
    });
    if (whatsappUrl) {
      window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    }
  };

  const criteriaRows = [
    {
      label: "الاشتراك الشهري المبدئي",
      icon: "payments",
      render: (f: (typeof facilities)[number]) => {
        const price = getPrice(f);
        if (price === null) {
          return (
            <span className="text-xs font-bold text-outline">غير معلن</span>
          );
        }
        const isLowest = lowestPrice !== null && price === lowestPrice;
        return (
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`font-black text-base lg:text-lg ${
                  isLowest ? "text-primary" : "text-dark-slate"
                }`}
              >
                {price.toLocaleString("en-US")} ج.م
              </span>
              {isLowest && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-lime-tint text-primary px-2 py-0.5 text-[10px] font-extrabold">
                  <span>الأقل سعراً</span>
                  <Icon name="check" className="text-[11px]" />
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-outline">
              شهرياً • {getFacilityBookablePackages(f)[0]?.sessionsCount || 8} حصة تدريبية
            </span>
          </div>
        );
      },
    },
    {
      label: "التوثيق والحالة",
      icon: "verified",
      render: (f: (typeof facilities)[number]) =>
        f.supplyStatus === "seeded_unclaimed" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-low text-outline px-2.5 py-1 text-[11px] font-bold">
            لم تُفعّل حسابها المباشر بعد
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-lime-tint text-primary px-2.5 py-1 text-[11px] font-extrabold">
            <Icon name="verified" className="text-[13px]" />
            <span>موثقة رسمياً بكابتنلي</span>
          </span>
        ),
    },
    {
      label: "المدينة والمنطقة",
      icon: "location_on",
      render: (f: (typeof facilities)[number]) => (
        <span className="text-xs font-bold text-dark-slate leading-relaxed">
          {f.city} — {f.district}
        </span>
      ),
    },
    {
      label: "التدفئة الشتوية",
      icon: "thermostat",
      render: (f: (typeof facilities)[number]) => {
        const good = Boolean(f.poolSpecs?.isHeatedWinter);
        const text = f.poolSpecs
          ? f.poolSpecs.isHeatedWinter
            ? "مسبح مدفأ شتاءً"
            : "غير مدفأ شتاءً"
          : "يُحدث عند التوثيق";
        return (
          <span
            className={`text-xs font-bold inline-flex items-center gap-1 ${
              good ? "text-primary" : "text-outline"
            }`}
          >
            {good && <Icon name="thermostat" className="text-[14px]" />}
            <span>{text}</span>
          </span>
        );
      },
    },
    {
      label: "مواعيد مخصصة للسيدات",
      icon: "female",
      render: (f: (typeof facilities)[number]) => {
        const hasLadies = Boolean(
          f.poolSpecs?.hasLadiesOnlySlots || f.gymSpecs?.hasLadiesOnlySlots
        );
        return (
          <span
            className={`text-xs font-bold inline-flex items-center gap-1 ${
              hasLadies ? "text-primary" : "text-outline"
            }`}
          >
            {hasLadies && <Icon name="check" className="text-[13px]" />}
            <span>{hasLadies ? "متوفرة مستقلة" : "مختلط / بتحديد مسبق"}</span>
          </span>
        );
      },
    },
    {
      label: "التقييم والمراجعات",
      icon: "star",
      render: (f: (typeof facilities)[number]) => (
        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-status-warning">
          <Icon name="star" className="text-[14px]" />
          <span className="text-dark-slate">{f.rating}</span>
          <span className="text-outline font-medium">({f.reviewsCount} تقييم)</span>
        </span>
      ),
    },
  ];

  return (
    <div className="screen-root bg-canvas-alabaster font-body-default text-body-default text-dark-slate antialiased min-h-screen pt-4 lg:pt-7 pb-24 lg:pb-16 overflow-x-hidden">
      <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-4 lg:gap-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-primary mb-1">
              <Icon name="compare_arrows" className="text-[15px]" />
              <span>جدول المقارنة الشفافة</span>
            </div>
            <h1 className="font-hero-headline text-[22px] lg:text-[28px] text-dark-slate leading-snug">
              المقارنة الشفافة بين المنشآت ({compared.length}/4)
            </h1>
            <p className="font-body-compact text-xs lg:text-sm text-text-muted mt-1 leading-relaxed">
              قارن الاشتراكات، التدفئة الشتوية، ساعات السيدات، وحالة التوثيق جنباً إلى جنب حتى 4 منشآت رياضية.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {compared.length > 0 && (
              <button
                type="button"
                onClick={clearComparison}
                className="px-4 py-2.5 rounded-full bg-surface-card hover:bg-error-container/40 text-status-danger text-xs font-bold shadow-sm border border-status-danger/20 inline-flex items-center gap-1.5 transition-colors"
              >
                <Icon name="delete" className="text-[14px]" />
                <span>مسح المقارنة</span>
              </button>
            )}
            <Link
              href="/explore"
              className="px-4 lg:px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Icon name="add_circle" className="text-[15px]" />
              <span>إضافة منشأة من الدليل</span>
            </Link>
          </div>
        </div>

        {/* Quick Add Strip */}
        {availableToAdd.length > 0 && compared.length < 4 && (
          <div className="bg-surface-card rounded-2xl p-3.5 lg:p-4 shadow-card border border-border-hairline flex flex-col sm:flex-row sm:items-center gap-2.5">
            <span className="text-xs font-extrabold text-primary shrink-0 inline-flex items-center gap-1.5">
              <Icon name="tune" className="text-[15px]" />
              <span>أضف للمقارنة (المتبقي {4 - compared.length} من أصل 4):</span>
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none sm:flex-wrap">
              {availableToAdd.slice(0, 8).map((fac) => (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => toggleCompareFacility(fac.id)}
                  className="shrink-0 px-3.5 py-1.5 rounded-full bg-surface-snow hover:bg-lime-tint hover:text-primary hover:border-primary/30 text-dark-slate text-[11px] font-bold border border-border-hairline transition-colors"
                >
                  + {fac.nameAr}
                </button>
              ))}
            </div>
          </div>
        )}

        {!publicSupplyHydrated && facilities.length === 0 ? (
          <ScreenLoadingSkeleton cards={3} label="جاري تحميل جدول المقارنة..." />
        ) : compared.length === 0 ? (
          <ScreenEmptyState
            icon="compare_arrows"
            titleAr="لا توجد منشآت محددة للمقارنة حالياً"
            descriptionAr="اضغط على أيقونة المقارنة في أي كارت منشأة أو أضف منشآت من الأزرار أعلاه لبدء المقارنة المباشرة."
            actionLabelAr="تصفح الدليل المعتمد"
            actionHref="/explore"
            secondaryLabelAr="تصفح المسابح المتاحة"
            secondaryHref="/pools"
          />
        ) : (
          <>
            {/* Mobile Dedicated Comparison View (Fits 390px perfectly with zero horizontal overflow) */}
            <div className="lg:hidden flex flex-col gap-3.5">
              {/* Selected Facilities 2x2 Summary Cards Grid */}
              <div
                className={`grid gap-2.5 ${
                  compared.length === 1 ? "grid-cols-1" : "grid-cols-2"
                }`}
              >
                {compared.map((f) => (
                  <div
                    key={f.id}
                    className="bg-surface-card rounded-2xl p-2.5 shadow-card border border-border-hairline flex flex-col justify-between gap-2 min-w-0"
                  >
                    <div>
                      <div className="relative h-24 w-full rounded-xl overflow-hidden bg-lime-tint">
                        <FacilityImageOrFallback
                          facility={f}
                          compact
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover"
                        />
                        {f.supplyStatus !== "seeded_unclaimed" && (
                          <span className="absolute bottom-1.5 right-1.5 rounded-full bg-dark-slate/80 backdrop-blur-sm text-on-primary px-2 py-0.5 text-[9px] font-bold inline-flex items-center gap-1">
                            <Icon name="verified" className="text-[10px] text-electric-volt" />
                            <span>معتمد</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleCompareFacility(f.id)}
                          aria-label={`إزالة ${f.nameAr} من المقارنة`}
                          className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-dark-slate/80 text-on-primary flex items-center justify-center shadow"
                        >
                          <Icon name="close" className="text-[12px]" />
                        </button>
                      </div>
                      <Link
                        href={`/academy/${f.slug}`}
                        className="block font-card-title-sm text-xs text-dark-slate mt-2 leading-snug line-clamp-2 hover:text-primary"
                      >
                        {f.nameAr}
                      </Link>
                      <span className="text-[10px] text-outline inline-flex items-center gap-0.5 mt-0.5 truncate max-w-full">
                        <Icon name="location_on" className="text-[11px] shrink-0 text-primary" />
                        <span className="truncate">{f.district || f.city}</span>
                      </span>
                    </div>
                    <div className="text-sm font-black text-primary pt-1.5 border-t border-border-hairline">
                      {(() => {
                        const price = getPrice(f);
                        return price != null ? (
                          <>
                            {price.toLocaleString("en-US")}{" "}
                            <span className="text-[10px] font-bold text-outline">ج.م/شهر</span>
                          </>
                        ) : (
                          <span className="text-xs font-bold text-outline">غير معلن</span>
                        );
                      })()}
                    </div>
                  </div>
                ))}
              </div>

              {/* Criterion-by-Criterion Responsive Cards (No Horizontal Cutoff) */}
              {criteriaRows.map((row) => (
                <section
                  key={row.label}
                  className="bg-surface-card rounded-2xl p-3.5 shadow-card border border-border-hairline flex flex-col gap-2.5"
                >
                  <div className="flex items-center gap-1.5 text-dark-slate font-extrabold text-xs pb-2 border-b border-border-hairline">
                    <Icon name={row.icon} className="text-[16px] text-primary" />
                    <span>{row.label}</span>
                  </div>
                  <div
                    className={`grid gap-2 ${
                      compared.length === 1 ? "grid-cols-1" : "grid-cols-2"
                    }`}
                  >
                    {compared.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-xl bg-surface-snow border border-border-hairline p-2.5 flex flex-col gap-1 min-w-0"
                      >
                        <span className="text-[10px] font-bold text-outline truncate">
                          {f.nameAr}
                        </span>
                        <div className="min-w-0 break-words">{row.render(f)}</div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}

              {/* Quick Actions per Facility on Mobile */}
              <section className="bg-surface-card rounded-2xl p-3.5 shadow-card border border-border-hairline flex flex-col gap-2.5">
                <div className="flex items-center gap-1.5 text-dark-slate font-extrabold text-xs pb-2 border-b border-border-hairline">
                  <Icon name="chat" className="text-[16px] text-primary" />
                  <span>التواصل وإجراءات الحجز المباشر</span>
                </div>
                <div className="flex flex-col gap-2">
                  {compared.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl bg-surface-snow border border-border-hairline p-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-bold text-dark-slate truncate min-w-0 flex-1">
                        {f.nameAr}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          href={`/academy/${f.slug}`}
                          className="px-3 py-1.5 rounded-full bg-lime-tint text-primary text-[11px] font-bold"
                        >
                          التفاصيل
                        </Link>
                        <button
                          type="button"
                          onClick={() => openWhatsapp(f)}
                          title={!isAuthenticated ? "يتطلب تسجيل الدخول للتواصل المباشر" : undefined}
                          className="px-3 py-1.5 rounded-full bg-action-whatsapp hover:opacity-90 text-on-primary text-[11px] font-bold inline-flex items-center gap-1 transition-opacity"
                        >
                          {!isAuthenticated && <Icon name="lock" className="text-[12px]" />}
                          <span>{isAuthenticated ? "واتساب" : "واتساب (تسجيل)"}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Desktop Side-by-Side Table View */}
            <div className="hidden lg:block overflow-x-auto bg-surface-card rounded-2xl shadow-card border border-border-hairline">
              <table className="w-full text-right border-collapse table-fixed">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-snow">
                    <th className="p-5 w-56 align-bottom">
                      <span className="block text-[11px] font-bold text-primary mb-1">نظام المفاضلة</span>
                      <span className="block font-card-title text-base text-dark-slate">المعايير المعتمدة</span>
                      <span className="block text-[11px] font-medium text-outline mt-1 leading-relaxed">
                        تم تدقيق المواصفات بالتعاون المباشر مع إدارات المسابح.
                      </span>
                    </th>
                    {compared.map((f) => (
                      <th key={f.id} className="p-4 align-top">
                        <div className="flex flex-col gap-2.5">
                          <div className="relative rounded-2xl overflow-hidden bg-lime-tint">
                            <FacilityImageOrFallback
                              facility={f}
                              compact
                              className="w-full h-32 rounded-2xl"
                              imgClassName="w-full h-32 object-cover rounded-2xl"
                            />
                            {f.supplyStatus !== "seeded_unclaimed" && (
                              <span className="absolute top-2 right-2 rounded-full bg-dark-slate/80 backdrop-blur-sm text-on-primary px-2.5 py-0.5 text-[10px] font-bold inline-flex items-center gap-1">
                                <Icon name="verified" className="text-[12px] text-electric-volt" />
                                <span>منشأة موثقة</span>
                              </span>
                            )}
                          </div>
                          <Link
                            href={`/academy/${f.slug}`}
                            className="font-card-title text-dark-slate hover:text-primary transition-colors"
                          >
                            {f.nameAr}
                          </Link>
                          <button
                            type="button"
                            onClick={() => toggleCompareFacility(f.id)}
                            className="inline-flex items-center justify-center gap-1 rounded-xl bg-surface-snow hover:bg-error-container/40 text-text-muted hover:text-status-danger border border-border-hairline px-3 py-1.5 text-[11px] font-bold transition-colors"
                          >
                            <Icon name="close" className="text-[12px]" />
                            <span>إزالة من المقارنة</span>
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline text-sm">
                  {criteriaRows.map((row) => (
                    <tr key={row.label} className="hover:bg-surface-snow/70 transition-colors">
                      <td className="p-4 font-bold text-on-secondary-fixed-variant">
                        <div className="flex items-center gap-2">
                          <Icon name={row.icon} className="text-[16px] text-primary" />
                          <span>{row.label}</span>
                        </div>
                      </td>
                      {compared.map((f) => (
                        <td key={f.id} className="p-4 align-middle">
                          {row.render(f)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="bg-surface-snow/60">
                    <td className="p-4 font-bold text-on-secondary-fixed-variant">الإجراءات المباشرة</td>
                    {compared.map((f) => (
                      <td key={f.id} className="p-4">
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => openWhatsapp(f)}
                            className="px-4 py-2.5 rounded-xl bg-action-whatsapp hover:opacity-90 text-on-primary text-xs font-bold text-center inline-flex items-center justify-center gap-1.5 shadow-sm transition-opacity"
                          >
                            <Icon name={isAuthenticated ? "chat" : "lock"} className="text-[14px]" />
                            <span>
                              {isAuthenticated ? "واتساب المنشأة" : "سجّل للتواصل عبر واتساب"}
                            </span>
                          </button>
                          <Link
                            href={`/academy/${f.slug}`}
                            className="px-4 py-2.5 rounded-xl bg-lime-tint hover:bg-primary-fixed text-primary text-xs font-bold text-center transition-colors"
                          >
                            عرض تفاصيل المنشأة
                          </Link>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Bottom Verification Note */}
            <div className="rounded-2xl bg-lime-tint/70 border border-primary/15 px-4 py-3 text-xs font-bold text-text-muted flex items-center gap-2">
              <Icon name="verified" className="text-[17px] text-primary shrink-0" />
              <span>
                بيانات المقارنة يتم تحديثها ومراجعتها ميدانياً من قبل فريق كابتنلي المعتمد بالتعاون مع المنشآت والاتحاد.
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
