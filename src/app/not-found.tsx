import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = {
  title: "الصفحة غير موجودة (404)",
  description: "الصفحة المطلوبة غير متوفرة في منصة كابتنلي. تصفح المسابح والأكاديميات الموثقة في مصر.",
  robots: { index: false, follow: true },
};

export default function CaptenlyNotFoundPage() {
  return (
    <div
      className="min-h-[75vh] bg-canvas-alabaster flex items-center justify-center px-4 py-12"
      dir="rtl"
    >
      <div className="max-w-lg w-full bg-surface-card rounded-2xl border border-border-hairline shadow-floating p-7 sm:p-10 text-center flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-lime-tint text-primary flex items-center justify-center border border-primary/15">
          <Icon name="pool" className="text-[32px]" />
        </div>

        <span className="px-3 py-1 rounded-full bg-lime-tint text-primary text-xs font-extrabold tracking-wide">
          خطأ 404 — الصفحة غير موجودة
        </span>

        <h1 className="font-hero-headline text-2xl sm:text-3xl text-dark-slate leading-snug">
          عذراً، المسار المطلوب غير متوفر على كابتنلي
        </h1>

        <p className="text-xs sm:text-sm text-text-muted leading-relaxed max-w-md">
          قد يكون الرابط قديماً أو تغيّر موقعه. يمكنك العودة للرئيسية أو استكشاف أقرب المسابح وأكاديميات السباحة والكباتن الموثقين الآن.
        </p>

        <div className="flex flex-col sm:flex-row gap-2.5 w-full pt-2">
          <Link
            href="/"
            className="flex-1 py-3 px-5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs sm:text-sm font-bold text-center inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm"
          >
            <Icon name="home" className="text-[17px]" />
            <span>العودة إلى الرئيسية</span>
          </Link>
          <Link
            href="/explore"
            className="flex-1 py-3 px-5 rounded-full bg-lime-tint hover:bg-primary-fixed text-primary border border-primary/20 text-xs sm:text-sm font-bold text-center inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Icon name="explore" className="text-[17px]" />
            <span>استكشف المسابح</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-2 text-xs font-bold text-text-muted">
          <Link href="/pools" className="hover:text-primary underline">
            المسابح المدفأة
          </Link>
          <Link href="/coaches" className="hover:text-primary underline">
            دليل الكباتن الموثقين
          </Link>
          <Link href="/magazine" className="hover:text-primary underline">
            مجلة كابتنلي
          </Link>
          <Link href="/support" className="hover:text-primary underline">
            مركز الدعم والمساعدة
          </Link>
        </div>
      </div>
    </div>
  );
}
