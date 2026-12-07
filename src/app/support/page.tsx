import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "مركز الدعم والمساعدة",
  description:
    "إرشادات استخدام منصة كابتنلي، توثيق الأكاديميات والمدربين، دفتر الحصص الـ QR أوفلاين، وإدارة الخصوصية والأمان.",
  path: "/support",
});

const SUPPORT_CARDS = [
  {
    icon: "verified",
    titleAr: "توثيق منشأة أو كابتن",
    descAr: "طالب بصفحة ناديك أو أنشئ ملفك المهني كمدرب وقدّم مستندات الشارات الخمس (01–05) مجاناً.",
    href: "/claim",
    ctaAr: "الانتقال لصفحة التوثيق",
  },
  {
    icon: "qr_code_2",
    titleAr: "دفتر الحصص الـ QR والعمل أوفلاين",
    descAr: "اعرض كود عضويتك ورمز QR الثابت للحضور، وتابع الحصص المسجلة دون أوراق.",
    href: "/dashboard/ledger",
    ctaAr: "فتح دفتر الحصص",
  },
  {
    icon: "workspace_premium",
    titleAr: "معايير شارات التوثيق الخمس",
    descAr: "تعرف على آلية مراجعة الهوية والمؤهلات والقيد النقابي وشهادات الإنقاذ المائي.",
    href: "/badges",
    ctaAr: "استعراض شارات التوثيق",
  },
  {
    icon: "lock",
    titleAr: "الخصوصية والأمان وحذف الحساب",
    descAr: "تحكم في كلمة المرور السريعة، تنزيل أرشيف بياناتك، أو إدارة الموافقة الأسرية للقُصّر.",
    href: "/dashboard/athlete/settings/security",
    ctaAr: "إعدادات الأمان والخصوصية",
  },
];

const FAQ_ITEMS = [
  {
    q: "هل تتقاضى كابتنلي أي عمولة على اشتراكات الأكاديميات أو المدربين؟",
    a: "لا، تتبع كابتنلي نموذج 0% عمولة على الاشتراكات المباشرة بين المتدرب والمنشأة أو الكابتن.",
  },
  {
    q: "ماذا يعني أن صفحة منشأة لم تُفعّل حسابها المباشر بعد؟",
    a: "يعني أن الصفحة مدرجة بالبيانات الجغرافية العامة فقط دون تفعيل مباشر من إدارتها، ويمكن لمالك أو مدير المنشأة توثيق الصفحة مجاناً عبر صفحة التوثيق.",
  },
  {
    q: "كيف أستعيد الوصول إلى حسابي إذا نسيت كلمة المرور؟",
    a: "يمكنك استخدام تسجيل الدخول السريع عبر Google من صفحة تسجيل الدخول أو إعادة تعيين كلمة المرور عبر البريد الإلكتروني أو رمز التحقق.",
  },
  {
    q: "كيف يعمل حضور الحصص عند انقطاع الإنترنت على حافة المسبح؟",
    a: "يدعم مكتب المسبح حفظ عمليات مسح الـ QR أو الـ PIN محلياً داخل المتصفح ومزامنتها مع الخادم فور عودة الاتصال دون فقدان الحصص.",
  },
];

export default function SupportPage() {
  return (
    <div className="screen-root min-h-screen bg-canvas-alabaster pt-6 pb-20 lg:pb-16">
      <div className="max-w-[1120px] mx-auto px-margin lg:px-margin-desktop flex flex-col gap-space-lg">
        {/* Hero */}
        <section className="rounded-2xl bg-dark-slate text-surface-card p-7 md:p-10 shadow-card border border-deep-carbon flex flex-col gap-3">
          <span className="px-3 py-1 rounded-full bg-deep-carbon text-electric-volt font-badge-label text-xs w-fit">
            مركز الدعم والمساعدة • كابتنلي
          </span>
          <h1 className="font-hero-headline text-[26px] md:text-[34px] text-surface-card leading-tight">
            كيف نساعدك في استخدام منصة كابتنلي بأمان ووضوح؟
          </h1>
          <p className="font-body-default text-surface-container-high max-w-2xl leading-relaxed">
            دليل إرشادي سريع للسباحين وأولياء الأمور والكباتن وإدارات المنشآت حول التوثيق، إدارة العضويات، دفاتر الحصص، وحماية البيانات.
          </p>
        </section>

        {/* Quick Links Grid */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SUPPORT_CARDS.map((card) => (
            <div
              key={card.href}
              className="rounded-2xl bg-surface-card border border-border-hairline p-6 shadow-card flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-2">
                <div className="w-11 h-11 rounded-xl bg-lime-tint text-primary flex items-center justify-center">
                  <Icon name={card.icon} className="text-[22px]" />
                </div>
                <h2 className="font-card-title text-dark-slate">{card.titleAr}</h2>
                <p className="font-body-compact text-text-muted leading-relaxed">{card.descAr}</p>
              </div>
              <div>
                <Link
                  href={card.href}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-lime-tint hover:bg-primary-fixed text-primary text-xs font-bold transition-colors"
                >
                  <span>{card.ctaAr}</span>
                  <Icon name="arrow_back" className="text-[15px]" />
                </Link>
              </div>
            </div>
          ))}
        </section>

        {/* FAQ */}
        <section className="rounded-2xl bg-surface-card border border-border-hairline p-6 md:p-8 shadow-card flex flex-col gap-4">
          <h2 className="font-section-title text-dark-slate">الأسئلة الشائعة</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FAQ_ITEMS.map((item) => (
              <div
                key={item.q}
                className="rounded-xl bg-surface-snow border border-border-hairline p-4 flex flex-col gap-1.5"
              >
                <h3 className="font-card-title-sm text-dark-slate">{item.q}</h3>
                <p className="text-xs text-text-muted leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Policies & Navigation */}
        <section className="rounded-2xl bg-surface-card border border-border-hairline p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-card-title text-dark-slate">الوثائق القانونية والسياسات المعتمدة</h2>
            <p className="text-xs text-text-muted">
              راجع سياسة الخصوصية وحماية القُصّر (قانون 151 لسنة 2020) وميثاق التوثيق الرياضي.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href="/privacy"
              className="px-4 py-2 rounded-full bg-surface-snow border border-border-hairline text-dark-slate text-xs font-bold hover:bg-lime-tint transition-colors"
            >
              سياسة الخصوصية
            </Link>
            <Link
              href="/terms"
              className="px-4 py-2 rounded-full bg-surface-snow border border-border-hairline text-dark-slate text-xs font-bold hover:bg-lime-tint transition-colors"
            >
              شروط الاستخدام
            </Link>
            <Link
              href="/auth/login"
              className="px-4 py-2 rounded-full bg-dark-slate text-electric-volt text-xs font-bold hover:bg-deep-carbon transition-colors"
            >
              تسجيل الدخول
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
