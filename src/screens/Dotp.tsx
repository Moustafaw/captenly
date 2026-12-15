"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { CaptenlyImage } from "@/components/CaptenlyImage";

function DotpInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentPersona, hydratePersonaFromRemoteProfile } = useCaptenly();

  const codeParam = searchParams?.get("code") || currentPersona.memberCode || "";
  const roleParam = searchParams?.get("role") || currentPersona.role;
  const flowParam = searchParams?.get("flow") || "register";

  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const handleDigit = (idx: number, val: string) => {
    const d = val.replace(/\D/g, "").slice(-1);
    setDigits((prev) => prev.map((x, i) => (i === idx ? d : x)));
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying) return;
    const otpCode = digits.join("");
    if (otpCode.length < 6) {
      setErrorMsg("يرجى إدخال رمز التحقق المكون من 6 أرقام المرسل إليك، أو الانتقال لتسجيل الدخول بكلمة المرور.");
      return;
    }

    const queryTarget = (searchParams?.get("q") || codeParam || "").trim();
    if (!queryTarget) {
      setErrorMsg("يرجى تحديد البريد الإلكتروني أو رقم الموبايل أو كود العضوية المرتبط بالتحقق.");
      return;
    }

    setVerifying(true);
    setErrorMsg(null);
    try {
      const purpose = flowParam === "register" ? "email_verify" : "login";
      const res = await fetch("/api/auth/member-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_otp",
          query: queryTarget,
          otpCode,
          purpose,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.messageAr || "رمز التحقق غير صحيح أو منتهي الصلاحية.");
        return;
      }

      if (flowParam === "register" || flowParam === "login") {
        if (data.profile) {
          hydratePersonaFromRemoteProfile(data.profile);
        }
        const dest =
          roleParam === "coach"
            ? "/claim?mode=coach"
            : roleParam === "facility_manager"
              ? "/claim"
              : "/dashboard/athlete";
        router.push(dest);
        return;
      }

      router.push(
        `/auth/reset?otp=${encodeURIComponent(otpCode)}&code=${encodeURIComponent(
          data.profile?.memberCode || codeParam
        )}&q=${encodeURIComponent(queryTarget)}`
      );
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم للتحقق من الرمز.");
    } finally {
      setVerifying(false);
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
            <span>العودة للدخول</span>
          </Link>
        </div>

        <div className="bg-surface-card rounded-xl border border-outline-variant p-6 lg:p-8 shadow-sm flex flex-col gap-5 text-center">
          <div className="w-14 h-14 rounded-xl bg-lime-tint text-primary flex items-center justify-center mx-auto">
            <Icon name="verified" className="text-[28px]" />
          </div>

          <div>
            <h1 className="font-hero-headline-mobile lg:font-hero-headline text-on-surface">
              تأكيد رمز التحقق وتفعيل كود العضوية
            </h1>
            <p className="font-body-compact text-on-surface-variant mt-1">
              أدخل رمز التحقق المكون من 6 أرقام المرسل إليك ({currentPersona.phone || "بريدك / هاتفك المسجل"}).
            </p>
          </div>

          {codeParam && (
            <div className="rounded-lg bg-surface-container-low border border-border-hairline p-3 text-xs font-bold text-primary">
              كود عضويتك المخصص: <span className="font-mono text-sm">{codeParam}</span>
            </div>
          )}

          <form onSubmit={handleConfirm} className="flex flex-col gap-5">
            <div className="flex items-center justify-center gap-2" dir="ltr">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  aria-label={`الرقم ${idx + 1} من رمز التحقق`}
                  value={digit}
                  onChange={(e) => handleDigit(idx, e.target.value)}
                  className="w-11 h-14 text-center text-xl font-bold rounded-lg bg-surface-card border border-outline-variant focus:border-primary outline-none text-on-surface font-mono"
                />
              ))}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-error-container border border-error/25 text-on-error-container text-xs font-bold"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="w-full py-3.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title shadow-sm transition-colors disabled:opacity-60"
            >
              {verifying ? "جاري التحقق..." : "تأكيد الرمز والمتابعة"}
            </button>
          </form>

          <Link href="/auth/login" className="text-xs font-bold text-on-surface-variant hover:text-primary">
            العودة لتسجيل الدخول بكلمة المرور
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Dotp() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas-alabaster" />}>
      <DotpInner />
    </Suspense>
  );
}
