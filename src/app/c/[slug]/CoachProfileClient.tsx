"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { ContactChannelsBar } from "@/components/editorial/ContactChannelsBar";
import { GuestFloatingAuthBar } from "@/components/auth/GuestFloatingAuthBar";
import { ShareButton } from "@/components/editorial/ShareButton";
import {
  ScreenLoadingSkeleton,
  ArticleCard,
} from "@/components/editorial/ScreenStatePrimitives";
import { JoinRequestModal } from "@/components/editorial/JoinRequestModal";

export default function CoachPublicProfilePage() {
  const routeParams = useParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(routeParams?.slug) ? routeParams.slug[0] : routeParams?.slug || "";
  const {
    coaches,
    articles,
    createStructuredWhatsappLead,
    currentPersona,
    minorAthletes,
    isAuthenticated,
    openAuthGateModal,
    publicSupplyHydrated,
  } = useCaptenly();
  const isFacilityManager = isAuthenticated && currentPersona.role === "facility_manager";
  const isAthleteOrParent =
    isAuthenticated &&
    (currentPersona.role === "adult_athlete" || currentPersona.role === "parent");
  const coach = coaches.find((c) => c.slug === slug || c.id === slug);
  const coachArticles = coach
    ? articles.filter(
        (a) => a.authorEntityId === coach.id || a.authorNameAr.trim() === coach.fullNameAr.trim()
      )
    : [];

  const [leadCode, setLeadCode] = useState<string | null>(null);
  const [selectedSessions, setSelectedSessions] = useState<8 | 12>(8);
  const [selectedOfferId, setSelectedOfferId] = useState<string>("");
  const [copiedCoachId, setCopiedCoachId] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  const handleCopyCoachId = async (code: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(code);
        setCopiedCoachId(true);
        setTimeout(() => setCopiedCoachId(false), 2000);
      }
    } catch {
      setCopiedCoachId(false);
    }
  };

  if (!coach && !publicSupplyHydrated) {
    return (
      <div className="min-h-screen bg-canvas-alabaster pt-8 pb-16 px-margin lg:px-margin-desktop">
        <div className="max-w-5xl mx-auto">
          <ScreenLoadingSkeleton cards={3} label="جاري تحميل ملف الكابتن..." />
        </div>
      </div>
    );
  }

  if (!coach) {
    return (
      <div className="min-h-screen bg-canvas-alabaster pt-8 pb-16 px-margin lg:px-margin-desktop">
        <div className="max-w-2xl mx-auto bg-surface-card border border-outline-variant rounded-3xl p-10 text-center shadow-[0_12px_36px_rgba(11,28,46,0.06)] flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-lime-tint border border-primary/25 text-primary flex items-center justify-center">
            <Icon name="verified_user" className="text-[32px] text-primary" />
          </div>
          <h1 className="font-section-title text-section-title text-on-surface font-black">
            ملف الكابتن غير متوفر أو قيد التوثيق
          </h1>
          <p className="font-body-default text-on-surface-variant">
            تظهر ملفات الكباتن المستقلة فقط بعد قيام الكابتن بتسجيل حسابه بنفسه ومراجعة شهاداته لشارات التوثيق.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {isFacilityManager ? (
              <Link
                href="/dashboard/facility"
                className="px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-sm transition"
              >
                إدارة كباتن منشأتك
              </Link>
            ) : !isAthleteOrParent ? (
              <Link
                href="/claim?mode=coach"
                className="px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-sm transition"
              >
                سجّل ووثّق ككابتن الآن
              </Link>
            ) : null}
            <Link
              href="/coaches"
              className="px-6 py-2.5 rounded-full bg-lime-tint border border-primary/20 text-primary font-bold text-sm hover:bg-primary hover:text-on-primary transition"
            >
              تصفح الدليل المعتمد
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleWhatsappLead = () => {
    const res = createStructuredWhatsappLead({
      targetType: "coach",
      targetId: coach.id,
      targetNameAr: coach.fullNameAr,
      whatsappNumber: coach.whatsappNumber,
      inquirerNameAr: currentPersona.fullNameAr,
      inquirerPhone: currentPersona.phone,
      athleteAge: minorAthletes[0]?.age || 25,
      requestedSpecialtyAr: `${coach.specialties[0]?.nameAr || "تدريب سباحة"} (${selectedSessions} حصص)`,
      preferredScheduleAr: "بالتنسيق مع الكابتن",
    });
    setLeadCode(res.referralCode);
    if (res.whatsappUrl) {
      window.open(res.whatsappUrl, "_blank", "noopener,noreferrer");
    }
  };

  const activeBadges = Array.isArray(coach.badges)
    ? coach.badges.filter((b) => !b.status || b.status === "active")
    : [];
  const isOfficiallyVerified = Boolean(coach.isVerifiedCoach && activeBadges.length > 0);
  const isOwnCoachProfile =
    isAuthenticated &&
    (currentPersona.linkedCoachId === coach.id ||
      (Boolean(currentPersona.memberCode) &&
        coach.SingleCoachId.toUpperCase() === (currentPersona.memberCode || "").toUpperCase()));
  const isFacilityAccount = isAuthenticated && currentPersona.role === "facility_manager";

  return (
    <div className="min-h-screen bg-canvas-alabaster pt-6 pb-20 lg:pb-16">
      <div className="max-w-[1180px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-6">
        {/* Bright Luxury Coach Hero */}
        <section className="relative rounded-[24px] bg-surface-card text-on-surface p-6 md:p-8 border border-outline-variant shadow-[0_8px_30px_rgba(15,23,42,0.04)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-lime-tint/80 blur-3xl"
          />
          <div className="relative z-10 lg:col-span-8 flex flex-col sm:flex-row items-start sm:items-center gap-6">
            {coach.avatarUrl ? (
              <img
                src={coach.avatarUrl}
                alt={coach.fullNameAr}
                className="w-24 h-24 rounded-2xl object-cover border-2 border-primary shadow-sm shrink-0"
              />
            ) : (
              <div className="w-24 h-24 rounded-2xl bg-lime-tint text-primary flex items-center justify-center font-extrabold text-2xl border-2 border-primary/30 shrink-0">
                {coach.fullNameAr.slice(0, 2)}
              </div>
            )}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {isOfficiallyVerified ? (
                  <span className="px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 font-badge-label text-xs font-bold inline-flex items-center gap-1">
                    <Icon name="verified" className="text-[14px]" />
                    <span>كابتن موثق رسمياً</span>
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-canvas-alabaster text-on-surface-variant border border-outline-variant font-badge-label text-xs font-bold inline-flex items-center gap-1">
                    <Icon name="schedule" className="text-[14px]" />
                    <span>كابتن مسجّل — بانتظار التوثيق</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyCoachId(coach.SingleCoachId)}
                  title="نسخ المعرف الموحد"
                  className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface hover:text-primary border border-outline-variant inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{coach.SingleCoachId}</span>
                  <Icon name={copiedCoachId ? "check" : "content_copy"} className="text-[13px]" />
                </button>
                <ShareButton
                  title={`${coach.fullNameAr} — ${coach.titleAr || "كابتن سباحة موثق"} | كابتنلي`}
                  text={`ملف ${coach.fullNameAr} المعتمد على منصة كابتنلي (${coach.city})`}
                  label="مشاركة الملف"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface hover:text-primary border border-outline-variant text-xs font-bold transition cursor-pointer"
                />
              </div>
              <h1 className="font-hero-headline text-[26px] md:text-[32px] text-on-surface">
                {coach.fullNameAr}
              </h1>
              {coach.titleAr && (
                <p className="font-body-default text-on-surface-variant">{coach.titleAr}</p>
              )}
              <div className="flex flex-wrap gap-4 text-xs font-bold text-on-surface-variant pt-1">
                <span className="inline-flex items-center gap-1">
                  <Icon name="location_on" className="text-[14px] text-primary" />
                  <span>
                    {coach.city}
                    {coach.district ? ` • ${coach.district}` : ""}
                  </span>
                </span>
                {(coach.verifiedReviewsCount > 0 || coach.rating > 0) && (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="star" className="text-[14px] text-status-warning" />
                    <span className="text-on-surface">
                      {coach.rating}
                      {coach.verifiedReviewsCount > 0 ? ` (${coach.verifiedReviewsCount} تقييم)` : ""}
                    </span>
                  </span>
                )}
                {coach.yearsExperience > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="trophy" className="text-[14px] text-primary" />
                    <span>{coach.yearsExperience} سنوات خبرة</span>
                  </span>
                )}
                <span className="text-primary">0% عمولة وساطة</span>
              </div>
            </div>
          </div>

          <div className="relative z-10 lg:col-span-4 flex flex-col items-stretch gap-3">
            <div className="bg-canvas-alabaster border border-outline-variant rounded-2xl p-4 text-right">
              <div className="text-xs font-bold text-on-surface-variant">سعر باقة {selectedSessions} حصص</div>
              <div className="text-2xl font-black text-primary mt-1">
                {(selectedSessions === 8 ? coach.privatePackage8Egp : coach.privatePackage12Egp) > 0
                  ? `${selectedSessions === 8 ? coach.privatePackage8Egp : coach.privatePackage12Egp} ج.م`
                  : "بالتواصل المباشر"}
              </div>
              <div className="text-[11px] text-on-surface-variant mt-1">
                يشمل متابعة التقييم ودفتر الحصص الـ QR
              </div>
            </div>

            {isOwnCoachProfile ? (
              <div className="rounded-2xl bg-lime-tint/80 border border-primary/25 p-4 flex flex-col gap-2.5">
                <div className="text-xs font-extrabold text-on-surface flex items-center gap-1.5">
                  <Icon name="verified_user" className="text-[16px] text-primary shrink-0" />
                  <span>أنت تعاين ملفك العام ككابتن</span>
                </div>
                <p className="text-[11px] text-on-surface-variant leading-relaxed">
                  تعديل الأسعار، المواعيد، والشهادات يتم مباشرة من لوحة الكابتن.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/dashboard/coach"
                    className="flex-1 py-2.5 px-4 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold text-center shadow-xs transition-colors"
                  >
                    إدارة ملفي والباقات ←
                  </Link>
                  <ShareButton
                    title={`${coach.fullNameAr} — ${coach.titleAr || "كابتن سباحة موثق"} | كابتنلي`}
                    text={`ملف ${coach.fullNameAr} المعتمد على منصة كابتنلي (${coach.city})`}
                    label="مشاركة"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-surface-card border border-outline-variant text-on-surface hover:text-primary text-xs font-bold transition cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              <>
                <ContactChannelsBar
                  supplyStatus="verified_active"
                  whatsappNumber={coach.whatsappNumber}
                  facebookUrl={coach.facebookUrl}
                  instagramUrl={coach.instagramUrl}
                  onWhatsappClick={handleWhatsappLead}
                  fullWidthPrimary
                />

                {!isFacilityAccount ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setJoinModalOpen(true)}
                      className="w-full py-2.5 px-4 rounded-full bg-dark-slate hover:bg-deep-carbon text-electric-volt text-xs font-bold text-center inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Icon name="person_add" className="text-[16px]" />
                      <span>إرسال طلب انضمام</span>
                    </button>

                    <Link
                      href={`/booking?coach=${coach.slug}`}
                      onClick={(e) => {
                        if (!isAuthenticated) {
                          e.preventDefault();
                          openAuthGateModal(`تجهيز حجز تدريب مع ${coach.fullNameAr}`);
                        }
                      }}
                      className="w-full py-2.5 px-4 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold text-center inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Icon name="calendar_month" className="text-[16px]" />
                      <span>تجهيز طلب حجز باقة وربط الكود ←</span>
                    </Link>
                  </>
                ) : (
                  <p className="rounded-xl bg-surface-container-low border border-outline-variant p-3 text-[11px] font-bold text-on-surface-variant text-center">
                    أنت تتصفح بحساب منشأة — الحجز متاح لحسابات السباحين وأولياء الأمور
                  </p>
                )}
              </>
            )}

            {leadCode && (
              <span className="text-xs text-primary font-bold font-mono text-center">
                كود إحالة الاستفسار: {leadCode}
              </span>
            )}
          </div>
        </section>

        {/* Body Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 flex flex-col gap-5">
            <section className="bg-surface-card rounded-[24px] p-6 border border-outline-variant shadow-[0_4px_20px_rgba(15,23,42,0.03)] flex flex-col gap-3">
              <h2 className="font-section-title text-section-title text-on-surface">
                النبذة المهنية والتخصصات
              </h2>
              <p className="font-body-default text-on-surface-variant leading-relaxed">{coach.bioAr}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                {coach.specialties.map((s) => (
                  <span
                    key={s.nameAr}
                    className="rounded-xl bg-canvas-alabaster border border-outline-variant px-3.5 py-2.5 text-on-surface font-bold text-xs inline-flex items-center gap-2"
                  >
                    <Icon name="check_circle" className="text-[15px] text-primary shrink-0" />
                    <span>{s.nameAr}</span>
                  </span>
                ))}
              </div>
            </section>

            <section className="bg-surface-card rounded-[24px] p-6 border border-outline-variant shadow-[0_4px_20px_rgba(15,23,42,0.03)] flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-section-title text-section-title text-on-surface">
                  سجل الشارات والاعتمادات الرسمية ({coach.badges.length})
                </h2>
                <Link href="/badges" className="text-xs font-bold text-primary hover:underline">
                  معايير التوثيق
                </Link>
              </div>
              {coach.badges.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {coach.badges.map((b) => (
                    <div key={b.code} className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-card-title-sm text-on-surface">{b.titleAr}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                            b.status === "expired"
                              ? "bg-rose-50 text-status-danger"
                              : b.status === "pending"
                                ? "bg-amber-50 text-status-warning"
                                : "bg-lime-tint text-primary"
                          }`}
                        >
                          {b.status === "expired"
                            ? "منتهية"
                            : b.status === "pending"
                              ? "قيد المراجعة"
                              : "نشطة ✓"}
                        </span>
                      </div>
                      <span className="text-xs text-primary font-semibold">{b.authorityAr}</span>
                      <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">{b.descriptionAr}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 text-xs text-on-surface-variant font-semibold">
                  لا توجد شارات توثيق نشطة مسجلة لهذا الحساب حتى الآن.
                </div>
              )}
            </section>

            {coach.affiliations.length > 0 && (
              <section className="bg-surface-card rounded-[24px] p-6 border border-outline-variant shadow-[0_4px_20px_rgba(15,23,42,0.03)] flex flex-col gap-3">
                <h2 className="font-section-title text-section-title text-on-surface">
                  أماكن التدريب المعتمدة للكابتن
                </h2>
                <div className="flex flex-col gap-2.5">
                  {coach.affiliations.map((aff) => (
                    <div
                      key={aff.facilityId}
                      className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-card-title-sm text-on-surface">{aff.facilityNameAr}</div>
                        <div className="text-xs text-on-surface-variant mt-0.5">
                          {aff.city} • {aff.scheduleAr}
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-lime-tint text-primary text-xs font-extrabold shrink-0">
                        ارتباط ساري ✓
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {coachArticles.length > 0 && (
              <section className="bg-surface-card rounded-[24px] p-6 border border-outline-variant shadow-[0_4px_20px_rgba(15,23,42,0.03)] flex flex-col gap-3">
                <h2 className="font-section-title text-section-title text-on-surface flex items-center gap-2">
                  <Icon name="article" className="text-[20px] text-primary" />
                  <span>مقالات ونصائح الكابتن ({coachArticles.length})</span>
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {coachArticles.map((art) => (
                    <ArticleCard key={art.id} article={art} />
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="lg:col-span-4 flex flex-col gap-4">
            <div className="bg-surface-card rounded-[24px] p-6 border border-outline-variant shadow-[0_4px_20px_rgba(15,23,42,0.03)] flex flex-col gap-3">
              <h3 className="font-card-title text-on-surface">باقات وعروض الحصص المعلنة</h3>
              {coach.sessionOffers && coach.sessionOffers.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {coach.sessionOffers.map((offer, idx) => {
                    const active = selectedOfferId ? selectedOfferId === offer.id : idx === 0;
                    return (
                      <button
                        key={offer.id}
                        type="button"
                        onClick={() => {
                          setSelectedOfferId(offer.id);
                          if (offer.sessionsCount === 8 || offer.sessionsCount === 12) {
                            setSelectedSessions(offer.sessionsCount);
                          }
                        }}
                        className={`p-3.5 rounded-2xl border text-right transition-all ${
                          active
                            ? "bg-lime-tint/80 border-primary text-on-surface ring-1 ring-primary/20"
                            : "bg-canvas-alabaster border-outline-variant text-on-surface-variant hover:border-primary/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-on-surface">{offer.titleAr}</span>
                          <span className="text-base font-black text-primary">{offer.priceEgp} ج.م</span>
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5 flex flex-col gap-0.5">
                          <div>
                            {offer.sessionsCount} حصص {offer.durationMinutes ? `• ${offer.durationMinutes} د` : ""}
                            {offer.sessionTimeAr ? ` • ${offer.sessionTimeAr}` : ""}
                          </div>
                          {offer.notesAr && <div>{offer.notesAr}</div>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSessions(8)}
                    className={`p-3 rounded-2xl border text-right transition-all ${
                      selectedSessions === 8
                        ? "bg-lime-tint/80 border-primary text-on-surface"
                        : "bg-canvas-alabaster border-outline-variant text-on-surface-variant"
                    }`}
                  >
                    <div className="text-xs font-bold">8 حصص</div>
                    <div className="text-lg font-black text-primary">
                      {coach.privatePackage8Egp > 0 ? `${coach.privatePackage8Egp} ج.م` : "بالتنسيق"}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSessions(12)}
                    className={`p-3 rounded-2xl border text-right transition-all ${
                      selectedSessions === 12
                        ? "bg-lime-tint/80 border-primary text-on-surface"
                        : "bg-canvas-alabaster border-outline-variant text-on-surface-variant"
                    }`}
                  >
                    <div className="text-xs font-bold">12 حصة</div>
                    <div className="text-lg font-black text-primary">
                      {coach.privatePackage12Egp > 0 ? `${coach.privatePackage12Egp} ج.م` : "بالتنسيق"}
                    </div>
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-canvas-alabaster p-4 text-center flex flex-col items-center gap-2 mt-2 border border-outline-variant">
                <span className="text-xs font-bold text-on-surface">
                  المعرّف الموحد للكابتن للربط مع الأكاديميات
                </span>
                <div className="flex items-center gap-2">
                  <div className="px-4 py-2 rounded-xl bg-surface-card border border-primary/20 font-mono font-black text-base text-primary">
                    {coach.SingleCoachId}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCoachId(coach.SingleCoachId)}
                    className="px-3 py-2 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors cursor-pointer"
                  >
                    {copiedCoachId ? "تم النسخ" : "نسخ الكود"}
                  </button>
                </div>
                <p className="text-[11px] text-on-surface-variant leading-relaxed">
                  التوثيق المهني للكابتن يتم عبر الشارات المعتمدة، بينما كود الاشتراك والـ QR يُصدر للسباح عند تفعيل باقته.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
      <GuestFloatingAuthBar contextLabelAr={`أنشئ حسابك على Captenly لحفظ الكابتن ${coach.fullNameAr} والتواصل المباشر معه`} />
      <JoinRequestModal
        open={joinModalOpen}
        onClose={() => setJoinModalOpen(false)}
        targetType="coach"
        targetId={coach.id}
        targetNameAr={coach.fullNameAr}
        whatsappNumber={coach.whatsappNumber}
        defaultPackageNameAr={`باقة تدريب خاصة (${selectedSessions} حصص)`}
        estimatedTotalEgp={selectedSessions === 8 ? coach.privatePackage8Egp : coach.privatePackage12Egp}
        defaultSpecialtyAr={coach.specialties[0]?.nameAr}
      />
    </div>
  );
}
