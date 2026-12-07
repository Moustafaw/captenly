"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Facility } from "@/types/captenly";
import { useCaptenly } from "@/context/CaptenlyContext";
import { useState } from "react";
import { ContactChannelsBar } from "@/components/editorial/ContactChannelsBar";
import { getFacilityBookablePackages, getFacilityStartingPriceEgp } from "@/lib/facilityPricing";
import { cleanPublicAddressAr } from "@/lib/maps";

import { FacilityImageOrFallback, resolveFacilityImage } from "./FacilityImageOrFallback";

export { FacilityImageOrFallback, resolveFacilityImage };

interface FacilityCardProps {
  facility: Facility;
  onSelectCompareFeedback?: (msg: string) => void;
}

export function FacilityCard({ facility, onSelectCompareFeedback }: FacilityCardProps) {
  const {
    isFavorite,
    toggleFavorite,
    compareFacilityIds,
    toggleCompareFacility,
    createStructuredWhatsappLead,
    currentPersona,
    minorAthletes,
  } = useCaptenly();

  const [shareCopied, setShareCopied] = useState(false);

  const fav = isFavorite(facility.id);
  const inCompare = compareFacilityIds.includes(facility.id);
  const isUnclaimed = facility.supplyStatus === "seeded_unclaimed";
  const isVerified = facility.supplyStatus === "verified_active";
  const bookablePackages = getFacilityBookablePackages(facility);
  const basePackage = bookablePackages[0];
  const startingPrice = getFacilityStartingPriceEgp(facility);
  const monthlyPrice = startingPrice > 0 ? startingPrice : null;

  const cityLabel = cleanPublicAddressAr(facility.city);
  const districtLabel = cleanPublicAddressAr(facility.district);

  const handleCompareClick = () => {
    const res = toggleCompareFacility(facility.id);
    if (!onSelectCompareFeedback) return;
    if (!res.ok && res.messageAr) {
      onSelectCompareFeedback(res.messageAr);
    } else {
      const nextCount = inCompare ? compareFacilityIds.length - 1 : compareFacilityIds.length + 1;
      onSelectCompareFeedback(
        inCompare
          ? `تمت إزالة «${facility.nameAr}» من المقارنة (${nextCount} من 4)`
          : `تمت إضافة «${facility.nameAr}» للمقارنة (${nextCount} من 4 — الحد الأقصى 4)`
      );
    }
  };

  const handleWhatsappLead = () => {
    const { whatsappUrl } = createStructuredWhatsappLead({
      targetType: "facility",
      targetId: facility.id,
      targetNameAr: facility.nameAr,
      whatsappNumber: facility.whatsappNumber,
      inquirerNameAr: currentPersona.fullNameAr,
      inquirerPhone: currentPersona.phone,
      athleteAge: minorAthletes[0]?.age || 25,
      requestedSpecialtyAr: facility.specialtiesAr[0] || "استفسار عن الباقات",
      preferredScheduleAr: "الفترة المسائية",
    });
    if (whatsappUrl) {
      window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handleShareWhatsapp = () => {
    const priceSnippet = monthlyPrice ? ` — الاشتراك يبدأ من ${monthlyPrice} ج.م` : "";
    const shareText = `شوف صفحة ${facility.nameAr} (${facility.city}) على كابتنلي${priceSnippet}: ${
      typeof window !== "undefined" ? `${window.location.origin}/academy/${facility.slug}` : ""
    }`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(shareText).catch(() => undefined);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
  };

  // G05 Card 1C: Public directory (seeded_unclaimed) — distinct surface, no direct contact buttons
  if (isUnclaimed) {
    return (
      <article className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-4 h-full hover:border-primary/35 transition-colors">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-card border border-outline-variant text-on-surface-variant font-badge-label text-[11px]">
              <Icon name="public" className="text-[13px]" />
              <span>مدرج من الدليل العام</span>
            </span>

            <div className="flex items-center gap-1.5">
              {facility.rating > 0 && (
                <span className="inline-flex items-center gap-1 font-badge-label text-on-surface tabular-nums">
                  <Icon name="star" className="text-[14px] text-status-warning" />
                  <span>
                    {facility.rating}
                    {facility.reviewsCount > 0 ? ` (${facility.reviewsCount})` : ""}
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={() => toggleFavorite(facility.id)}
                aria-label={fav ? "إزالة من المفضلة" : "حفظ المنشأة في المفضلة"}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                  fav
                    ? "bg-primary border-primary text-on-primary"
                    : "bg-surface-card border-outline-variant text-on-surface-variant hover:text-primary"
                }`}
              >
                <Icon name={fav ? "bookmark" : "bookmark_border"} className="text-[15px]" />
              </button>
            </div>
          </div>

          <Link href={`/academy/${facility.slug}`} className="hover:text-primary transition-colors">
            <h3 className="font-card-title text-card-title text-on-surface leading-snug">
              {facility.nameAr}
            </h3>
          </Link>

          <p className="font-body-compact text-on-surface-variant flex items-center gap-1">
            <Icon name="location_on" className="text-[15px] text-primary shrink-0" />
            <span className="truncate">
              {districtLabel ? `${districtLabel} · ${cityLabel}` : cityLabel}
            </span>
          </p>

          <p className="font-body-compact text-on-surface-variant line-clamp-2">
            بيانات من الدليل العام لمساعدتك في معرفة الموقع. لم تُسجّل المنشأة باقاتها على المنصة بعد.
          </p>
        </div>

        <footer className="pt-3 border-t border-outline-variant flex items-center gap-2">
          <Link
            href={`/academy/${facility.slug}`}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-full bg-surface-card border border-outline-variant text-primary hover:bg-lime-tint font-badge-label transition-colors"
          >
            <span>عرض الموقع والتفاصيل</span>
            <Icon name="chevron_left" className="text-[15px]" />
          </Link>
          <button
            type="button"
            onClick={handleCompareClick}
            aria-label="إضافة للمقارنة"
            title={inCompare ? "مضاف للمقارنة" : "أضف للمقارنة الجانبية"}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
              inCompare
                ? "bg-primary border-primary text-on-primary"
                : "bg-surface-card border-outline-variant text-on-surface-variant hover:text-primary"
            }`}
          >
            <Icon name="compare_arrows" className="text-[16px]" />
          </button>
        </footer>
      </article>
    );
  }

  // G05 Card 1A (verified_active) & 1B (registered unverified)
  return (
    <article className="bg-surface-card border border-border-hairline rounded-xl overflow-hidden flex flex-col justify-between h-full group hover:border-primary/35 shadow-[0_4px_20px_rgba(15,23,42,0.04)] transition-all">
      <div>
        <div className="relative w-full h-44 overflow-hidden bg-lime-tint">
          <Link href={`/academy/${facility.slug}`} className="block w-full h-full">
            <FacilityImageOrFallback
              facility={facility}
              className="w-full h-full"
              imgClassName="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </Link>

          {/* Honest OQ-008 verification status badge */}
          <div className="absolute top-3 right-3 flex flex-wrap gap-1.5">
            {isVerified ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-card/95 text-primary font-badge-label text-[11px] shadow-sm border border-primary/15">
                <Icon name="verified" className="text-[14px]" />
                <span>منشأة موثقة رسمياً</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-card/95 text-on-surface-variant border border-outline-variant font-badge-label text-[11px] shadow-sm">
                <Icon name="schedule" className="text-[13px] text-outline" />
                <span>
                  {facility.locations && facility.locations.length > 1
                    ? `أكاديمية (${facility.locations.length} مواقع) — بانتظار التوثيق`
                    : "حساب مسجّل — بانتظار التوثيق"}
                </span>
              </span>
            )}
          </div>

          <div className="absolute top-3 left-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleFavorite(facility.id)}
              aria-label={fav ? "إزالة من المفضلة" : "حفظ المنشأة في المفضلة"}
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors shadow-sm ${
                fav
                  ? "bg-primary border-primary text-on-primary"
                  : "bg-surface-card/95 border-border-hairline text-on-surface hover:text-primary"
              }`}
            >
              <Icon name={fav ? "bookmark" : "bookmark_border"} className="text-[16px]" />
            </button>

            <button
              type="button"
              onClick={handleCompareClick}
              aria-label="إضافة للمقارنة"
              title={inCompare ? "مضاف للمقارنة" : "أضف للمقارنة الجانبية"}
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors shadow-sm ${
                inCompare
                  ? "bg-primary border-primary text-on-primary"
                  : "bg-surface-card/95 border-border-hairline text-on-surface hover:text-primary"
              }`}
            >
              <Icon name="compare_arrows" className="text-[15px]" />
            </button>
          </div>

          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
            {facility.poolSpecs?.isHeatedWinter && (
              <span className="px-2.5 py-0.5 rounded-full bg-dark-slate/80 text-on-primary font-micro-caption text-[10px] font-bold">
                مسبح مدفأ شتاءً
              </span>
            )}
            {facility.poolSpecs?.hasLadiesOnlySlots || facility.gymSpecs?.hasLadiesOnlySlots ? (
              <span className="px-2.5 py-0.5 rounded-full bg-lime-tint text-primary font-micro-caption text-[10px] font-bold border border-primary/15">
                مواعيد للسيدات
              </span>
            ) : null}
          </div>
        </div>

        <div className="p-4 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/academy/${facility.slug}`} className="group-hover:text-primary transition-colors min-w-0">
              <h3 className="font-card-title text-card-title text-on-surface leading-snug line-clamp-1">
                {facility.nameAr}
              </h3>
            </Link>
            {facility.rating > 0 && (
              <span className="inline-flex items-center gap-1 text-status-warning font-badge-label text-[11px] shrink-0">
                <Icon name="star" className="text-[14px]" />
                {facility.rating}
              </span>
            )}
          </div>

          <p className="font-body-compact text-on-surface-variant flex items-center gap-1">
            <Icon name="location_on" className="text-[15px] text-primary shrink-0" />
            <span className="truncate">
              {cityLabel}
              {districtLabel ? ` · ${districtLabel}` : ""}
              {facility.locations && facility.locations.length > 1
                ? ` · +${facility.locations.length - 1} مواقع`
                : ""}
            </span>
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            {facility.specialtiesAr.slice(0, 3).map((spec) => (
              <span
                key={spec}
                className="px-2 py-0.5 rounded-full bg-lime-tint text-primary font-micro-caption font-bold"
              >
                {spec}
              </span>
            ))}
          </div>

          <div className="flex items-baseline justify-between pt-2 mt-1 border-t border-border-hairline">
            {monthlyPrice ? (
              <>
                <span className="font-price-tag text-primary tabular-nums">
                  {monthlyPrice.toLocaleString("en-US")} ج.م
                </span>
                <span className="font-micro-caption text-on-surface-variant tabular-nums">
                  {basePackage ? `باقة ${basePackage.sessionsCount} حصة` : "الاشتراك الشهري الموثق"}
                </span>
              </>
            ) : (
              <span className="font-badge-label text-on-surface-variant">
                الأسعار والمواعيد داخل الصفحة
              </span>
            )}
          </div>
        </div>
      </div>

      <footer className="px-4 pb-4 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <Link
            href={`/academy/${facility.slug}`}
            className="px-3.5 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary font-badge-label text-[12px] transition-colors shrink-0"
          >
            التفاصيل
          </Link>
          <ContactChannelsBar
            supplyStatus={facility.supplyStatus}
            whatsappNumber={facility.whatsappNumber}
            facebookUrl={facility.facebookUrl}
            instagramUrl={facility.instagramUrl}
            onWhatsappClick={handleWhatsappLead}
            compact
          />
        </div>

        <button
          type="button"
          onClick={handleShareWhatsapp}
          title="مشاركة الصفحة"
          aria-label="مشاركة الصفحة"
          className="w-8 h-8 rounded-full bg-surface-card border border-outline-variant hover:bg-lime-tint text-on-surface-variant hover:text-primary flex items-center justify-center transition-colors shrink-0"
        >
          <Icon name={shareCopied ? "check" : "share"} className="text-[15px]" />
        </button>
      </footer>
    </article>
  );
}
