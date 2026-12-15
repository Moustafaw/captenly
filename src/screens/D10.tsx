"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import type { AccountIntent } from "@/types/captenly";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { EGYPT_CITY_PRESETS } from "@/lib/maps";
import { resolveGovernorateFromCity } from "@/lib/facilityPricing";
import { CaptenlyImage } from "@/components/CaptenlyImage";

function Desktop10Inner() {
  const pathname = usePathname() || "/auth/login";
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    registerMemberWithCredentials,
    restoreProfileByLogin,
    addMinorAthlete,
  } = useCaptenly();

  const initialTab =
    pathname.includes("/register") || searchParams?.get("mode") === "register"
      ? "register"
      : "login";

  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const rawRoleParam = searchParams?.get("role");
  const normalizedInitialRole: "adult_athlete" | "coach" | "facility_manager" =
    rawRoleParam === "coach" || rawRoleParam === "facility_manager"
      ? rawRoleParam
      : "adult_athlete";
  const [role, setRole] = useState<"adult_athlete" | "coach" | "facility_manager">(
    normalizedInitialRole
  );
  const [accountIntent, setAccountIntent] = useState<AccountIntent>("self_athlete");
  const [addFirstChild, setAddFirstChild] = useState(false);
  const [firstChildName, setFirstChildName] = useState("");
  const [firstChildAge, setFirstChildAge] = useState("8");
  const [firstChildGender, setFirstChildGender] = useState<"male" | "female">("male");

  // Register fields
  const [fullNameAr, setFullNameAr] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("كل مصر");
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [registerFeedback, setRegisterFeedback] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);

  // Login fields
  const [loginPhone, setLoginPhone] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginFeedback, setLoginFeedback] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  useEffect(() => {
    setTab(pathname.includes("/register") ? "register" : "login");
  }, [pathname]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterFeedback(null);

    if (!fullNameAr.trim()) {
      setRegisterFeedback("الحقل ده مطلوب: يرجى كتابة الاسم بالكامل.");
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@%]+@[^\s@%]+\.[^\s@%]+$/.test(cleanEmail)) {
      setRegisterFeedback("البريد الإلكتروني مطلوب بصيغة صحيحة لتأكيد وتفعيل الحساب.");
      return;
    }

    const digitsOnly = phone.replace(/\D/g, "");
    const normalizedPhone =
      digitsOnly.startsWith("20") && digitsOnly.length === 12
        ? `0${digitsOnly.slice(2)}`
        : digitsOnly;
    if (normalizedPhone && !/^01[0125]\d{8}$/.test(normalizedPhone)) {
      setRegisterFeedback(
        "اكتب رقم موبايل مصري صحيح (11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015) أو اتركه فارغاً."
      );
      return;
    }

    if (password.length < 8) {
      setRegisterFeedback("كلمة المرور يجب أن لا تقل عن 8 أحرف.");
      return;
    }

    if (!acceptedTerms) {
      setRegisterFeedback("يرجى الموافقة على الشروط والأحكام وسياسة الخصوصية للمتابعة.");
      return;
    }

    setRegistering(true);
    try {
      const governorate =
        city === "كل مصر" ? "مصر" : resolveGovernorateFromCity(city, "مصر");
      const effectiveParent =
        role === "adult_athlete" &&
        (accountIntent === "parent_only" || accountIntent === "both_self_and_parent");
      const res = await registerMemberWithCredentials({
        fullNameAr: fullNameAr.trim(),
        phone: normalizedPhone,
        email: cleanEmail,
        password,
        city,
        governorate,
        sportPreference: "swimming",
        hasParentSupervision: effectiveParent,
        role,
        accountIntent: role === "adult_athlete" ? accountIntent : "self_athlete",
      });
      if (!res.ok) {
        setRegisterFeedback(res.messageAr || "تعذّر إنشاء الحساب. تأكد من البيانات.");
        return;
      }
      if (!res.verificationRequired && effectiveParent && addFirstChild && firstChildName.trim()) {
        await new Promise<void>((resolve) => setTimeout(resolve, 60));
        const clampedAge = Math.min(17, Math.max(3, Number(firstChildAge) || 8));
        addMinorAthlete({
          fullNameAr: firstChildName.trim(),
          age: clampedAge,
          gender: firstChildGender,
          primarySport: "swimming",
        });
      }
      if (res.nextPath) {
        router.push(res.nextPath);
      } else if (role === "coach") {
        router.push("/claim?mode=coach");
      } else if (role === "facility_manager") {
        router.push("/claim");
      } else {
        router.push("/dashboard/athlete");
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = loginPhone.trim();
    if (!clean || !loginPassword) {
      setLoginFeedback("الحقل ده مطلوب: أدخل رقم الموبايل أو كود العضوية وكلمة المرور.");
      return;
    }
    setLoggingIn(true);
    setLoginFeedback(null);
    try {
      const res = await restoreProfileByLogin(clean, loginPassword);
      if (res.ok && res.persona) {
        const targetRole = res.persona.role;
        if (targetRole === "facility_manager") {
          router.push("/dashboard/facility");
        } else if (targetRole === "coach") {
          router.push("/dashboard/coach");
        } else {
          router.push("/dashboard/athlete");
        }
        return;
      }
      setLoginFeedback(
        res.messageAr ||
          "بيانات الدخول غير صحيحة أو الحساب غير مسجّل. يمكنك إنشاء حساب جديد أو استخدام Google."
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const roleCards: Array<{
    key: "adult_athlete" | "coach" | "facility_manager";
    title: string;
    subtitle: string;
    mobileLabel: string;
  }> = [
    {
      key: "adult_athlete",
      title: "سباح / ولي أمر",
      subtitle: "حساب موحد",
      mobileLabel: "سباح/ولي أمر",
    },
    {
      key: "coach",
      title: "كابتن سباحة",
      subtitle: "نشر فوري · غير موثق",
      mobileLabel: "كابتن",
    },
    {
      key: "facility_manager",
      title: "إدارة أكاديمية أو مسبح",
      subtitle: "نشر فوري · غير موثق",
      mobileLabel: "منشأة",
    },
  ];

  return (
    <div
      className="screen-root min-h-screen bg-dark-slate lg:bg-canvas-alabaster relative overflow-x-hidden flex flex-col justify-between lg:justify-center pt-4 pb-8 px-3 sm:p-6 lg:p-8"
      dir="rtl"
    >
      {/* Mobile Full-Bleed Sunlit Olympic Pool Backdrop */}
      <div className="lg:hidden fixed inset-0 z-0 pointer-events-none">
        <CaptenlyImage
          src="/images/auth/olympic-pool-hero.jpg"
          alt="حوض سباحة أولمبي"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-dark-slate/65 via-dark-slate/70 to-dark-slate/95" />
      </div>

      <div className="relative z-10 max-w-[1140px] w-full mx-auto flex flex-col justify-between lg:justify-center min-h-[calc(100vh-2rem)] lg:min-h-0 gap-5">
        {/* Minimal Auth Top Bar */}
        <div className="flex items-center justify-between gap-3 px-1">
          <Link href="/" className="flex items-center gap-2.5">
            <CaptenlyImage
              src="/images/logo/captenly-logo-horizontal-light.png"
              alt="كابتنلي | Captenly"
              width={160}
              height={40}
              priority
              className="lg:hidden h-10 w-auto object-contain"
            />
            <CaptenlyImage
              src="/images/logo/captenly-logo-horizontal-dark.png"
              alt="كابتنلي | Captenly"
              width={176}
              height={44}
              priority
              className="hidden lg:block h-11 w-auto object-contain"
            />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-card/15 lg:bg-surface-card backdrop-blur-md border border-on-primary/25 lg:border-outline-variant text-xs font-bold text-on-primary lg:text-on-surface-variant hover:border-primary hover:text-primary transition-colors"
          >
            <Icon name="arrow_forward" className="text-[15px]" />
            <span>العودة للتصفح المجاني</span>
          </Link>
        </div>

        {/* Main Split Auth Card */}
        <div className="w-full rounded-xl lg:rounded-[24px] border border-on-primary/15 lg:border-outline-variant bg-dark-slate/75 backdrop-blur-xl lg:bg-surface-card lg:backdrop-blur-none shadow-[0_20px_60px_rgba(15,23,42,0.12)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Desktop Visual & Value Panel */}
          <div className="hidden lg:flex lg:col-span-5 lg:order-2 relative overflow-hidden min-h-full flex-col justify-between p-7 text-on-primary">
            <CaptenlyImage
              src="/images/auth/olympic-pool-hero.jpg"
              alt="حوض سباحة أولمبي بمياه وحارات سباق"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 440px"
              className="object-cover object-center"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-dark-slate via-dark-slate/80 to-dark-slate/35 pointer-events-none"
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-dark-slate/60 backdrop-blur-sm border border-on-primary/20 font-badge-label text-[11px] text-on-primary">
                دفتر الحصص QR · 0% عمولة
              </span>
              <span className="px-3 py-1 rounded-full bg-primary/90 font-badge-label text-[11px] text-on-primary">
                مصر
              </span>
            </div>

            <div className="relative z-10 flex flex-col gap-4 mt-auto pt-8">
              <div className="flex flex-col gap-2">
                <h2 className="font-hero-headline text-[28px] leading-snug text-on-primary">
                  {tab === "register"
                    ? "أنشئ حسابك على منصة كابتنلي"
                    : "مرحباً بعودتك إلى كابتنلي"}
                </h2>
                <p className="font-body-compact text-on-primary/90 leading-relaxed">
                  {tab === "register"
                    ? "نقطة دخول واحدة للسباحين، أولياء الأمور، الكباتن، وإدارات الأكاديميات والمسابح في مصر مع توليد فوري لكود العضوية."
                    : "سجّل الدخول برقم الموبايل أو البريد أو كود العضوية CAP-M للوصول مباشرة إلى دفتر الحصص أو لوحتك."}
                </p>
              </div>

              <ul className="flex flex-col gap-3 pt-3 border-t border-on-primary/20">
                <li className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-full bg-on-primary/15 flex items-center justify-center shrink-0">
                    <Icon name="check_circle" className="text-[16px] text-on-primary" />
                  </span>
                  <div>
                    <p className="font-card-title-sm text-on-primary">حساب رياضي مستقل متاح للجميع</p>
                    <p className="font-micro-caption text-on-primary/80">
                      تتبع حصصك وأرقامك القياسية (PB) بنفسك في أي وقت.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-8 h-8 rounded-full bg-on-primary/15 flex items-center justify-center shrink-0">
                    <Icon name="family_restroom" className="text-[16px] text-on-primary" />
                  </span>
                  <div>
                    <p className="font-card-title-sm text-on-primary">ربط ولي الأمر اختياري تماماً</p>
                    <p className="font-micro-caption text-on-primary/80">
                      يمكنك إدارة ملفك المستقل أو إضافة أبنائك وفق قانون 151 لسنة 2020.
                    </p>
                  </div>
                </li>
              </ul>

              <div className="p-3.5 rounded-lg bg-dark-slate/60 backdrop-blur-sm border border-on-primary/20 flex items-center gap-3">
                <Icon name="qr_code_2" className="text-[22px] text-on-primary shrink-0" />
                <p className="font-micro-caption text-on-primary/90 leading-relaxed">
                  {tab === "register"
                    ? "كود عضويتك CAP-M-XXXX يتولد فورياً بعد التسجيل، وحسابات الكباتن والمنشآت تبدأ بحالة غير موثق حتى مراجعة المستندات."
                    : "يتم توجيهك تلقائياً حسب نوع حسابك (سباح، ولي أمر، كابتن، منشأة، أو إدارة)."}
                </p>
              </div>
            </div>
          </div>

          {/* Form Panel */}
          <div className="lg:col-span-7 lg:order-1 p-5 sm:p-8 lg:p-9 flex flex-col gap-5 text-on-primary lg:text-on-surface lg:bg-surface-card">
            <div className="flex flex-col gap-1">
              <h1 className="font-hero-headline-mobile lg:font-hero-headline text-2xl sm:text-[26px] text-on-primary lg:text-on-surface">
                {tab === "register" ? "إنشاء حساب جديد" : "تسجيل الدخول لحسابك"}
              </h1>
              <p className="text-xs sm:text-sm text-on-primary/80 lg:text-on-surface-variant">
                {tab === "register"
                  ? "حساب رياضي مستقل متاح للجميع · ربط ولي الأمر اختياري تماماً"
                  : "أدخل بياناتك للمتابعة إلى دفتر الحصص أو لوحة الكابتن والمنشأة."}
              </p>
            </div>

            {/* Segmented Tab Switcher */}
            <div className="grid grid-cols-2 bg-on-primary/10 lg:bg-surface-container-low p-1 rounded-full border border-on-primary/15 lg:border-outline-variant w-full sm:max-w-sm">
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  router.replace("/auth/register");
                }}
                className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                  tab === "register"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-primary/80 hover:text-on-primary lg:text-on-surface-variant lg:hover:text-on-surface"
                }`}
              >
                <Icon name="person_add" className="text-[15px]" />
                <span>إنشاء حساب جديد</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  router.replace("/auth/login");
                }}
                className={`px-4 py-2.5 rounded-full text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                  tab === "login"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-primary/80 hover:text-on-primary lg:text-on-surface-variant lg:hover:text-on-surface"
                }`}
              >
                <Icon name="login" className="text-[15px]" />
                <span>تسجيل الدخول</span>
              </button>
            </div>

            {searchParams?.get("google") === "setup_required" && (
              <div className="rounded-lg bg-surface-container-low border border-status-warning/30 p-3 text-xs text-status-warning font-bold">
                مفاتيح Google OAuth غير مضافة بعد في البيئة المحلية — اضغط على زر Google بالأسفل لتجربة وضع المعاينة الذكي أو رؤية خطوات الإعداد.
              </div>
            )}

            <div className="flex flex-col gap-3">
              <GoogleSignInButton
                labelAr={
                  tab === "register"
                    ? "إنشاء حساب سريع عبر Google"
                    : "الدخول السريع عبر Google"
                }
              />
              <div className="flex items-center gap-3 text-[11px] font-bold text-on-primary/75 lg:text-on-surface-variant">
                <span className="h-px flex-1 bg-on-primary/20 lg:bg-outline-variant" />
                <span className="whitespace-nowrap">أو عبر رقم الموبايل / كود العضوية</span>
                <span className="h-px flex-1 bg-on-primary/20 lg:bg-outline-variant" />
              </div>
            </div>

            {tab === "register" ? (
              <form onSubmit={handleRegister} className="flex flex-col gap-4" noValidate>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="reg-fullname"
                      className="text-xs font-bold text-on-primary lg:text-on-surface"
                    >
                      الاسم بالكامل *
                    </label>
                    <input
                      id="reg-fullname"
                      required
                      value={fullNameAr}
                      onChange={(e) => setFullNameAr(e.target.value)}
                      placeholder="الاسم الثلاثي بالكامل"
                      className="rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3.5 py-2.5 text-sm outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary transition-colors"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="reg-phone"
                      className="text-xs font-bold text-on-primary lg:text-on-surface"
                    >
                      رقم الموبايل (اختياري للتواصل 🇪🇬 +20)
                    </label>
                    <div
                      className="flex items-center rounded-lg bg-on-primary/15 lg:bg-surface-card border border-on-primary/25 lg:border-outline-variant focus-within:border-primary transition-colors overflow-hidden"
                      dir="ltr"
                    >
                      <span className="px-3 py-2.5 text-xs font-mono font-bold text-on-primary lg:text-primary bg-on-primary/10 lg:bg-lime-tint border-r border-on-primary/15 lg:border-outline-variant shrink-0">
                        +20
                      </span>
                      <input
                        id="reg-phone"
                        type="tel"
                        dir="ltr"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="010xxxxxxxx (اختياري)"
                        className="w-full bg-transparent text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3 py-2.5 text-sm text-left font-mono tabular-nums outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="reg-city"
                      className="text-xs font-bold text-on-primary lg:text-on-surface"
                    >
                      المدينة (تتزامن مع موقعك)
                    </label>
                    <select
                      id="reg-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="rounded-lg bg-dark-slate/90 lg:bg-surface-card text-on-primary lg:text-on-surface px-3.5 py-2.5 text-sm outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary transition-colors"
                    >
                      <option value="كل مصر">كل مصر (بدون تحديد مدينة)</option>
                      {EGYPT_CITY_PRESETS.map((c) => (
                        <option key={c.city} value={c.city}>
                          {c.city} ({c.governorate})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="reg-email"
                      className="text-xs font-bold text-on-primary lg:text-on-surface"
                    >
                      البريد الإلكتروني * (مطلوب للتفعيل)
                    </label>
                    <input
                      id="reg-email"
                      required
                      type="email"
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@email.com"
                      className="rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3.5 py-2.5 text-sm text-left placeholder:text-right outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary transition-colors"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="reg-password"
                    className="text-xs font-bold text-on-primary lg:text-on-surface"
                  >
                    كلمة المرور * (8 أحرف فأكثر)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="reg-password"
                      required
                      minLength={8}
                      maxLength={128}
                      type={showRegisterPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3.5 pl-10 py-2.5 text-sm outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegisterPassword((v) => !v)}
                      aria-label={showRegisterPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                      className="absolute left-3 text-on-primary/80 hover:text-on-primary lg:text-on-surface-variant lg:hover:text-primary flex items-center justify-center"
                    >
                      <Icon
                        name={showRegisterPassword ? "visibility_off" : "visibility"}
                        className="text-[18px]"
                      />
                    </button>
                  </div>
                </div>

                {/* Role Cards (A01 Design) */}
                <div className="flex flex-col gap-2 pt-1">
                  <span className="text-xs font-bold text-on-primary lg:text-on-surface">
                    نوع الحساب *
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {roleCards.map((card) => {
                      const active = role === card.key;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          onClick={() => setRole(card.key)}
                          className={`p-2.5 lg:p-3 rounded-lg text-right flex flex-col gap-0.5 transition-all border ${
                            active
                              ? "border-2 border-primary bg-primary lg:bg-lime-tint text-on-primary lg:text-primary shadow-xs"
                              : "border-on-primary/25 bg-dark-slate/45 text-on-primary lg:border-outline-variant lg:bg-surface-card lg:text-on-surface hover:border-primary/60"
                          }`}
                        >
                          <span className="lg:hidden font-badge-label text-[11px] font-bold">
                            {card.mobileLabel}
                          </span>
                          <span className="hidden lg:block font-badge-label text-[12px] font-bold">
                            {card.title}
                          </span>
                          <span
                            className={`hidden lg:block font-micro-caption ${
                              active ? "text-primary/90" : "text-on-surface-variant"
                            }`}
                          >
                            {card.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {role === "adult_athlete" ? (
                  <div className="rounded-xl bg-on-primary/10 lg:bg-surface-container-low p-3.5 border border-on-primary/20 lg:border-outline-variant flex flex-col gap-3">
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-bold text-on-primary lg:text-on-surface">
                        كيف تخطط لاستخدام الحساب الموحد؟
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            { id: "self_athlete", label: "سبّاح مستقل" },
                            { id: "parent_only", label: "ولي أمر لأبنائي" },
                            { id: "both_self_and_parent", label: "كلاهما معاً" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setAccountIntent(opt.id);
                              if (opt.id === "self_athlete") setAddFirstChild(false);
                            }}
                            className={`py-2 px-3 rounded-full text-xs font-bold border transition-all inline-flex items-center justify-center gap-1.5 ${
                              accountIntent === opt.id
                                ? "bg-primary text-on-primary border-primary shadow-xs"
                                : "bg-on-primary/10 text-on-primary border-on-primary/20 lg:bg-surface-card lg:text-on-surface lg:border-outline-variant lg:hover:border-primary"
                            }`}
                          >
                            {accountIntent === opt.id && (
                              <Icon name="check_circle" className="text-[14px]" />
                            )}
                            <span>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {(accountIntent === "parent_only" || accountIntent === "both_self_and_parent") && (
                      <div className="pt-2.5 border-t border-on-primary/20 lg:border-outline-variant flex flex-col gap-2.5">
                        <label className="flex items-center gap-2 text-xs font-bold text-lime-tint lg:text-primary cursor-pointer">
                          <input
                            type="checkbox"
                            checked={addFirstChild}
                            onChange={(e) => setAddFirstChild(e.target.checked)}
                            className="w-4 h-4 accent-primary rounded"
                          />
                          <span>إضافة ملف ابني الأول الآن لتوليد كود CAP-JR خاص به</span>
                        </label>

                        {addFirstChild && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              value={firstChildName}
                              onChange={(e) => setFirstChildName(e.target.value)}
                              placeholder="اسم الابن"
                              className="rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3 py-2 text-xs outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary"
                            />
                            <input
                              type="number"
                              min={3}
                              max={17}
                              value={firstChildAge}
                              onChange={(e) => setFirstChildAge(e.target.value)}
                              placeholder="العمر"
                              className="rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3 py-2 text-xs outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary"
                            />
                            <select
                              value={firstChildGender}
                              onChange={(e) =>
                                setFirstChildGender(e.target.value as "male" | "female")
                              }
                              className="rounded-lg bg-dark-slate/90 lg:bg-surface-card text-on-primary lg:text-on-surface px-3 py-2 text-xs outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary"
                            >
                              <option value="male">ذكر (سباح)</option>
                              <option value="female">أنثى (سباحة)</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : role === "coach" ? (
                  <div className="rounded-xl bg-primary/25 lg:bg-lime-tint border border-on-primary/20 lg:border-primary/20 p-3.5 text-[11px] font-bold text-on-primary lg:text-primary leading-relaxed">
                    يُفعَّل حساب الكابتن وينشر ملفك تلقائياً بحالة غير موثق حتى مراجعة المستندات. التوثيق بالشارات الرسمية عبر (/claim?mode=coach) يمنحك شارة الاعتماد الرسمية.
                  </div>
                ) : (
                  <div className="rounded-xl bg-primary/25 lg:bg-lime-tint border border-on-primary/20 lg:border-primary/20 p-3.5 text-[11px] font-bold text-on-primary lg:text-primary leading-relaxed">
                    يُنشأ حساب الإدارة أولاً بحالة غير موثق ثم تنتقل مباشرة لإضافة منشأتك أو أكاديميتك وتحديد موقعها على الخريطة التفاعلية.
                  </div>
                )}

                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-1 w-4 h-4 rounded border-outline accent-primary"
                  />
                  <span className="text-xs text-on-primary/90 lg:text-on-surface-variant leading-relaxed">
                    أوافق على{" "}
                    <Link href="/terms" className="text-lime-tint lg:text-primary underline font-bold">
                      الشروط والأحكام
                    </Link>{" "}
                    و
                    <Link href="/privacy" className="text-lime-tint lg:text-primary underline font-bold">
                      سياسة الخصوصية وحماية القُصّر
                    </Link>{" "}
                    (قانون 151 لسنة 2020).
                  </span>
                </label>

                {registerFeedback && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-error-container border border-error/30 text-on-error-container text-xs font-bold"
                  >
                    {registerFeedback}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={registering}
                  className="w-full py-3.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title shadow-md transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {registering ? "جاري تأمين الحساب..." : "إنشاء الحساب وتوليد كود العضوية الآن"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="flex flex-col gap-4" noValidate>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="text-xs font-bold text-on-primary lg:text-on-surface"
                  >
                    رقم الموبايل أو البريد الإلكتروني أو كود العضوية CAP-M
                  </label>
                  <input
                    id="login-identifier"
                    required
                    dir="ltr"
                    value={loginPhone}
                    onChange={(e) => setLoginPhone(e.target.value)}
                    placeholder="010xxxxxxxx أو البريد أو CAP-M-XXXX"
                    className="rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3.5 py-2.5 text-sm text-left placeholder:text-right font-mono outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary transition-colors"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-bold text-on-primary lg:text-on-surface"
                    >
                      كلمة المرور *
                    </label>
                    <Link
                      href="/auth/forgot"
                      className="text-xs text-lime-tint lg:text-primary font-bold hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </Link>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="login-password"
                      required
                      type={showLoginPassword ? "text" : "password"}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg bg-on-primary/15 lg:bg-surface-card text-on-primary lg:text-on-surface placeholder:text-on-primary/60 lg:placeholder:text-outline px-3.5 pl-10 py-2.5 text-sm outline-none border border-on-primary/25 lg:border-outline-variant focus:border-primary transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label={showLoginPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                      className="absolute left-3 text-on-primary/80 hover:text-on-primary lg:text-on-surface-variant lg:hover:text-primary flex items-center justify-center"
                    >
                      <Icon
                        name={showLoginPassword ? "visibility_off" : "visibility"}
                        className="text-[18px]"
                      />
                    </button>
                  </div>
                </div>

                {loginFeedback && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-error-container border border-error/30 text-on-error-container text-xs font-bold"
                  >
                    {loginFeedback}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loggingIn}
                  className="w-full py-3.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-card-title shadow-md transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loggingIn ? "جاري التحقق والدخول..." : "دخول"}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Desktop10() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-dark-slate lg:bg-canvas-alabaster" />}>
      <Desktop10Inner />
    </Suspense>
  );
}
