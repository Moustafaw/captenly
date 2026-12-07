"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { CaptenlyImage } from "@/components/CaptenlyImage";

function Desktop2Inner() {
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams?.get("q") || searchParams?.get("code") || "");
  const [otpCode, setOtpCode] = useState(searchParams?.get("otp") || "");
  const [pass1, setPass1] = useState("");
  const [pass2, setPass2] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (pass1.length < 6) {
      setFeedback("كلمة المرور يجب أن لا تقل عن 6 أحرف.");
      return;
    }
    if (pass1 !== pass2) {
      setFeedback("كلمتا المرور غير متطابقتين.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/member-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_password",
          query: query.trim() || undefined,
          otpCode: otpCode.trim() || undefined,
          newPassword: pass1,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setDone(true);
      } else {
        setFeedback(
          data?.messageAr ||
            "تعذر التحقق من رمز الاستعادة. تأكد من إدخال رمز التحقق الصحيح أو سجّل دخولك عبر Google أولاً."
        );
      }
    } catch {
      setFeedback("تعذر الاتصال بالخادم حالياً.");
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
            <Icon name="lock" className="text-[22px]" />
          </div>
          <div>
            <h1 className="font-hero-headline-mobile lg:font-hero-headline text-on-surface">
              تعيين كلمة مرور جديدة
            </h1>
            <p className="font-body-compact text-on-surface-variant mt-1 leading-relaxed">
              أدخل رمز التحقق المرسل إليك، أو إن كنت مسجلاً عبر Google فسيتم التحديث مباشرة باسم جلستك الموثقة.
            </p>
          </div>

          {done ? (
            <div className="flex flex-col gap-4">
              <div className="p-4 rounded-lg bg-lime-tint border border-primary/20 text-primary text-sm font-bold">
                ✓ تم تشفير وحفظ كلمة المرور الجديدة بنجاح في قاعدة البيانات!
              </div>
              <Link
                href="/auth/login"
                className="w-full py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title-sm text-center transition-colors"
              >
                العودة لتسجيل الدخول
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="البريد الإلكتروني أو الهاتف أو كود العضوية (إن وُجد OTP)"
                className="rounded-lg bg-surface-card px-3.5 py-2.5 text-sm outline-none border border-outline-variant focus:border-primary"
              />
              <input
                dir="ltr"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="رمز التحقق OTP (اتركه فارغاً عند التحقق بـ Google)"
                className="rounded-lg bg-surface-card px-3.5 py-2.5 text-sm outline-none border border-outline-variant text-left placeholder:text-right focus:border-primary font-mono"
              />
              <div className="relative flex items-center">
                <input
                  required
                  minLength={6}
                  type={showPass ? "text" : "password"}
                  value={pass1}
                  onChange={(e) => setPass1(e.target.value)}
                  placeholder="كلمة المرور الجديدة (6 أحرف على الأقل)"
                  className="w-full rounded-lg bg-surface-card px-3.5 pl-10 py-2.5 text-sm outline-none border border-outline-variant focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  className="absolute left-3 text-on-surface-variant hover:text-primary"
                >
                  <Icon name={showPass ? "visibility_off" : "visibility"} className="text-[18px]" />
                </button>
              </div>
              <input
                required
                minLength={6}
                type={showPass ? "text" : "password"}
                value={pass2}
                onChange={(e) => setPass2(e.target.value)}
                placeholder="تأكيد كلمة المرور الجديدة"
                className="rounded-lg bg-surface-card px-3.5 py-2.5 text-sm outline-none border border-outline-variant focus:border-primary"
              />
              {feedback && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-error-container border border-error/25 text-on-error-container text-xs font-bold"
                >
                  {feedback}
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title-sm mt-1 disabled:opacity-60 transition-colors"
              >
                {loading ? "جاري الحفظ..." : "حفظ كلمة المرور وتفعيل الدخول"}
              </button>

              <div className="pt-3 border-t border-border-hairline">
                <GoogleSignInButton labelAr="أو تحقق سريعاً عبر Google ثم عيّن كلمتك" />
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Desktop2() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas-alabaster" />}>
      <Desktop2Inner />
    </Suspense>
  );
}
