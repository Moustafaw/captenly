"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isChromeless } from "./chromeRoutes";
import { useCaptenly } from "@/context/CaptenlyContext";
import { CaptenlyImage } from "@/components/CaptenlyImage";
import { Icon } from "@/components/Icon";

export function SiteFooter() {
  const pathname = usePathname() || "/";
  const { isAuthenticated, currentPersona } = useCaptenly();
  const [openSection, setOpenSection] = useState<"swimming" | "platform" | null>(null);

  if (isChromeless(pathname)) return null;

  const isFacilityManager = isAuthenticated && currentPersona.role === "facility_manager";
  const isCoachRole = isAuthenticated && currentPersona.role === "coach";
  const isAthleteOrParent =
    isAuthenticated &&
    (currentPersona.role === "adult_athlete" || currentPersona.role === "parent");

  const accountHref = isFacilityManager
    ? "/dashboard/facility"
    : isCoachRole
      ? "/dashboard/coach"
      : isAthleteOrParent
        ? "/dashboard/athlete"
        : "/claim";

  const accountLabel = isFacilityManager
    ? "لوحة إدارة منشأتك"
    : isCoachRole
      ? "لوحة الكابتن الخاصة بك"
      : isAthleteOrParent
        ? "حسابي ودفتر الحصص"
        : "طالب بصفحتك ووثقها مجاناً";

  const swimmingLinks = [
    { href: "/pools", label: "مسابح مدفأة وتأسيس الأطفال" },
    { href: "/explore?sport=swimming", label: "أكاديميات ومدارس السباحة التنافسية" },
    { href: "/explore?ladies=1", label: "حصص ومواعيد السيدات المستقلة" },
    { href: "/coaches", label: "الكباتن الموثقون والأندية" },
    { href: "/compare", label: "مقارنة المنشآت والباقات" },
  ];

  const platformLinks = [
    { href: "/about", label: "عن المنصة" },
    { href: "/badges", label: "معايير توثيق الكباتن (6 شارات)" },
    { href: accountHref, label: accountLabel, highlight: true },
    { href: "/magazine", label: "المجلة والتحليلات الرياضية" },
  ];

  const toggleSection = (key: "swimming" | "platform") => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  return (
    <footer className="w-full bg-surface-card text-on-surface border-t border-border-hairline mt-space-xl pb-24 lg:pb-0">
      <div className="max-w-[1280px] mx-auto px-margin lg:px-margin-desktop py-space-lg lg:py-space-xl flex flex-col gap-space-lg">
        {/* Desktop 4-Column Layout */}
        <div className="hidden lg:grid lg:grid-cols-12 gap-space-lg items-start">
          {/* Brand & Trust Signals */}
          <div className="lg:col-span-4 flex flex-col gap-space-sm">
            <div className="flex items-center gap-space-sm">
              <CaptenlyImage
                alt="شعار كابتنلي"
                width={176}
                height={44}
                loading="lazy"
                className="h-11 w-auto object-contain"
                src="/images/logo/captenly-logo-horizontal-dark.png"
              />
            </div>
            <p className="font-card-title-sm text-primary font-bold">
              اختار صح.. وثّق تطورك.. واحفظ حقك
            </p>
            <p className="font-body-compact text-body-compact text-on-surface-variant leading-relaxed">
              المنصة المصرية لإدارة السباحة والأكاديميات، وربط السباحين وأولياء الأمور بالكباتن والمنشآت الموثقة بدفتر حصص QR يعمل أوفلاين عند المسبح دون عمولة وساطة.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lime-tint text-primary font-badge-label text-[11px]">
                <Icon name="verified" className="text-[14px]" />
                <span>معايير التدريب والإنقاذ المائي ✓</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low text-on-surface font-badge-label text-[11px] border border-border-hairline">
                <Icon name="shield" className="text-[14px] text-primary" />
                <span>القانون 151 لسنة 2020 ✓</span>
              </span>
            </div>
          </div>

          {/* Column 1: Swimming & Sectors */}
          <div className="lg:col-span-3 flex flex-col gap-space-sm">
            <h2 className="font-card-title text-card-title text-on-surface">السباحة والمجالات</h2>
            <ul className="flex flex-col gap-2 font-body-compact text-body-compact text-on-surface-variant">
              {swimmingLinks.map((item) => (
                <li key={item.href}>
                  <Link className="hover:text-primary transition-colors" href={item.href}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 2: Platform & Verification */}
          <div className="lg:col-span-3 flex flex-col gap-space-sm">
            <h2 className="font-card-title text-card-title text-on-surface">المنصة والتوثيق</h2>
            <ul className="flex flex-col gap-2 font-body-compact text-body-compact text-on-surface-variant">
              {platformLinks.map((item) => (
                <li key={item.href}>
                  <Link
                    className={
                      item.highlight
                        ? "text-primary font-bold hover:text-tertiary transition-colors"
                        : "hover:text-primary transition-colors"
                    }
                    href={item.href}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link className="hover:text-primary transition-colors" href="/privacy">
                  الخصوصية وحماية القُصّر
                </Link>
                {" • "}
                <Link className="hover:text-primary transition-colors" href="/terms">
                  الشروط والأحكام
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Coverage & Support */}
          <div className="lg:col-span-2 flex flex-col gap-space-sm">
            <h2 className="font-card-title text-card-title text-on-surface">نطاق التغطية</h2>
            <p className="font-body-compact text-body-compact text-on-surface-variant">
              جميع محافظات مصر: القاهرة، الجيزة، الإسكندرية، الغربية، الدقهلية، القناة، والبحر الأحمر.
            </p>
            <Link
              href="/support"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-full bg-lime-tint text-primary hover:bg-primary hover:text-on-primary font-badge-label transition-colors border border-primary/15"
            >
              <Icon name="help" className="text-[16px]" />
              <span>مركز الدعم والوثائق</span>
            </Link>
          </div>
        </div>

        {/* Mobile Collapsible Accordion Footer */}
        <div className="lg:hidden flex flex-col gap-space-md">
          <div className="flex flex-col gap-2">
            <CaptenlyImage
              alt="شعار كابتنلي"
              width={148}
              height={36}
              loading="lazy"
              className="h-9 w-auto object-contain self-start"
              src="/images/logo/captenly-logo-horizontal-dark.png"
            />
            <p className="font-card-title-sm text-primary font-bold">
              اختار صح.. وثّق تطورك.. واحفظ حقك
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="px-2.5 py-1 rounded-full bg-lime-tint text-primary font-badge-label text-[11px]">
                معايير الإنقاذ المائي ✓
              </span>
              <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-badge-label text-[11px] border border-border-hairline">
                قانون 151/2020 ✓
              </span>
            </div>
          </div>

          <div className="border-t border-border-hairline pt-2">
            <button
              type="button"
              onClick={() => toggleSection("swimming")}
              aria-expanded={openSection === "swimming"}
              className="w-full min-h-[44px] flex items-center justify-between py-2 text-right font-card-title-sm text-on-surface"
            >
              <span>السباحة والمجالات</span>
              <Icon
                name={openSection === "swimming" ? "expand_less" : "expand_more"}
                className="text-[20px] text-on-surface-variant"
              />
            </button>
            {openSection === "swimming" && (
              <ul className="flex flex-col gap-2.5 pt-1 pb-3 font-body-compact text-on-surface-variant">
                {swimmingLinks.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="block py-1 hover:text-primary">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-border-hairline pt-2">
            <button
              type="button"
              onClick={() => toggleSection("platform")}
              aria-expanded={openSection === "platform"}
              className="w-full min-h-[44px] flex items-center justify-between py-2 text-right font-card-title-sm text-on-surface"
            >
              <span>المنصة والتوثيق</span>
              <Icon
                name={openSection === "platform" ? "expand_less" : "expand_more"}
                className="text-[20px] text-on-surface-variant"
              />
            </button>
            {openSection === "platform" && (
              <ul className="flex flex-col gap-2.5 pt-1 pb-3 font-body-compact text-on-surface-variant">
                {platformLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`block py-1 ${item.highlight ? "text-primary font-bold" : "hover:text-primary"}`}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li className="flex items-center gap-2 py-1">
                  <Link href="/privacy" className="hover:text-primary">
                    الخصوصية
                  </Link>
                  <span>•</span>
                  <Link href="/terms" className="hover:text-primary">
                    الشروط والأحكام
                  </Link>
                </li>
              </ul>
            )}
          </div>

          <div className="border-t border-border-hairline pt-3 flex flex-col gap-3">
            <Link
              href="/support"
              className="inline-flex items-center justify-center gap-2 w-full min-h-[44px] py-2.5 rounded-full bg-lime-tint text-primary font-badge-label text-[13px] border border-primary/15"
            >
              <Icon name="help" className="text-[17px]" />
              <span>مركز الدعم والوثائق</span>
            </Link>
          </div>
        </div>

        {/* Bottom Guarantees Bar */}
        <div className="pt-space-md border-t border-border-hairline flex flex-col lg:flex-row items-center justify-between gap-space-sm text-on-surface-variant">
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-container-low text-on-surface font-badge-label text-[11px]">
              0% عمولة
            </span>
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-container-low text-on-surface font-badge-label text-[11px]">
              دفتر QR مدمج
            </span>
            <span className="font-body-compact text-center lg:text-right">
              تصفح واستعلم مجاناً دون تسجيل مسبق — ادفع للمكان مباشرة.
            </span>
          </div>
          <p className="font-micro-caption text-on-surface-variant text-center">
            © 2026 كابتنلي (Captenly) — جميع الحقوق محفوظة لخدمة الرياضة والسباحة في مصر.
          </p>
        </div>
      </div>
    </footer>
  );
}
