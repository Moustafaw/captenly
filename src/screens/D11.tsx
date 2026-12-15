"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { CaptenlyImage } from "@/components/CaptenlyImage";

export default function Desktop11() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    ok: boolean;
    text: string;
    hasGoogle?: boolean;
    unavailable?: boolean;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) {
      setStatusMsg({
        ok: false,
        text: "الحقل ده مطلوب: أدخل البريد الإلكتروني أو رقم الموبايل المسجل.",
      });
      return;
    }
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/auth/member-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request_otp", query: clean, purpose: "password_reset" }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setStatusMsg({ ok: true, text: data.messageAr || "تم إرسال رمز الاستعادة بنجاح." });
        setTimeout(() => router.push(`/auth/reset?q=${encodeURIComponent(clean)}`), 900);
      } else {
        const isUnavailable = res.status === 503 || Boolean(data?.deliveryUnavailable);
        setStatusMsg({
          ok: false,
          unavailable: isUnavailable,
          hasGoogle: Boolean(data?.hasGoogleOption),
          text:
            data?.messageAr ||
            (isUnavailable
              ? "خدمة إرسال رمز التحقق (OTP) غير متوفرة حالياً لعدم تفعيل مزود البريد أو الرسائل على الخادم."
              : "تعذر إرسال رمز الاستعادة. تأكد من صحة البريد الإلكتروني أو رقم الهاتف المسجل."),
        });
      }
    } catch {
      setStatusMsg({
        ok: false,
        unavailable: true,
        text: "تعذر الاتصال بالخادم حالياً لإرسال رمز التحقق.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="screen-root min-h-screen bg-canvas-alabaster flex flex-col justify-center p-4 lg:p-6" dir="rtl">
      <div className="max-w-[520px] w-full mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <CaptenlyImage
              src="/images/logo/captenly-logo-horizontal-dark.png"
              alt="كابتنلي"
              width={148}
              height={36}
              className="h-9 w-auto object-contain"
            />
          </Link>
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-card border border-outline-variant text-xs font-bold text-on-surface-variant hover:text-primary"
          >
            <Icon name="arrow_forward" className="text-[14px]" />
            <span>العودة لتسجيل الدخول</span>
          </Link>
        </div>

        <div className="bg-surface-card rounded-xl border border-outline-variant p-6 lg:p-8 shadow-sm flex flex-col gap-5">
          <div className="w-12 h-12 rounded-xl bg-lime-tint text-primary flex items-center justify-center">
            <Icon name="lock_reset" className="text-[24px]" />
          </div>
          <div>
            <h1 className="font-hero-headline-mobile lg:font-hero-headline text-on-surface">
              استعادة كلمة المرور
            </h1>
            <p className="font-body-compact text-on-surface-variant mt-1">
              أدخل البريد الإلكتروني أو رقم الموبايل المسجل لإرسال رمز التحقق وتعيين كلمة مرور جديدة.
            </p>
          </div>

          {statusMsg && (
            <div
              role="alert"
              className={`p-4 rounded-lg text-xs sm:text-sm font-bold leading-relaxed flex flex-col gap-2 border ${
                statusMsg.ok
                  ? "bg-lime-tint border-primary/20 text-primary"
                  : "bg-error-container/60 border-error/25 text-on-error-container"
              }`}
            >
              <div>{statusMsg.text}</div>
              {!statusMsg.ok && (statusMsg.unavailable || statusMsg.hasGoogle) && (
                <div className="flex flex-wrap gap-3 pt-1 text-xs">
                  <Link href="/auth/reset" className="text-primary underline">
                    تعيين كلمة المرور عبر Google
                  </Link>
                  <Link href="/auth/login" className="text-on-surface underline">
                    العودة لتسجيل الدخول
                  </Link>
                </div>
              )}
            </div>
          )}

          {!statusMsg?.ok && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="forgot-query" className="text-xs font-bold text-on-surface">
                  رقم الموبايل أو البريد الإلكتروني المسجل
                </label>
                <input
                  id="forgot-query"
                  required
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="010xxxxxxxx أو name@email.com"
                  className="rounded-lg bg-surface-card px-3.5 py-2.5 text-sm outline-none border border-outline-variant focus:border-primary"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title-sm disabled:opacity-60 transition-colors"
              >
                {loading ? "جاري التحقق والإرسال..." : "إرسال رمز التحقق"}
              </button>
            </form>
          )}

          <div className="flex items-center justify-between text-xs font-bold pt-2 border-t border-border-hairline">
            <Link href="/auth/login" className="text-primary hover:underline">
              العودة لتسجيل الدخول
            </Link>
            <Link href="/auth/reset" className="text-on-surface-variant hover:text-primary">
              لديّ رمز تحقق / تسجيل عبر Google ↗
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
