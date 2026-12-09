"use client";

import React from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { useCaptenly } from "@/context/CaptenlyContext";
import { CaptenlyImage } from "@/components/CaptenlyImage";

export default function Desktop14() {
  const { isAuthenticated } = useCaptenly();

  const roles = [
    {
      key: "adult_athlete",
      title: "سبّاح / متدرب وولي أمر",
      badge: "حساب موحد",
      desc: "احصل على كود عضوية فريد (CAP-M)، تابع جدول حصصك وأرقامك القياسية (PB)، مع إمكانية إضافة ومتابعة أبنائك اختيارياً.",
      href: "/auth/register?role=adult_athlete",
      icon: "pool",
    },
    {
      key: "coach",
      title: "كابتن سباحة",
      badge: "نشر فوري · غير موثق",
      desc: "أنشئ حسابك أولاً ليظهر ملفك مباشرة، ثم وثّق شهاداتك لاحقاً لإصدار الشارات الرسمية.",
      href: isAuthenticated ? "/claim?mode=coach" : "/auth/register?role=coach",
      icon: "workspace_premium",
    },
    {
      key: "facility_manager",
      title: "إدارة أكاديمية أو مسبح",
      badge: "نشر فوري · غير موثق",
      desc: "أنشئ حساب الإدارة أولاً ثم طالب بصفحة منشأتك مجاناً وانشر الباقات بـ 0% عمولة.",
      href: isAuthenticated ? "/claim" : "/auth/register?role=facility_manager",
      icon: "stadium",
    },
  ];

  return (
    <div className="screen-root min-h-screen bg-canvas-alabaster flex flex-col justify-center py-10 px-4 lg:px-6" dir="rtl">
      <div className="max-w-[1040px] w-full mx-auto flex flex-col gap-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <Link href="/" className="flex items-center gap-3">
            <CaptenlyImage
              alt="كابتنلي"
              width={160}
              height={40}
              className="h-10 w-auto object-contain"
              src="/images/logo/captenly-logo-horizontal-dark.png"
            />
            <span className="font-card-title text-on-surface">بوابة الحسابات</span>
          </Link>
          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-card border border-outline-variant text-on-surface-variant hover:text-primary font-badge-label transition-colors"
          >
            <Icon name="arrow_forward" className="text-[15px]" />
            <span>العودة للتصفح المجاني</span>
          </Link>
        </div>

        <div className="rounded-xl lg:rounded-2xl bg-surface-card text-on-surface border border-outline-variant p-6 md:p-8 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex flex-col gap-2">
            <span className="self-start px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 font-badge-label text-[11px]">
              دفتر الحصص QR · 0% عمولة
            </span>
            <h1 className="font-hero-headline-mobile lg:font-hero-headline text-on-surface">
              اختر نوع حسابك للبدء أو توليد كود عضويتك
            </h1>
            <p className="font-body-compact text-on-surface-variant max-w-xl">
              سجّل بضغطة واحدة عبر Google أو اختر نوع الحساب المناسب لك؛ يحصل كل متدرب على كود عضوية فريد (CAP-M-XXXX) لتفعيل الـ QR مع أي كابتن أو أكاديمية.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 shrink-0">
            <GoogleSignInButton
              labelAr="المتابعة عبر حساب Google"
              variant="light"
              className="sm:min-w-[235px]"
            />
            <Link
              href="/auth/login"
              className="px-6 py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title-sm text-center transition-colors"
            >
              لدي حساب بالفعل — دخول
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {roles.map((r) => (
            <Link
              key={r.key}
              href={r.href}
              className="bg-surface-card rounded-xl p-5 shadow-sm border border-border-hairline hover:border-primary transition-all flex flex-col justify-between gap-4 group"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-lime-tint text-primary flex items-center justify-center shrink-0">
                  <Icon name={r.icon} className="text-[22px]" />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="font-card-title text-on-surface group-hover:text-primary transition-colors">
                    {r.title}
                  </h2>
                  <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant font-micro-caption font-bold">
                    {r.badge}
                  </span>
                </div>
              </div>
              <p className="font-body-compact text-on-surface-variant leading-relaxed">{r.desc}</p>
              <span className="inline-flex items-center gap-1 font-badge-label text-primary">
                <span>متابعة التسجيل</span>
                <Icon name="arrow_back" className="text-[14px]" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
