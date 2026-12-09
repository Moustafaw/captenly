"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Coach } from "@/types/captenly";
import { useCaptenly } from "@/context/CaptenlyContext";
import { ContactChannelsBar } from "@/components/editorial/ContactChannelsBar";
import { CaptenlyImage } from "@/components/CaptenlyImage";

interface VerifiedCoachCardProps {
  coach: Coach;
  layout?: "default" | "compact-row" | "compact-grid";
}

export function VerifiedCoachCard({ coach, layout = "default" }: VerifiedCoachCardProps) {
  const { createStructuredWhatsappLead, currentPersona, minorAthletes, isFavorite, toggleFavorite } =
    useCaptenly();
  const fav = isFavorite(coach.id);

  const hasVerifiedBadges = Boolean(coach.isVerifiedCoach && coach.badges.length > 0);
  const isOwnCoachProfile =
    currentPersona.role !== "guest" &&
    (currentPersona.linkedCoachId === coach.id ||
      (Boolean(currentPersona.memberCode) &&
        coach.SingleCoachId.toUpperCase() === (currentPersona.memberCode || "").toUpperCase()));

  const handleWhatsappLead = () => {
    const { whatsappUrl } = createStructuredWhatsappLead({
      targetType: "coach",
      targetId: coach.id,
      targetNameAr: coach.fullNameAr,
      whatsappNumber: coach.whatsappNumber,
      inquirerNameAr: currentPersona.fullNameAr,
      inquirerPhone: currentPersona.phone,
      athleteAge: minorAthletes[0]?.age || 25,
      requestedSpecialtyAr: coach.specialties[0]?.nameAr || "حصة تقييم",
      preferredScheduleAr: "بالتنسيق مع الكابتن",
    });
    if (whatsappUrl) {
      window.open(whatsappUrl, "_blank", "noopener,noreferrer");
    }
  };

  if (layout === "compact-row") {
    return (
      <article className="bg-surface-card border border-border-hairline rounded-xl p-3 shadow-card flex items-center justify-between gap-2.5 hover:border-primary/35 transition-colors">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Link href={`/c/${coach.slug}`} className="relative shrink-0">
            {coach.avatarUrl ? (
              <CaptenlyImage
                width={44}
                height={44}
                className="w-11 h-11 rounded-full object-cover border border-outline-variant bg-surface-container-low"
                alt={coach.fullNameAr}
                src={coach.avatarUrl}
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-sm">
                {coach.fullNameAr.slice(0, 2)}
              </div>
            )}
            {hasVerifiedBadges && (
              <span
                title="كابتن موثق بالشارات الرسمية"
                className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-on-primary flex items-center justify-center text-[9px] font-bold border-2 border-surface-card"
              >
                ✓
              </span>
            )}
          </Link>

          <div className="min-w-0 flex-1">
            <Link href={`/c/${coach.slug}`} className="hover:text-primary transition-colors">
              <h3 className="font-card-title-sm text-xs text-on-surface truncate">
                {coach.fullNameAr}
              </h3>
            </Link>
            <p className="text-[11px] text-on-surface-variant truncate">
              {coach.specialties[0]?.nameAr || coach.titleAr || coach.city} ·{" "}
              {hasVerifiedBadges ? `موثق (${coach.badges.length} شارات)` : "مسجّل — بانتظار التوثيق"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => toggleFavorite(coach.id)}
            aria-label={fav ? "إزالة الكابتن من المفضلة" : "حفظ الكابتن"}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
              fav
                ? "bg-primary border-primary text-on-primary"
                : "bg-surface-card border-outline-variant text-on-surface-variant hover:text-primary"
            }`}
          >
            <Icon name={fav ? "bookmark" : "bookmark_border"} className="text-[14px]" />
          </button>
          <Link
            href={`/c/${coach.slug}`}
            className="px-3 py-1.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-[11px] font-bold transition-colors"
          >
            {isOwnCoachProfile ? "ملفي" : "الملف"}
          </Link>
        </div>
      </article>
    );
  }

  if (layout === "compact-grid") {
    return (
      <article className="bg-surface-card border border-border-hairline rounded-xl p-2.5 shadow-xs flex flex-col justify-between gap-2 h-full hover:border-primary/35 transition-colors">
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <Link href={`/c/${coach.slug}`} className="relative shrink-0">
                {coach.avatarUrl ? (
                  <CaptenlyImage
                    width={44}
                    height={44}
                    className="w-11 h-11 rounded-full object-cover border border-outline-variant bg-surface-container-low"
                    alt={coach.fullNameAr}
                    src={coach.avatarUrl}
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-xs">
                    {coach.fullNameAr.slice(0, 2)}
                  </div>
                )}
                {hasVerifiedBadges && (
                  <span
                    title="كابتن موثق بالشارات الرسمية"
                    className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-on-primary flex items-center justify-center text-[9px] font-bold border-2 border-surface-card"
                  >
                    ✓
                  </span>
                )}
              </Link>
              <div className="min-w-0">
                <Link href={`/c/${coach.slug}`} className="hover:text-primary transition-colors">
                  <h3 className="font-card-title-sm text-xs text-on-surface line-clamp-1">
                    {coach.fullNameAr}
                  </h3>
                </Link>
                <p className="font-mono text-[10px] text-primary font-bold tabular-nums truncate">
                  {coach.SingleCoachId}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleFavorite(coach.id)}
              aria-label={fav ? "إزالة الكابتن من المفضلة" : "حفظ الكابتن"}
              className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                fav
                  ? "bg-primary border-primary text-on-primary"
                  : "bg-surface-card border-outline-variant text-on-surface-variant hover:text-primary"
              }`}
            >
              <Icon name={fav ? "bookmark" : "bookmark_border"} className="text-[13px]" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {hasVerifiedBadges ? (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-bold">
                <Icon name="verified" className="text-[11px]" />
                <span>موثق ({coach.badges.length} شارات)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant text-[10px] font-bold">
                <span>مسجّل</span>
              </span>
            )}
          </div>

          <p className="text-[11px] text-on-surface-variant truncate">
            {coach.specialties[0]?.nameAr || coach.titleAr || coach.city} · {coach.city}
          </p>

          <p className="text-xs font-black text-primary tabular-nums">
            {coach.privatePackage8Egp > 0
              ? `${coach.privatePackage8Egp.toLocaleString("en-US")} ج.م`
              : "بالتواصل المباشر"}
          </p>
        </div>

        <footer className="pt-2 border-t border-border-hairline flex items-center gap-1.5">
          <Link
            href={`/c/${coach.slug}`}
            className="flex-1 py-1.5 px-2 rounded-full bg-primary hover:bg-tertiary text-on-primary text-[11px] font-bold text-center transition-colors"
          >
            {isOwnCoachProfile ? "ملفي" : "الملف"}
          </Link>
          {isOwnCoachProfile ? (
            <Link
              href="/dashboard/coach"
              className="px-2.5 py-1.5 rounded-full bg-lime-tint text-primary text-[11px] font-bold shrink-0 hover:bg-primary/15 transition-colors"
            >
              إدارة
            </Link>
          ) : (
            coach.whatsappNumber && (
              <button
                type="button"
                onClick={handleWhatsappLead}
                className="px-2.5 py-1.5 rounded-full bg-lime-tint text-primary text-[11px] font-bold shrink-0 hover:bg-primary/15 transition-colors cursor-pointer"
              >
                واتساب
              </button>
            )
          )}
        </footer>
      </article>
    );
  }

  return (
    <article className="bg-surface-card border border-border-hairline rounded-xl p-4 shadow-[0_4px_20px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3 h-full hover:border-primary/35 transition-all">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <Link href={`/c/${coach.slug}`} className="relative shrink-0">
              {coach.avatarUrl ? (
                <CaptenlyImage
                  width={56}
                  height={56}
                  className="w-14 h-14 rounded-full object-cover border border-outline-variant bg-surface-container-low"
                  alt={coach.fullNameAr}
                  src={coach.avatarUrl}
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-lg">
                  {coach.fullNameAr.slice(0, 2)}
                </div>
              )}
              {hasVerifiedBadges && (
                <span
                  title="كابتن موثق بالشارات الرسمية"
                  className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-primary text-on-primary flex items-center justify-center text-[11px] font-bold border-2 border-surface-card"
                >
                  ✓
                </span>
              )}
            </Link>

            <div className="min-w-0">
              <Link href={`/c/${coach.slug}`} className="hover:text-primary transition-colors">
                <h3 className="font-card-title-sm text-on-surface truncate">{coach.fullNameAr}</h3>
              </Link>
              {coach.titleAr && (
                <p className="font-micro-caption text-on-surface-variant truncate">{coach.titleAr}</p>
              )}
              <p className="font-mono text-[11px] text-primary font-bold tabular-nums mt-0.5">
                {coach.SingleCoachId}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => toggleFavorite(coach.id)}
            aria-label={fav ? "إزالة الكابتن من المفضلة" : "حفظ الكابتن"}
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
              fav
                ? "bg-primary border-primary text-on-primary"
                : "bg-surface-card border-outline-variant text-on-surface-variant hover:text-primary"
            }`}
          >
            <Icon name={fav ? "bookmark" : "bookmark_border"} className="text-[15px]" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {hasVerifiedBadges ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-lime-tint text-primary font-badge-label text-[11px]">
              <Icon name="verified" className="text-[13px]" />
              <span>كابتن موثق رسمياً ({coach.badges.length} شارات)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant border border-border-hairline font-badge-label text-[11px]">
              <Icon name="person" className="text-[13px] text-on-surface" />
              <span>كابتن مسجّل — بانتظار التوثيق</span>
            </span>
          )}
          {coach.specialties[0]?.nameAr && (
            <span className="px-2.5 py-1 rounded-full bg-lime-tint/70 text-on-surface font-micro-caption font-bold">
              {coach.specialties[0].nameAr}
            </span>
          )}
          {coach.rating > 0 && (
            <span className="inline-flex items-center gap-0.5 font-badge-label text-status-warning text-[11px]">
              <Icon name="star" className="text-[13px]" />
              {coach.rating}
            </span>
          )}
        </div>

        {coach.bioAr && (
          <p className="font-body-compact text-on-surface-variant line-clamp-2">{coach.bioAr}</p>
        )}

        <div className="flex items-baseline justify-between pt-2 border-t border-border-hairline">
          <span className="font-micro-caption text-on-surface-variant">باقة 8 حصص</span>
          <span className="font-price-tag text-primary tabular-nums text-[15px]">
            {coach.privatePackage8Egp > 0
              ? `${coach.privatePackage8Egp.toLocaleString("en-US")} ج.م`
              : "بالتواصل المباشر"}
          </span>
        </div>
      </div>

      <footer className="pt-2 border-t border-border-hairline flex flex-wrap items-center gap-2">
        <Link
          href={`/c/${coach.slug}`}
          className="flex-1 min-w-[100px] py-2 px-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-badge-label text-[12px] transition-colors text-center"
        >
          {isOwnCoachProfile ? "معاينة ملفي" : "الملف والشارات"}
        </Link>
        {isOwnCoachProfile ? (
          <Link
            href="/dashboard/coach"
            className="flex-1 min-w-[116px] py-2 px-3 rounded-full bg-lime-tint text-primary font-badge-label text-[12px] hover:bg-primary/15 transition-colors text-center"
          >
            لوحة الكابتن
          </Link>
        ) : (
          <div className="flex-1 min-w-[116px] flex justify-end">
            <ContactChannelsBar
              supplyStatus="verified_active"
              whatsappNumber={coach.whatsappNumber}
              facebookUrl={coach.facebookUrl}
              instagramUrl={coach.instagramUrl}
              onWhatsappClick={handleWhatsappLead}
              compact
              fullWidthPrimary
            />
          </div>
        )}
      </footer>
    </article>
  );
}
