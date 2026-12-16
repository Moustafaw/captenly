"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EGYPT_CITY_PRESETS } from "@/lib/maps";
import {
  ShieldCheck,
  Award,
  PlusCircle,
  BarChart3,
  FlaskConical,
  AlertTriangle,
  WifiOff,
  Clock,
  FileWarning,
  Users,
  Search,
  Building2,
  Receipt,
} from "lucide-react";
import { useCaptenly } from "@/context/CaptenlyContext";
import {
  ScreenEmptyState,
  ScreenErrorBanner,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";
import type { Coach, Facility, FacilityPlanRequest } from "@/types/captenly";

type AdminTabId =
  | "simulation_lab"
  | "directory"
  | "role_claims"
  | "badges_queue"
  | "concierge_seed"
  | "manual_receipts"
  | "abuse_reports"
  | "gates_kpis";

export default function FounderAdminPage() {
  const {
    facilities,
    coaches,
    sessionLedgers,
    verifiedLeads,
    seedNewFacilityConcierge,
    reviewEntityBadge,
    checkInSession,
    validateAndSaveCoachBio,
    switchPersona,
    allPersonas,
    roleClaims,
    refreshRoleClaims,
    reviewRoleClaim,
  } = useCaptenly();

  const [activeAdminTab, setActiveAdminTab] = useState<AdminTabId>("simulation_lab");
  const [dirCategory, setDirCategory] = useState<"all" | "facilities" | "coaches" | "users">("all");
  const [dirSearchQuery, setDirSearchQuery] = useState("");
  const [facilityOverrides, setFacilityOverrides] = useState<Record<string, Facility>>({});
  const [coachOverrides, setCoachOverrides] = useState<Record<string, Coach>>({});
  const [editingFacility, setEditingFacility] = useState<Facility | null>(null);
  const [editingCoach, setEditingCoach] = useState<Coach | null>(null);
  const [dirActionBusyId, setDirActionBusyId] = useState<string | null>(null);
  const [dirFeedback, setDirFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [claimFilter, setClaimFilter] = useState<
    "all" | "pending_review" | "approved" | "rejected"
  >("pending_review");
  const [reviewNotesById, setReviewNotesById] = useState<Record<string, string>>({});
  const [claimBusyId, setClaimBusyId] = useState<string | null>(null);
  const [claimActionFeedback, setClaimActionFeedback] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);

  // 12-Step Concierge Pre-Builder State
  const [seedName, setSeedName] = useState("");
  const [seedCity, setSeedCity] = useState("");
  const [adminStatus, setAdminStatus] = useState<{
    loading: boolean;
    configured: boolean;
    authorized: boolean;
    reason?: string;
  }>({ loading: true, configured: false, authorized: false });
  const [adminKeyInput, setAdminKeyInput] = useState("");
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminAuthBusy, setAdminAuthBusy] = useState(false);

  const [demandRadarRows, setDemandRadarRows] = useState<
    Array<{
      id: string;
      fullNameAr: string;
      phone: string;
      city: string;
      governorate: string;
      targetSport: string;
      targetFacilityId: string | null;
      targetFacilityNameAr: string | null;
      createdAt: string | null;
    }>
  >([]);
  const [demandRadarLoading, setDemandRadarLoading] = useState(false);
  const [demandRadarError, setDemandRadarError] = useState<string | null>(null);

  // ADM4: Manual Plan Upgrade Receipts Queue
  const [planRequestsRows, setPlanRequestsRows] = useState<FacilityPlanRequest[]>([]);
  const [planRequestsLoading, setPlanRequestsLoading] = useState(false);
  const [planRequestsError, setPlanRequestsError] = useState<string | null>(null);
  const [planDecisionNoteById, setPlanDecisionNoteById] = useState<Record<string, string>>({});
  const [planBusyId, setPlanBusyId] = useState<string | null>(null);
  const [planFeedback, setPlanFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // ADM5: Abuse & Safety Reports
  const [abuseReportsRows, setAbuseReportsRows] = useState<
    Array<{
      id: string;
      reporterMemberCode: string | null;
      targetEntityType: string;
      targetEntityId: string;
      reasonAr: string;
      status: string;
      slaDueAt: string | null;
      createdAt: string | null;
      resolvedAt: string | null;
    }>
  >([]);
  const [abuseReportsLoading, setAbuseReportsLoading] = useState(false);
  const [abuseReportsError, setAbuseReportsError] = useState<string | null>(null);
  const [abuseBusyId, setAbuseBusyId] = useState<string | null>(null);
  const [abuseFeedback, setAbuseFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadPlanRequests = async () => {
    setPlanRequestsLoading(true);
    setPlanRequestsError(null);
    try {
      const res = await fetch("/api/supabase/plan-requests", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: FacilityPlanRequest[];
      } | null;
      if (!res.ok || !data?.ok || !Array.isArray(data.items)) {
        setPlanRequestsError("تعذر تحميل طابور إيصالات ترقية المنشآت حالياً.");
        return;
      }
      setPlanRequestsRows(data.items);
    } catch {
      setPlanRequestsError("تعذر الاتصال بالخادم لجلب طلبات ترقية المنشآت.");
    } finally {
      setPlanRequestsLoading(false);
    }
  };

  const loadAbuseReports = async () => {
    setAbuseReportsLoading(true);
    setAbuseReportsError(null);
    try {
      const res = await fetch("/api/supabase/abuse-reports", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: typeof abuseReportsRows;
      } | null;
      if (!res.ok || !data?.ok || !Array.isArray(data.items)) {
        setAbuseReportsError("تعذر تحميل سجل بلاغات الأمان والشكاوى حالياً.");
        return;
      }
      setAbuseReportsRows(data.items);
    } catch {
      setAbuseReportsError("تعذر الاتصال بالخادم لجلب بلاغات الأمان.");
    } finally {
      setAbuseReportsLoading(false);
    }
  };

  const loadDemandRadar = async () => {
    setDemandRadarLoading(true);
    setDemandRadarError(null);
    try {
      const res = await fetch("/api/supabase/demand-radar", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: typeof demandRadarRows;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !Array.isArray(data.items)) {
        setDemandRadarError(
          res.status === 401 || res.status === 403
            ? "صلاحية الإدارة مطلوبة لعرض طلبات رادار الطلب."
            : "تعذر تحميل بيانات رادار الطلب حالياً."
        );
        return;
      }
      setDemandRadarRows(data.items);
    } catch {
      setDemandRadarError("تعذر الاتصال بالخادم لجلب طلبات رادار الطلب.");
    } finally {
      setDemandRadarLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/auth/admin-verify", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { configured?: boolean; authorized?: boolean; reason?: string }) => {
        if (!active) return;
        const authOk = Boolean(data.authorized);
        setAdminStatus({
          loading: false,
          configured: Boolean(data.configured),
          authorized: authOk,
          reason: data.reason,
        });
        if (authOk) {
          refreshRoleClaims(true).catch(() => undefined);
          loadDemandRadar().catch(() => undefined);
          loadPlanRequests().catch(() => undefined);
          loadAbuseReports().catch(() => undefined);
        }
      })
      .catch(() => {
        if (!active) return;
        setAdminStatus({ loading: false, configured: false, authorized: false });
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAdminKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminKeyInput.trim()) return;
    setAdminAuthBusy(true);
    setAdminAuthError(null);
    try {
      const res = await fetch("/api/auth/admin-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: adminKeyInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        authorized?: boolean;
        messageAr?: string;
      };
      if (!res.ok || !data.authorized) {
        setAdminAuthError(data.messageAr || "تعذر التحقق من صلاحية الإدارة.");
        return;
      }
      setAdminStatus({
        loading: false,
        configured: Boolean(data.configured),
        authorized: true,
      });
      setAdminKeyInput("");
      await refreshRoleClaims(true).catch(() => undefined);
      await loadDemandRadar().catch(() => undefined);
      await loadPlanRequests().catch(() => undefined);
      await loadAbuseReports().catch(() => undefined);
    } catch {
      setAdminAuthError("تعذر الاتصال بخادم التحقق من صلاحية الإدارة.");
    } finally {
      setAdminAuthBusy(false);
    }
  };
  const [seedDistrict, setSeedDistrict] = useState("");
  const [seedSport, setSeedSport] = useState<"swimming" | "fitness" | "both">(
    "swimming"
  );
  const [seedPrice, setSeedPrice] = useState<number>(700);
  const [seedWhatsapp, setSeedWhatsapp] = useState("");
  const [seedHeated, setSeedHeated] = useState(true);
  const [seedLadies, setSeedLadies] = useState(true);
  const [seededSuccessSlug, setSeededSuccessSlug] = useState("");

  // Simulation Lab Feedback
  const [simResultText, setSimResultText] = useState("");

  // Live Badge Queue derived from coaches & facilities documents pending review or expired
  const badgeQueueItems = useMemo(() => {
    const coachRows = coaches.flatMap((c) =>
      (c.badges || [])
        .filter((b) => b.status === "pending" || b.status === "expiring_soon" || b.status === "expired")
        .map((b) => ({
          id: `coach::${c.id}::${b.code}`,
          kind: "coach" as const,
          entityId: c.id,
          badgeCode: b.code,
          coachName: `${c.fullNameAr} (${c.SingleCoachId || c.id})`,
          badgeTitle: b.titleAr,
          submittedAgo: b.verifiedDate || "بانتظار مراجعة الإدارة",
          docRef: b.documentRef || "وثيقة مرفوعة عبر المنصة",
          status: b.status === "expired" ? ("suspended" as const) : ("pending" as const),
        }))
    );

    const facilityRows = facilities.flatMap((f) =>
      (f.badges || [])
        .filter((b) => b.status === "pending" || b.status === "expiring_soon" || b.status === "expired")
        .map((b) => ({
          id: `facility::${f.id}::${b.code}`,
          kind: "facility" as const,
          entityId: f.id,
          badgeCode: b.code,
          coachName: `${f.nameAr} (${f.city})`,
          badgeTitle: b.titleAr,
          submittedAgo: b.verifiedDate || "بانتظار مراجعة الإدارة",
          docRef: b.documentRef || "سجل / مستند المنشأة",
          status: b.status === "expired" ? ("suspended" as const) : ("pending" as const),
        }))
    );

    return [...coachRows, ...facilityRows];
  }, [coaches, facilities]);

  const handleCreateConciergeSeed = (e: React.FormEvent) => {
    e.preventDefault();
    const created = seedNewFacilityConcierge({
      nameAr: seedName,
      city: seedCity,
      district: seedDistrict,
      sportSector: seedSport,
      baseMonthlyPrice: seedPrice,
      whatsappNumber: seedWhatsapp,
      isHeatedWinter: seedHeated,
      hasLadiesSlots: seedLadies,
    });
    setSeededSuccessSlug(created.slug);
  };

  const handleApproveBadgeReq = (item: (typeof badgeQueueItems)[number]) => {
    reviewEntityBadge(item.kind, item.entityId, item.badgeCode, "active");
    setSimResultText(`✓ تم اعتماد «${item.badgeTitle}» لـ ${item.coachName} ومزامنتها.`);
  };

  const persistAdminFacilityUpdate = async (
    nextFacility: Facility,
    successMsg: string
  ): Promise<boolean> => {
    setDirActionBusyId(nextFacility.id);
    setDirFeedback(null);
    try {
      const res = await fetch("/api/supabase/public-supply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facility: nextFacility }),
      });
      const data = (await res.json().catch(() => null)) as {
        persisted?: boolean;
        messageAr?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.persisted) {
        setDirFeedback({
          ok: false,
          msg: data?.messageAr || "تعذر حفظ تعديل المنشأة على الخادم.",
        });
        return false;
      }
      setFacilityOverrides((prev) => ({ ...prev, [nextFacility.id]: nextFacility }));
      setDirFeedback({ ok: true, msg: successMsg });
      return true;
    } catch {
      setDirFeedback({ ok: false, msg: "تعذر الاتصال بالخادم لحفظ التعديل." });
      return false;
    } finally {
      setDirActionBusyId(null);
    }
  };

  const persistAdminCoachUpdate = async (
    nextCoach: Coach,
    successMsg: string
  ): Promise<boolean> => {
    setDirActionBusyId(nextCoach.id);
    setDirFeedback(null);
    try {
      const res = await fetch("/api/supabase/public-supply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coach: nextCoach }),
      });
      const data = (await res.json().catch(() => null)) as {
        persisted?: boolean;
        messageAr?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.persisted) {
        setDirFeedback({
          ok: false,
          msg: data?.messageAr || "تعذر حفظ تعديل بيانات الكابتن على الخادم.",
        });
        return false;
      }
      setCoachOverrides((prev) => ({ ...prev, [nextCoach.id]: nextCoach }));
      setDirFeedback({ ok: true, msg: successMsg });
      return true;
    } catch {
      setDirFeedback({ ok: false, msg: "تعذر الاتصال بالخادم لحفظ التعديل." });
      return false;
    } finally {
      setDirActionBusyId(null);
    }
  };

  const directoryMatches = useMemo(() => {
    const q = dirSearchQuery.trim().toLowerCase();
    const effectiveFacilities = facilities.map((f) => facilityOverrides[f.id] || f);
    const effectiveCoaches = coaches.map((c) => coachOverrides[c.id] || c);
    const matchedFacilities = effectiveFacilities.filter((f) =>
      !q
        ? true
        : `${f.nameAr} ${f.city} ${f.district || ""} ${f.slug}`.toLowerCase().includes(q)
    );
    const matchedCoaches = effectiveCoaches.filter((c) =>
      !q
        ? true
        : `${c.fullNameAr} ${c.city} ${c.SingleCoachId || ""} ${c.slug}`.toLowerCase().includes(q)
    );
    const matchedUsers = allPersonas.filter((p) =>
      !q
        ? true
        : `${p.fullNameAr} ${p.memberCode || ""} ${p.city} ${p.role}`.toLowerCase().includes(q)
    );
    return { matchedFacilities, matchedCoaches, matchedUsers };
  }, [dirSearchQuery, facilities, coaches, facilityOverrides, coachOverrides, allPersonas]);

  if (adminStatus.loading) {
    return (
      <div className="min-h-screen bg-canvas-alabaster pt-8 pb-20 px-4" dir="rtl">
        <div className="max-w-4xl mx-auto">
          <ScreenLoadingSkeleton cards={3} label="جاري التحقق من صلاحيات لوحة الإدارة..." />
        </div>
      </div>
    );
  }

  if (!adminStatus.authorized) {
    return (
      <div className="min-h-screen bg-canvas-alabaster py-14 px-4" dir="rtl">
        <div className="max-w-lg mx-auto rounded-[24px] bg-surface-card border border-outline-variant p-7 sm:p-8 shadow-sm space-y-5">
          <div className="space-y-1.5 text-center">
            <span className="inline-block px-3 py-1 rounded-full bg-lime-tint text-primary border border-primary/20 text-xs font-extrabold">
              منطقة الإدارة المحمية
            </span>
            <h1 className="font-cairo font-extrabold text-xl sm:text-2xl text-on-surface">
              لوحة تحكم المؤسس وإدارة كابتنلي
            </h1>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              تتطلب هذه الصفحة تحققاً صريحاً عبر حساب بريد معتمد في <code>CAPTENLY_ADMIN_EMAILS</code> أو مفتاح الإدارة <code>CAPTENLY_ADMIN_KEY</code>.
            </p>
          </div>

          {!adminStatus.configured ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-status-warning font-semibold leading-relaxed">
              لم يتم إعداد متغير البيئة <code>CAPTENLY_ADMIN_KEY</code> أو <code>CAPTENLY_ADMIN_EMAILS</code> على الخادم بعد. أضف أحدهما في إعدادات الاستضافة/<code>.env.local</code> لتفعيل الدخول الآمن.
            </div>
          ) : (
            <form onSubmit={handleAdminKeySubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface mb-1.5">
                  مفتاح الإدارة السري (CAPTENLY_ADMIN_KEY)
                </label>
                <input
                  type="password"
                  required
                  value={adminKeyInput}
                  onChange={(e) => setAdminKeyInput(e.target.value)}
                  placeholder="أدخل مفتاح الإدارة..."
                  className="w-full rounded-xl bg-canvas-alabaster border border-outline-variant px-4 py-3 text-sm outline-none focus:border-primary"
                />
              </div>

              {adminAuthError && (
                <div className="rounded-xl bg-error-container border border-error/25 px-3.5 py-2.5 text-xs font-bold text-on-error-container">
                  {adminAuthError}
                </div>
              )}

              <button
                type="submit"
                disabled={adminAuthBusy}
                className="w-full py-3 rounded-full bg-primary hover:bg-tertiary text-on-primary font-bold text-xs sm:text-sm disabled:opacity-60 transition-colors cursor-pointer"
              >
                {adminAuthBusy ? "جاري التحقق..." : "دخول لوحة الإدارة ✓"}
              </button>
            </form>
          )}

          <div className="text-center pt-2">
            <Link href="/" className="text-xs font-bold text-primary hover:underline">
              ← العودة إلى الصفحة الرئيسية
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const pendingClaimsCount = roleClaims.filter((c) => c.status === "pending_review").length;
  const pendingPlanCount = planRequestsRows.filter((r) => r.status === "pending_review").length;
  const openAbuseCount = abuseReportsRows.filter(
    (r) => r.status === "open" || r.status === "investigating"
  ).length;
  const adminNavItems: Array<{
    id: AdminTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "simulation_lab",
      label: "معمل المحاكاة واختبار العمليات",
      icon: FlaskConical,
    },
    {
      id: "role_claims",
      label: `طلبات اعتماد الأدوار${pendingClaimsCount > 0 ? ` (${pendingClaimsCount})` : ""}`,
      icon: Users,
    },
    {
      id: "badges_queue",
      label: `طابور فحص الشارات (${badgeQueueItems.length})`,
      icon: Award,
    },
    {
      id: "manual_receipts",
      label: `إيصالات وترقيات المنشآت${pendingPlanCount > 0 ? ` (${pendingPlanCount})` : ""}`,
      icon: Receipt,
    },
    {
      id: "abuse_reports",
      label: `بلاغات الأمان والشكاوى${openAbuseCount > 0 ? ` (${openAbuseCount})` : ""}`,
      icon: AlertTriangle,
    },
    {
      id: "directory",
      label: "دليل المنشآت والكباتن والمستخدمين",
      icon: Building2,
    },
    {
      id: "concierge_seed",
      label: "أداة البذر الميداني السريع",
      icon: PlusCircle,
    },
    {
      id: "gates_kpis",
      label: "مؤشرات التشغيل ورادار الطلب",
      icon: BarChart3,
    },
  ];

  return (
    <div className="min-h-screen bg-canvas-alabaster py-6 pb-20" dir="rtl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Top Founder Admin Header (ADM1 Light Surface) */}
        <header className="bg-surface-card text-on-surface rounded-2xl p-5 sm:p-6 border border-outline-variant shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <span className="inline-block bg-lime-tint text-primary border border-primary/20 text-xs font-black px-3 py-1 rounded-full">
                لوحة تحكم الإدارة والرقابة — CAPTENLY
              </span>
              <h1 className="text-xl sm:text-2xl font-black pt-0.5 text-on-surface">
                مركز قيادة المنصة وإدارة التوثيق
              </h1>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-2xl leading-relaxed">
                مراجعة طلبات اعتماد المنشآت والكباتن، فحص مستندات الشارات، متابعة رادار الطلب الميداني، واختبار سيناريوهات التشغيل.
              </p>
            </div>

            <div className="bg-canvas-alabaster border border-outline-variant px-4 py-3 rounded-2xl text-xs space-y-1">
              <div className="text-primary font-black">الأرصدة الفعلية بالمنصة:</div>
              <div className="font-cairo tabular-nums font-extrabold text-on-surface">
                {facilities.length} منشآت | {coaches.length} كباتن | {sessionLedgers.length} دفاتر
              </div>
            </div>
          </div>

          {/* Mobile Tab Strip (< 1024px) */}
          <div className="flex lg:hidden flex-wrap gap-2 pt-3 border-t border-outline-variant">
            {adminNavItems.map((tab) => {
              const IconComp = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveAdminTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    activeAdminTab === tab.id
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-canvas-alabaster text-on-surface-variant border border-outline-variant hover:text-primary hover:bg-lime-tint"
                  }`}
                >
                  <IconComp className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* Desktop Sidebar + Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className="hidden lg:flex lg:col-span-3 flex-col gap-2 bg-surface-card p-3 rounded-3xl border border-outline-variant shadow-sm sticky top-20">
            <div className="px-3 py-2 text-[11px] font-black text-on-surface-variant">
              أقسام لوحة الإدارة
            </div>
            {adminNavItems.map((tab) => {
              const IconComp = tab.icon;
              const active = activeAdminTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveAdminTab(tab.id)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-3 rounded-2xl text-xs font-black text-right transition-all cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-on-surface-variant hover:text-primary hover:bg-lime-tint"
                  }`}
                >
                  <IconComp className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </aside>

          <div className="lg:col-span-9 space-y-6 min-w-0">
            {/* TAB 1: INTERACTIVE WORKFLOW SIMULATION LAB */}
            {activeAdminTab === "simulation_lab" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-4">
                <h2 className="text-xl font-black text-on-surface flex items-center gap-2">
                  <FlaskConical className="w-6 h-6 text-primary" />
                  <span>
                    معمل المحاكاة التفاعلي: اختبر أهم 4 سيناريوهات في المنصة بضغطة زر
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-on-surface-variant">
                  مخصص لاختبار العمليات المشتركة بين (ولي الأمر + الكابتن + المنشأة) ومعاينة النتيجة مباشرة:
                </p>

                {simResultText && (
                  <div className="bg-lime-tint text-on-surface p-4 rounded-2xl text-xs sm:text-sm font-bold border border-primary/30 shadow-sm">
                    ⚡ نتيجة المحاكاة اللحظية: {simResultText}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                  {/* Scenario 1: Offline Poolside PIN Check-in */}
                  <div className="bg-canvas-alabaster border border-outline-variant rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black bg-lime-tint text-primary border border-primary/20 px-2.5 py-1 rounded-lg">
                        سيناريو 1 • حضور أوفلاين (PWA)
                      </span>
                      <WifiOff className="w-5 h-5 text-primary" />
                    </div>
                    <h3 className="font-black text-base text-on-surface">
                      اختبار ختم الحصة في طابور المزامنة
                    </h3>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      يجرب خصم حصة في أول دفتر نشط متاح بالبيانات الفعلية عبر طابور الحفظ المحلي وإطلاق تنبيهات التجديد.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const targetLedger = sessionLedgers[0];
                        if (!targetLedger) {
                          setSimResultText(
                            "لا توجد دفاتر حصص نشطة حالياً للمحاكاة — أنشئ دفتراً من لوحة المنشأة أو الكابتن أولاً."
                          );
                          return;
                        }
                        const res = checkInSession(
                          targetLedger.id,
                          targetLedger.pinCode,
                          "offline_sync",
                          "تسجيل حصة في طابور المزامنة التلقائي"
                        );
                        setSimResultText(res.messageAr);
                      }}
                      className="w-full bg-primary hover:bg-tertiary text-on-primary font-black text-xs py-3 rounded-xl transition cursor-pointer"
                    >
                      تشغيل اختبار الحصة #7 في طابور المزامنة ←
                    </button>
                  </div>

                  {/* Scenario 2: Public Data Refresh Simulation */}
                  <div className="bg-canvas-alabaster border border-outline-variant rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black bg-lime-tint text-primary border border-primary/20 px-2.5 py-1 rounded-lg">
                        سيناريو 2 • تحديث بيانات المنشآت
                      </span>
                      <Clock className="w-5 h-5 text-primary" />
                    </div>
                    <h3 className="font-black text-base text-on-surface">
                      فحص أولوية المنشآت وبرامجها في الدليل
                    </h3>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      يفحص تكامل عرض الباقات والبرامج لأول منشأة مسجلة فعلياً في الدليل.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const targetFac = facilities[0];
                          setSimResultText(
                            targetFac
                              ? `النظام يعرض المنشأة «${targetFac.nameAr}» (${targetFac.city}) بنظام الباقات الموحد (${targetFac.pricePackages.length} باقة / ${targetFac.schoolPrograms?.length || 0} مدرسة).`
                              : "لا توجد منشآت في القائمة حالياً."
                          );
                        }}
                        className="flex-1 bg-surface-card border border-outline-variant hover:border-primary/40 text-on-surface font-black text-xs py-3 rounded-xl transition cursor-pointer"
                      >
                        معاينة أول منشأة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const targetFac = facilities[0];
                          setSimResultText(
                            targetFac
                              ? `تم تنشيط فهرس المنشأة «${targetFac.nameAr}» (${targetFac.city}) بنجاح.`
                              : "لا توجد منشآت في القائمة حالياً."
                          );
                        }}
                        className="bg-primary hover:bg-tertiary text-on-primary font-black text-xs px-3 py-3 rounded-xl cursor-pointer"
                      >
                        تنشيط الفهرس ✓
                      </button>
                    </div>
                  </div>

                  {/* Scenario 3: Sports Training Scope Validation */}
                  <div className="bg-canvas-alabaster border border-outline-variant rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black bg-lime-tint text-primary border border-primary/20 px-2.5 py-1 rounded-lg">
                        سيناريو 3 • التوثيق والالتزام المهني
                      </span>
                      <FileWarning className="w-5 h-5 text-status-danger" />
                    </div>
                    <h3 className="font-black text-base text-on-surface">
                      مراجعة نطاق السير المهنية لمدربي السباحة
                    </h3>
                    <p className="text-xs text-on-surface-variant leading-relaxed">
                      تتحقق المنصة تلقائياً من مطابقة بيانات المدربين لنطاق التدريب الرياضي والإنقاذ المائي فقط قبل النشر.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const targetCoach = coaches[0];
                        if (!targetCoach) {
                          setSimResultText("لا يوجد مدربون مسجلون للمحاكاة حالياً.");
                          return;
                        }
                        const res = validateAndSaveCoachBio(
                          targetCoach.id,
                          "مدرب سباحة وتأسيس أطفال وإنقاذ مائي معتمد من الاتحاد المصري للسباحة."
                        );
                        setSimResultText(res.messageAr);
                      }}
                      className="w-full bg-primary hover:bg-tertiary text-on-primary font-black text-xs py-3 rounded-xl transition cursor-pointer"
                    >
                      تحقق من سلامة ملف التدريب ←
                    </button>
                  </div>

                  {/* Scenario 4: Role Switching Matrix */}
                  <div className="bg-canvas-alabaster border border-outline-variant rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black bg-lime-tint text-primary border border-primary/20 px-2.5 py-1 rounded-lg">
                        سيناريو 4 • التبديل بين الحسابات ({allPersonas.length})
                      </span>
                      <Users className="w-5 h-5 text-primary" />
                    </div>
                    <h3 className="font-black text-base text-on-surface">
                      تبديل الهوية الفوري لاختبار صلاحيات كل حساب
                    </h3>
                    {allPersonas.length === 0 ? (
                      <div className="text-xs text-on-surface-variant py-2">
                        لا توجد حسابات متاحة للتبديل في الجلسة الحالية.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {allPersonas.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              switchPersona(p.id);
                              setSimResultText(
                                `تم التبديل بنجاح إلى حساب: (${p.shortLabelAr} — ${p.fullNameAr}).`
                              );
                            }}
                            className="bg-surface-card hover:bg-lime-tint border border-outline-variant text-on-surface font-extrabold text-[11px] py-2 px-2.5 rounded-xl text-right truncate transition cursor-pointer"
                          >
                            {p.shortLabelAr}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: DIRECTORY SEARCH ACROSS FACILITIES, COACHES & USERS */}
            {activeAdminTab === "directory" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black text-on-surface">
                      الدليل الإداري للمنشآت والكباتن والمستخدمين
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      بحث فوري في بيانات المنصة الفعلية بدون أي صفوف وهمية.
                    </p>
                  </div>
                  <div className="flex items-center bg-canvas-alabaster rounded-full px-3.5 py-2 border border-outline-variant w-full sm:w-72">
                    <Search className="w-4 h-4 text-on-surface-variant ml-2 shrink-0" />
                    <input
                      value={dirSearchQuery}
                      onChange={(e) => setDirSearchQuery(e.target.value)}
                      placeholder="ابحث بالاسم، المدينة، أو الكود..."
                      className="w-full bg-transparent text-xs outline-none text-on-surface"
                    />
                  </div>
                </div>

                {dirFeedback && (
                  <div
                    className={`rounded-2xl p-3.5 text-xs font-bold border ${
                      dirFeedback.ok
                        ? "bg-emerald-50 border-emerald-200 text-status-success"
                        : "bg-error-container border-error/25 text-on-error-container"
                    }`}
                  >
                    {dirFeedback.msg}
                  </div>
                )}

                {/* ADM6 Inline Facility Editor Panel */}
                {editingFacility && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await persistAdminFacilityUpdate(
                        editingFacility,
                        `تم حفظ تعديلات منشأة «${editingFacility.nameAr}» ومزامنتها ✓`
                      );
                      if (ok) setEditingFacility(null);
                    }}
                    className="rounded-2xl bg-canvas-alabaster border border-primary/40 p-5 space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-on-surface">
                        تعديل بيانات المنشأة: {editingFacility.nameAr}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingFacility(null)}
                        className="px-3 py-1 rounded-full bg-surface-card border border-outline-variant font-bold text-on-surface-variant cursor-pointer"
                      >
                        إغلاق ✕
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">اسم المنشأة</label>
                        <input
                          required
                          value={editingFacility.nameAr}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, nameAr: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">المدينة</label>
                        <input
                          required
                          value={editingFacility.city}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, city: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">الحي / المنطقة</label>
                        <input
                          value={editingFacility.district || ""}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, district: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">واتساب التواصل</label>
                        <input
                          dir="ltr"
                          value={editingFacility.whatsappNumber || ""}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, whatsappNumber: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 font-mono text-right outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">حالة الاعتماد</label>
                        <select
                          value={editingFacility.supplyStatus}
                          onChange={(e) =>
                            setEditingFacility({
                              ...editingFacility,
                              supplyStatus: e.target.value as Facility["supplyStatus"],
                            })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        >
                          <option value="verified_active">موثقة رسمياً</option>
                          <option value="self_listed_pending">مسجلة — بانتظار التوثيق</option>
                          <option value="seeded_unclaimed">دليل عام — بانتظار الاستلام</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">باقة الاشتراك</label>
                        <select
                          value={editingFacility.subscriptionTier}
                          onChange={(e) =>
                            setEditingFacility({
                              ...editingFacility,
                              subscriptionTier: e.target.value as Facility["subscriptionTier"],
                            })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        >
                          <option value="free_founding">باقة التأسيس المجانية</option>
                          <option value="facility_pro">الباقة الاحترافية (Facility Pro)</option>
                          <option value="prepaid_leads">رصيد الاستفسارات (Prepaid Leads)</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingFacility.isSponsored)}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, isSponsored: e.target.checked })
                          }
                          className="accent-primary"
                        />
                        <span>ظهور مميز / مُرشّح</span>
                      </label>
                      <label className="inline-flex items-center gap-2 font-bold cursor-pointer text-status-warning">
                        <input
                          type="checkbox"
                          checked={Boolean(editingFacility.isSuspended)}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, isSuspended: e.target.checked })
                          }
                          className="accent-primary"
                        />
                        <span>إيقاف المنشأة مؤقتاً</span>
                      </label>
                    </div>

                    {editingFacility.isSuspended && (
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">سبب الإيقاف المؤقت</label>
                        <input
                          value={editingFacility.suspendedReasonAr || ""}
                          onChange={(e) =>
                            setEditingFacility({ ...editingFacility, suspendedReasonAr: e.target.value })
                          }
                          placeholder="مثال: لحين استيفاء مستندات السلامة المائية"
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={dirActionBusyId === editingFacility.id}
                        className="px-5 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary font-black disabled:opacity-50 cursor-pointer"
                      >
                        {dirActionBusyId === editingFacility.id ? "جاري الحفظ..." : "حفظ التعديلات ✓"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingFacility(null)}
                        className="px-4 py-2 rounded-full bg-surface-card border border-outline-variant font-bold text-on-surface cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </form>
                )}

                {/* ADM6 Inline Coach Editor Panel */}
                {editingCoach && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await persistAdminCoachUpdate(
                        editingCoach,
                        `تم حفظ تعديلات الكابتن «${editingCoach.fullNameAr}» ومزامنتها ✓`
                      );
                      if (ok) setEditingCoach(null);
                    }}
                    className="rounded-2xl bg-canvas-alabaster border border-primary/40 p-5 space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-on-surface">
                        تعديل بيانات الكابتن: {editingCoach.fullNameAr}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingCoach(null)}
                        className="px-3 py-1 rounded-full bg-surface-card border border-outline-variant font-bold text-on-surface-variant cursor-pointer"
                      >
                        إغلاق ✕
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">الاسم الكامل</label>
                        <input
                          required
                          value={editingCoach.fullNameAr}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, fullNameAr: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">المسمى التدريبي</label>
                        <input
                          required
                          value={editingCoach.titleAr}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, titleAr: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">المدينة</label>
                        <input
                          required
                          value={editingCoach.city}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, city: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">المنطقة / الحي</label>
                        <input
                          value={editingCoach.district || ""}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, district: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">واتساب الكابتن</label>
                        <input
                          dir="ltr"
                          value={editingCoach.whatsappNumber || ""}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, whatsappNumber: e.target.value })
                          }
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 font-mono text-right outline-none focus:border-primary"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label className="font-bold text-on-surface">السيرة المهنية</label>
                      <textarea
                        rows={2}
                        value={editingCoach.bioAr}
                        onChange={(e) => setEditingCoach({ ...editingCoach, bioAr: e.target.value })}
                        className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingCoach.isVerifiedCoach)}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, isVerifiedCoach: e.target.checked })
                          }
                          className="accent-primary"
                        />
                        <span>شارة الكابتن الموثق ✓</span>
                      </label>
                      <label className="inline-flex items-center gap-2 font-bold cursor-pointer text-status-warning">
                        <input
                          type="checkbox"
                          checked={Boolean(editingCoach.isSuspended)}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, isSuspended: e.target.checked })
                          }
                          className="accent-primary"
                        />
                        <span>إيقاف الحساب مؤقتاً</span>
                      </label>
                    </div>

                    {editingCoach.isSuspended && (
                      <div className="flex flex-col gap-1">
                        <label className="font-bold text-on-surface">سبب الإيقاف المؤقت</label>
                        <input
                          value={editingCoach.suspendedReasonAr || ""}
                          onChange={(e) =>
                            setEditingCoach({ ...editingCoach, suspendedReasonAr: e.target.value })
                          }
                          placeholder="مثال: لحين تحديث شهادة الإنقاذ"
                          className="rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none focus:border-primary"
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={dirActionBusyId === editingCoach.id}
                        className="px-5 py-2 rounded-full bg-primary hover:bg-tertiary text-on-primary font-black disabled:opacity-50 cursor-pointer"
                      >
                        {dirActionBusyId === editingCoach.id ? "جاري الحفظ..." : "حفظ التعديلات ✓"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCoach(null)}
                        className="px-4 py-2 rounded-full bg-surface-card border border-outline-variant font-bold text-on-surface cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: "all", label: "الكل" },
                      { id: "facilities", label: `المنشآت (${directoryMatches.matchedFacilities.length})` },
                      { id: "coaches", label: `الكباتن (${directoryMatches.matchedCoaches.length})` },
                      { id: "users", label: `الحسابات (${directoryMatches.matchedUsers.length})` },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setDirCategory(cat.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                        dirCategory === cat.id
                          ? "bg-primary text-on-primary"
                          : "bg-canvas-alabaster border border-outline-variant text-on-surface-variant hover:border-primary/40"
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {directoryMatches.matchedFacilities.length === 0 &&
                directoryMatches.matchedCoaches.length === 0 &&
                directoryMatches.matchedUsers.length === 0 ? (
                  <ScreenEmptyState
                    icon="search"
                    titleAr="لا توجد نتائج مطابقة في الدليل"
                    descriptionAr="جرّب كلمة بحث أخرى أو امسح مربع البحث."
                    actionLabelAr="إعادة ضبط البحث"
                    onAction={() => setDirSearchQuery("")}
                  />
                ) : (
                  <div className="space-y-4">
                    {(dirCategory === "all" || dirCategory === "facilities") &&
                      directoryMatches.matchedFacilities.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-black text-primary">
                            المنشآت والأكاديميات ({directoryMatches.matchedFacilities.length})
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {directoryMatches.matchedFacilities.slice(0, 12).map((fac) => (
                              <div
                                key={fac.id}
                                className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-on-surface truncate">{fac.nameAr}</span>
                                    {fac.isSuspended && (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-status-warning border border-amber-200 text-[10px] font-bold">
                                        موقوفة مؤقتاً
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-on-surface-variant mt-0.5">
                                    {fac.city} •{" "}
                                    {fac.supplyStatus === "verified_active"
                                      ? "موثقة رسمياً"
                                      : fac.supplyStatus === "seeded_unclaimed"
                                        ? "بانتظار الاستلام"
                                        : "مسجلة — بانتظار التوثيق"}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCoach(null);
                                      setEditingFacility({ ...fac });
                                    }}
                                    className="px-2.5 py-1.5 rounded-full bg-lime-tint text-primary font-bold text-[11px] hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                                  >
                                    تعديل
                                  </button>
                                  <button
                                    type="button"
                                    disabled={dirActionBusyId === fac.id}
                                    onClick={() =>
                                      persistAdminFacilityUpdate(
                                        { ...fac, isSuspended: !fac.isSuspended },
                                        fac.isSuspended
                                          ? `تمت إعادة تفعيل منشأة «${fac.nameAr}» ✓`
                                          : `تم إيقاف منشأة «${fac.nameAr}» مؤقتاً`
                                      )
                                    }
                                    className={`px-2.5 py-1.5 rounded-full font-bold text-[11px] disabled:opacity-50 cursor-pointer ${
                                      fac.isSuspended
                                        ? "bg-primary text-on-primary"
                                        : "bg-error-container text-on-error-container border border-error/25"
                                    }`}
                                  >
                                    {fac.isSuspended ? "تفعيل" : "إيقاف"}
                                  </button>
                                  <Link
                                    href={`/academy/${fac.slug}`}
                                    className="px-2.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-[11px] font-bold text-primary hover:border-primary"
                                  >
                                    معاينة ↗
                                  </Link>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {(dirCategory === "all" || dirCategory === "coaches") &&
                      directoryMatches.matchedCoaches.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-black text-primary">
                            الكباتن المسجلون ({directoryMatches.matchedCoaches.length})
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {directoryMatches.matchedCoaches.slice(0, 12).map((coach) => (
                              <div
                                key={coach.id}
                                className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-on-surface truncate">
                                      {coach.fullNameAr}
                                    </span>
                                    {coach.isVerifiedCoach && (
                                      <span className="px-2 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-bold">
                                        موثق ✓
                                      </span>
                                    )}
                                    {coach.isSuspended && (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-status-warning border border-amber-200 text-[10px] font-bold">
                                        موقوف مؤقتاً
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-on-surface-variant mt-0.5">
                                    {coach.city} • <span className="font-mono">{coach.SingleCoachId}</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingFacility(null);
                                      setEditingCoach({ ...coach });
                                    }}
                                    className="px-2.5 py-1.5 rounded-full bg-lime-tint text-primary font-bold text-[11px] hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                                  >
                                    تعديل
                                  </button>
                                  <button
                                    type="button"
                                    disabled={dirActionBusyId === coach.id}
                                    onClick={() =>
                                      persistAdminCoachUpdate(
                                        { ...coach, isSuspended: !coach.isSuspended },
                                        coach.isSuspended
                                          ? `تمت إعادة تفعيل حساب الكابتن «${coach.fullNameAr}» ✓`
                                          : `تم إيقاف حساب الكابتن «${coach.fullNameAr}» مؤقتاً`
                                      )
                                    }
                                    className={`px-2.5 py-1.5 rounded-full font-bold text-[11px] disabled:opacity-50 cursor-pointer ${
                                      coach.isSuspended
                                        ? "bg-primary text-on-primary"
                                        : "bg-error-container text-on-error-container border border-error/25"
                                    }`}
                                  >
                                    {coach.isSuspended ? "تفعيل" : "إيقاف"}
                                  </button>
                                  <Link
                                    href={`/c/${coach.slug}`}
                                    className="px-2.5 py-1.5 rounded-full bg-surface-card border border-outline-variant text-[11px] font-bold text-primary hover:border-primary"
                                  >
                                    الملف ↗
                                  </Link>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {(dirCategory === "all" || dirCategory === "users") &&
                      directoryMatches.matchedUsers.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-black text-primary">
                            الحسابات ({directoryMatches.matchedUsers.length})
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {directoryMatches.matchedUsers.map((p) => (
                              <div
                                key={p.id}
                                className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-3.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-black text-on-surface truncate">{p.fullNameAr}</div>
                                  <div className="text-[11px] text-on-surface-variant mt-0.5">
                                    {p.personaTitleAr} • {p.city}
                                  </div>
                                </div>
                                {p.memberCode && (
                                  <span className="px-2.5 py-1 rounded-full bg-surface-card border border-outline-variant font-mono text-[10px] font-bold text-primary shrink-0">
                                    {p.memberCode}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: CONCIERGE FIELD ONBOARDING BUILDER */}
            {activeAdminTab === "concierge_seed" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-5">
                <div>
                  <span className="text-xs font-extrabold text-primary bg-lime-tint px-3 py-0.5 rounded-full">
                    بناء صفحة مسودة للمنشأة قبل الزيارة الميدانية
                  </span>
                  <h2 className="text-xl font-black text-on-surface mt-1.5">
                    أداة البذر الميداني السريع
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    جهّز صفحة الأكاديمية قبل النزول الميداني، ثم افتحها أمام مدير المنشأة لاستلام إدارتها وتحديث أسعارها مجاناً.
                  </p>
                </div>

                <form
                  onSubmit={handleCreateConciergeSeed}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs"
                >
                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      اسم الأكاديمية أو المسبح:
                    </label>
                    <input
                      type="text"
                      required
                      value={seedName}
                      onChange={(e) => setSeedName(e.target.value)}
                      placeholder="أدخل اسم المنشأة أو الأكاديمية"
                      className="w-full bg-canvas-alabaster border border-outline-variant rounded-xl px-3.5 py-2.5 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">المدينة:</label>
                    <select
                      required
                      value={seedCity}
                      onChange={(e) => setSeedCity(e.target.value)}
                      className="w-full bg-canvas-alabaster border border-outline-variant rounded-xl px-3.5 py-2.5 font-bold"
                    >
                      <option value="">-- اختر المدينة / المحافظة --</option>
                      {EGYPT_CITY_PRESETS.map((preset) => (
                        <option key={preset.city} value={preset.city}>
                          {preset.city} ({preset.governorate})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      الحي / المنطقة:
                    </label>
                    <input
                      type="text"
                      required
                      value={seedDistrict}
                      onChange={(e) => setSeedDistrict(e.target.value)}
                      placeholder="اسم الحي أو النادي"
                      className="w-full bg-canvas-alabaster border border-outline-variant rounded-xl px-3.5 py-2.5 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      القطاع الرياضي:
                    </label>
                    <select
                      value={seedSport}
                      onChange={(e) =>
                        setSeedSport(e.target.value as "swimming" | "fitness" | "both")
                      }
                      className="w-full bg-canvas-alabaster border border-outline-variant rounded-xl px-3.5 py-2.5 font-bold"
                    >
                      <option value="swimming">سباحة وأمان مائي</option>
                      <option value="both">تأسيس وإنقاذ مائي متقدم</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      سعر الباقة الشهرية الأساسي (ج.م):
                    </label>
                    <input
                      type="number"
                      required
                      value={seedPrice}
                      onChange={(e) => setSeedPrice(Number(e.target.value))}
                      className="w-full bg-canvas-alabaster border border-outline-variant rounded-xl px-3.5 py-2.5 font-cairo tabular-nums font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      رقم واتساب الاستقبال:
                    </label>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={seedWhatsapp}
                      onChange={(e) => setSeedWhatsapp(e.target.value)}
                      placeholder="010xxxxxxxx"
                      className="w-full bg-canvas-alabaster border border-outline-variant rounded-xl px-3.5 py-2.5 font-cairo tabular-nums font-bold text-right"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-4 pt-2">
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={seedHeated}
                        onChange={(e) => setSeedHeated(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>مسبح مدفأ شتاءً</span>
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={seedLadies}
                        onChange={(e) => setSeedLadies(e.target.checked)}
                        className="accent-primary"
                      />
                      <span>مواعيد سيدات مستقلة</span>
                    </label>

                    <button
                      type="submit"
                      className="ms-auto bg-primary hover:bg-tertiary text-on-primary font-black text-xs px-6 py-3 rounded-xl shadow-sm transition cursor-pointer"
                    >
                      + إنشاء الصفحة المسودة وتوليد رابط الاستلام الميداني
                    </button>
                  </div>
                </form>

                {seededSuccessSlug && (
                  <div className="bg-lime-tint border border-primary/30 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
                    <span className="text-on-surface">
                      ✓ تم إنشاء الصفحة المسودة بنجاح! يمكنك فتحها الآن أمام مدير المنشأة وتجربة زر «استلم إدارة المنشأة مجاناً».
                    </span>
                    <Link
                      href={`/academy/${seededSuccessSlug}`}
                      className="bg-primary text-on-primary font-black px-4 py-2 rounded-xl"
                    >
                      افتح الصفحة المسودة الجديدة ↗
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: BADGES VERIFICATION QUEUE */}
            {activeAdminTab === "badges_queue" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-4">
                <div>
                  <h2 className="text-xl font-black text-on-surface">
                    طابور فحص وثائق الشارات المعتمدة
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    كل مستند مرفوع محفوظ داخل حاوية خاصة مقفولة (Private Storage Bucket)؛ لا تُمنح الشارة إلا بعد الفحص البصري لتاريخ الصلاحية.
                  </p>
                </div>

                <div className="space-y-3">
                  {badgeQueueItems.length === 0 ? (
                    <ScreenEmptyState
                      icon="verified"
                      titleAr="لا توجد وثائق أو شارات قيد الانتظار حالياً"
                      descriptionAr="جميع حسابات المدربين والمنشآت المسجلة مراجَعة حالياً."
                    />
                  ) : (
                    badgeQueueItems.map((req) => (
                      <div
                        key={req.id}
                        className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 text-xs ${
                          req.status === "suspended"
                            ? "bg-error-container border-error/25"
                            : "bg-canvas-alabaster border-outline-variant"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="font-black text-sm text-on-surface">
                            {req.coachName}
                          </div>
                          <div className="font-bold text-primary">{req.badgeTitle}</div>
                          <div className="text-on-surface-variant">
                            المرجع: {req.docRef} • {req.submittedAgo}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {req.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApproveBadgeReq(req)}
                                className="bg-primary hover:bg-tertiary text-on-primary font-black px-4 py-2.5 rounded-xl cursor-pointer"
                              >
                                اعتماد الوثيقة ومنح الشارة ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  reviewEntityBadge(req.kind, req.entityId, req.badgeCode, "expired");
                                  setSimResultText(`تم رفض/تعليق «${req.badgeTitle}» لـ ${req.coachName}.`);
                                }}
                                className="bg-error-container text-on-error-container border border-error/25 font-black px-3.5 py-2.5 rounded-xl cursor-pointer"
                              >
                                رفض / إيقاف
                              </button>
                            </>
                          )}
                          {req.status === "suspended" && (
                            <>
                              <span className="inline-flex items-center gap-1 font-black text-on-error-container bg-error-container px-3 py-1.5 rounded-xl">
                                <AlertTriangle className="w-4 h-4" />
                                موقوف / منتهي الصلاحية
                              </span>
                              <button
                                type="button"
                                onClick={() => handleApproveBadgeReq(req)}
                                className="bg-primary hover:bg-tertiary text-on-primary font-black px-3.5 py-2 rounded-xl cursor-pointer"
                              >
                                إعادة التفعيل ✓
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: ADMIN ROLE CLAIMS QUEUE (COACH / FACILITY VERIFICATION) */}
            {activeAdminTab === "role_claims" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black text-on-surface flex items-center gap-2">
                      <ShieldCheck className="w-6 h-6 text-primary" />
                      <span>طابور طلبات اعتماد الأدوار (كابتن / إدارة منشأة)</span>
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      لا يحصل أي متقدم على صلاحية الكابتن أو إدارة المنشأة إلا بعد مراجعة المستندات والالتزام بمعايير التدريب الرياضي من هنا.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(["pending_review", "approved", "rejected", "all"] as const).map((flt) => (
                      <button
                        key={flt}
                        type="button"
                        onClick={() => setClaimFilter(flt)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                          claimFilter === flt
                            ? "bg-primary text-on-primary"
                            : "bg-canvas-alabaster border border-outline-variant text-on-surface-variant hover:border-primary/40"
                        }`}
                      >
                        {flt === "pending_review"
                          ? "قيد المراجعة"
                          : flt === "approved"
                          ? "موثق رسمياً"
                          : flt === "rejected"
                          ? "مرفوض"
                          : "الكل"}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => refreshRoleClaims(true)}
                      className="px-3.5 py-1.5 rounded-full bg-lime-tint text-primary text-xs font-extrabold cursor-pointer"
                    >
                      تحديث الطابور ↻
                    </button>
                  </div>
                </div>

                {claimActionFeedback && (
                  <div
                    className={`rounded-2xl p-3.5 text-xs font-bold border ${
                      claimActionFeedback.ok
                        ? "bg-lime-tint/70 border-primary/30 text-on-surface"
                        : "bg-error-container border-error/25 text-on-error-container"
                    }`}
                  >
                    {claimActionFeedback.msg}
                  </div>
                )}

                <div className="space-y-4">
                  {roleClaims
                    .filter((c) => claimFilter === "all" || c.status === claimFilter)
                    .map((claim) => {
                      const payload = (claim.proposedPayload || {}) as Record<string, unknown>;
                      const bio = typeof payload.bioAr === "string" ? payload.bioAr : "";
                      const syndicateRef =
                        typeof payload.syndicateCardRef === "string" ? payload.syndicateCardRef : "";
                      const commercialRef =
                        typeof payload.commercialRegRef === "string" ? payload.commercialRegRef : "";
                      const entityKind =
                        typeof payload.verificationEntityKind === "string"
                          ? payload.verificationEntityKind
                          : "";
                      const entityLabel =
                        entityKind === "sports_club"
                          ? "نادي رياضي"
                          : entityKind === "private_facility"
                          ? "منشأة خاصة"
                          : entityKind === "academy_in_host_club"
                          ? "أكاديمية داخل نادي"
                          : entityKind === "educational_school"
                          ? "مدرسة تعليمية"
                          : claim.claimType === "facility"
                          ? "إدارة منشأة"
                          : "كابتن سباحة";
                      const proofImages = [
                        {
                          label: "الوجه الأمامي",
                          url:
                            (typeof payload.proofFrontUrl === "string" && payload.proofFrontUrl) ||
                            claim.proofDocumentUrl ||
                            "",
                        },
                        {
                          label: "الوجه الخلفي",
                          url: typeof payload.proofBackUrl === "string" ? payload.proofBackUrl : "",
                        },
                        {
                          label: "شهادة إضافية (أمامي)",
                          url: typeof payload.certFrontUrl === "string" ? payload.certFrontUrl : "",
                        },
                        {
                          label: "شهادة إضافية (خلفي)",
                          url: typeof payload.certBackUrl === "string" ? payload.certBackUrl : "",
                        },
                      ].filter((item) => {
                        const u = item.url.trim();
                        return u.startsWith("data:image/") || u.startsWith("https://");
                      });
                      const noteVal = reviewNotesById[claim.id] || "";
                      const isBusy = claimBusyId === claim.id;

                      return (
                        <div
                          key={claim.id}
                          className="rounded-2xl border border-outline-variant bg-canvas-alabaster p-5 space-y-3 text-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full bg-lime-tint text-primary border border-primary/20 font-extrabold">
                                  {entityLabel}
                                </span>
                                <span className="font-black text-base text-on-surface">
                                  {claim.applicantNameAr}
                                </span>
                                <span className="font-mono font-bold text-primary">
                                  ({claim.applicantMemberCode})
                                </span>
                              </div>
                              <div className="text-on-surface-variant flex flex-wrap gap-3">
                                <span>الهاتف: {claim.applicantPhone || "غير متاح"}</span>
                                {claim.applicantEmail && <span>البريد: {claim.applicantEmail}</span>}
                                <span>المدينة: {claim.cityAr || "غير محددة"}</span>
                                {claim.targetFacilityNameAr && (
                                  <span className="font-bold text-on-surface">
                                    المنشأة: {claim.targetFacilityNameAr}
                                  </span>
                                )}
                              </div>
                            </div>

                            <span
                              className={`px-3 py-1 rounded-full font-extrabold ${
                                claim.status === "approved"
                                  ? "bg-lime-tint text-primary border border-primary/25"
                                  : claim.status === "rejected"
                                  ? "bg-error-container text-on-error-container"
                                  : claim.status === "withdrawn"
                                  ? "bg-surface-container text-on-surface-variant"
                                  : "bg-amber-50 text-status-warning border border-amber-200"
                              }`}
                            >
                              {claim.status === "approved"
                                ? "موثق رسمياً ✓"
                                : claim.status === "rejected"
                                ? "مرفوض ✕"
                                : claim.status === "withdrawn"
                                ? "مسحوب"
                                : "قيد المراجعة ⏳"}
                            </span>
                          </div>

                          {(syndicateRef || commercialRef || claim.proofNotesAr) && (
                            <div className="bg-surface-card rounded-xl p-3 border border-outline-variant text-on-surface space-y-1">
                              {syndicateRef && <div>رقم كارنيه النقابة/الشهادة: {syndicateRef}</div>}
                              {commercialRef && <div>مرجع السجل/التفويض: {commercialRef}</div>}
                              {claim.proofNotesAr && <div>ملاحظات المتقدم: {claim.proofNotesAr}</div>}
                            </div>
                          )}

                          {bio && (
                            <div className="bg-surface-card rounded-xl p-3 border border-outline-variant text-on-surface">
                              <div className="font-bold text-primary mb-1">
                                السيرة المهنية (مراجعة المعايير ✓):
                              </div>
                              <p className="leading-relaxed">{bio}</p>
                            </div>
                          )}

                          {proofImages.length > 0 && (
                            <div className="flex flex-col gap-2">
                              <span className="font-bold text-on-surface">
                                المستندات المرفقة ({proofImages.length}):
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                {proofImages.map((doc) => (
                                  <div
                                    key={doc.label}
                                    className="rounded-xl border border-outline-variant bg-surface-card p-2 flex flex-col gap-1.5"
                                  >
                                    <span className="text-[11px] font-bold text-on-surface-variant">
                                      {doc.label}
                                    </span>
                                    {doc.url.startsWith("data:image/") ? (
                                      <img
                                        src={doc.url}
                                        alt={`${doc.label} - ${claim.applicantNameAr}`}
                                        className="max-h-40 w-full object-contain rounded-lg bg-white p-1"
                                      />
                                    ) : (
                                      <a
                                        href={doc.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-primary font-bold underline w-fit"
                                      >
                                        فتح رابط المستند ↗
                                      </a>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {claim.reviewerNoteAr && (
                            <div className="text-on-surface-variant font-bold">
                              ملاحظة المراجع السابقة: {claim.reviewerNoteAr}
                            </div>
                          )}

                          {claim.status === "pending_review" && (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-outline-variant">
                              <input
                                value={noteVal}
                                onChange={(e) =>
                                  setReviewNotesById((prev) => ({ ...prev, [claim.id]: e.target.value }))
                                }
                                placeholder="ملاحظة للمتقدم (اختياري للموافقة / سبب الرفض)..."
                                className="flex-1 rounded-xl bg-surface-card border border-outline-variant px-3.5 py-2 outline-none"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setClaimBusyId(claim.id);
                                  setClaimActionFeedback(null);
                                  const res = await reviewRoleClaim(
                                    claim.id,
                                    "approve",
                                    noteVal.trim() || undefined
                                  );
                                  setClaimActionFeedback({ ok: res.ok, msg: res.messageAr });
                                  setClaimBusyId(null);
                                }}
                                className="bg-primary hover:bg-tertiary text-on-primary font-black px-4 py-2.5 rounded-xl disabled:opacity-50 cursor-pointer"
                              >
                                {isBusy ? "جاري التنفيذ..." : "اعتماد وتفعيل الدور ✓"}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setClaimBusyId(claim.id);
                                  setClaimActionFeedback(null);
                                  const res = await reviewRoleClaim(
                                    claim.id,
                                    "reject",
                                    noteVal.trim() || "يرجى استيفاء صورة كارنيه أو تفويض واضح وإعادة الإرسال."
                                  );
                                  setClaimActionFeedback({ ok: res.ok, msg: res.messageAr });
                                  setClaimBusyId(null);
                                }}
                                className="bg-error-container text-on-error-container border border-error/25 font-black px-4 py-2.5 rounded-xl disabled:opacity-50 cursor-pointer"
                              >
                                رفض الطلب ✕
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                  {roleClaims.filter((c) => claimFilter === "all" || c.status === claimFilter).length === 0 && (
                    <ScreenEmptyState
                      icon="verified_user"
                      titleAr="لا توجد طلبات توثيق في هذا التصنيف حالياً"
                      descriptionAr="ستظهر طلبات اعتماد الكباتن ومديري المنشآت الجديدة هنا فور تقديمها."
                    />
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: LIVE METRICS & DEMAND RADAR */}
            {activeAdminTab === "gates_kpis" && (
              <div className="space-y-6">
                <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-4">
                  <h2 className="text-xl font-black text-on-surface">
                    مؤشرات التشغيل الفعلية للمنصة (Live Platform Metrics)
                  </h2>
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                    {[
                      {
                        title: "المنشآت والأكاديميات",
                        value: `${facilities.length} منشأة`,
                        detail: `${facilities.filter((f) => f.supplyStatus === "verified_active").length} موثقة رسمياً بالشارة`,
                      },
                      {
                        title: "الكباتن والمدربون",
                        value: `${coaches.length} كابتن`,
                        detail: `${coaches.filter((c) => c.isVerifiedCoach).length} كابتن موثق`,
                      },
                      {
                        title: "دفاتر الحصص QR",
                        value: `${sessionLedgers.length} دفتر`,
                        detail: `${sessionLedgers.filter((l) => l.status !== "completed").length} باقة سارية`,
                      },
                      {
                        title: "استفسارات واتساب الموثقة",
                        value: `${verifiedLeads.length} استفسار`,
                        detail: "مسجلة من تدفق التواصل المباشر",
                      },
                      {
                        title: "طلبات الاعتماد المعلقة",
                        value: `${pendingClaimsCount} طلب`,
                        detail: "بانتظار مراجعة الوثائق",
                      },
                      {
                        title: "طلبات رادار الطلب (DB)",
                        value: `${demandRadarRows.length} طلب`,
                        detail: "من جدول captenly_demand_radar",
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.title}
                        className="bg-canvas-alabaster border border-outline-variant rounded-2xl p-4 space-y-1"
                      >
                        <div className="text-[11px] font-bold text-on-surface-variant">{kpi.title}</div>
                        <div className="font-black text-lg text-primary tabular-nums">{kpi.value}</div>
                        <div className="text-[11px] text-on-surface-variant">{kpi.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-black text-on-surface">
                        رادار الطلب والتوسع الميداني ({demandRadarRows.length})
                      </h3>
                      <p className="text-xs text-on-surface-variant">
                        الطلبات المسجلة فعلياً من قاعدة البيانات (captenly_demand_radar) — متاحة للإدارة فقط.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={demandRadarLoading}
                      onClick={loadDemandRadar}
                      className="px-3.5 py-1.5 rounded-full bg-lime-tint text-primary text-xs font-extrabold disabled:opacity-60 cursor-pointer"
                    >
                      {demandRadarLoading ? "جاري التحديث..." : "تحديث الطلبات ↻"}
                    </button>
                  </div>

                  {demandRadarError && (
                    <ScreenErrorBanner messageAr={demandRadarError} onRetry={loadDemandRadar} />
                  )}

                  {demandRadarLoading && demandRadarRows.length === 0 ? (
                    <ScreenLoadingSkeleton cards={2} label="جاري تحميل طلبات رادار الطلب..." />
                  ) : demandRadarRows.length === 0 && !demandRadarError ? (
                    <ScreenEmptyState
                      icon="explore"
                      titleAr="لا توجد طلبات مسجلة في رادار الطلب حالياً"
                      descriptionAr="عند تسجيل طلب منشأة أو مدينة غير مغطاة عبر الاستكشاف، سيظهر هنا للإدارة."
                    />
                  ) : demandRadarRows.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right border-collapse min-w-[640px] text-xs">
                        <thead>
                          <tr className="border-b border-outline-variant text-[11px] font-extrabold text-on-surface-variant">
                            <th className="pb-2.5 pr-2">مقدم الطلب</th>
                            <th className="pb-2.5">التواصل / الكود</th>
                            <th className="pb-2.5">المدينة / المحافظة</th>
                            <th className="pb-2.5">الرياضة</th>
                            <th className="pb-2.5">المنشأة المستهدفة</th>
                            <th className="pb-2.5 pl-2">التاريخ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant">
                          {demandRadarRows.map((row) => (
                            <tr key={row.id} className="hover:bg-canvas-alabaster">
                              <td className="py-2.5 pr-2 font-bold text-on-surface">{row.fullNameAr}</td>
                              <td className="py-2.5 font-mono text-on-surface" dir="ltr">
                                {row.phone}
                              </td>
                              <td className="py-2.5 text-on-surface-variant">
                                {row.city} ({row.governorate})
                              </td>
                              <td className="py-2.5">
                                <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface text-[10px] font-bold">
                                  {row.targetSport}
                                </span>
                              </td>
                              <td className="py-2.5 text-on-surface-variant">
                                {row.targetFacilityNameAr || "توسع مدينة"}
                              </td>
                              <td className="py-2.5 pl-2 font-mono text-[11px] text-on-surface-variant">
                                {row.createdAt ? row.createdAt.slice(0, 10) : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* ADM4: MANUAL RECEIPTS & FACILITY PLAN UPGRADES */}
            {activeAdminTab === "manual_receipts" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-black text-on-surface">
                      إيصالات وترقيات باقات المنشآت ({planRequestsRows.length})
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      مراجعة تحويلات InstaPay وفودافون كاش والتحويلات البنكية المقدمة من مديري المنشآت لاعتماد الترقية.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={planRequestsLoading}
                    onClick={loadPlanRequests}
                    className="px-3.5 py-1.5 rounded-full bg-lime-tint text-primary text-xs font-extrabold disabled:opacity-60 cursor-pointer"
                  >
                    {planRequestsLoading ? "جاري التحديث..." : "تحديث الطابور ↻"}
                  </button>
                </div>

                {planFeedback && (
                  <div
                    className={`rounded-2xl p-3.5 text-xs font-bold border ${
                      planFeedback.ok
                        ? "bg-emerald-50 border-emerald-200 text-status-success"
                        : "bg-error-container border-error/25 text-on-error-container"
                    }`}
                  >
                    {planFeedback.msg}
                  </div>
                )}

                {planRequestsError && (
                  <ScreenErrorBanner messageAr={planRequestsError} onRetry={loadPlanRequests} />
                )}

                {planRequestsLoading && planRequestsRows.length === 0 ? (
                  <ScreenLoadingSkeleton cards={2} label="جاري تحميل طلبات ترقية الباقات..." />
                ) : planRequestsRows.length === 0 && !planRequestsError ? (
                  <ScreenEmptyState
                    icon="workspace_premium"
                    titleAr="لا توجد طلبات ترقية باقات حالياً"
                    descriptionAr="عند إرسال إيصال تحويل ترقية من لوحة أي منشأة سيظهر هنا فوراً للمراجعة والاعتماد."
                  />
                ) : (
                  <div className="space-y-3">
                    {planRequestsRows.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="font-black text-sm text-on-surface">
                              {req.facilityNameAr} —{" "}
                              <span className="text-primary">
                                {req.requestedTier === "facility_pro"
                                  ? "الباقة الاحترافية (Facility Pro)"
                                  : req.requestedTier === "prepaid_leads"
                                    ? "باقة الاستفسارات (Prepaid Leads)"
                                    : req.requestedTier}
                              </span>
                            </div>
                            <div className="text-on-surface-variant">
                              الوسيلة: {req.paymentMethod} • مرجع:{" "}
                              <span className="font-mono font-bold">{req.referenceNumber}</span> • المبلغ:{" "}
                              <span className="font-black text-on-surface">{req.amountEgp} ج.م</span>
                            </div>
                            <div className="text-[11px] text-outline">
                              بواسطة: {req.requestedByMemberCode} • {req.createdAtIso.slice(0, 10)}
                            </div>
                            {req.noteAr && <div className="text-on-surface-variant">ملاحظة المنشأة: {req.noteAr}</div>}
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              req.status === "approved"
                                ? "bg-emerald-50 text-status-success"
                                : req.status === "rejected"
                                  ? "bg-error-container text-on-error-container"
                                  : "bg-amber-50 text-status-warning"
                            }`}
                          >
                            {req.status === "approved"
                              ? "معتمد ✓"
                              : req.status === "rejected"
                                ? "مرفوض"
                                : "بانتظار المراجعة"}
                          </span>
                        </div>

                        {req.status === "pending_review" && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-outline-variant">
                            <input
                              value={planDecisionNoteById[req.id] || ""}
                              onChange={(e) =>
                                setPlanDecisionNoteById((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                              placeholder="ملاحظة للمنشأة (اختياري)..."
                              className="flex-1 rounded-xl bg-surface-card border border-outline-variant px-3 py-2 outline-none"
                            />
                            <button
                              type="button"
                              disabled={planBusyId === req.id}
                              onClick={async () => {
                                setPlanBusyId(req.id);
                                setPlanFeedback(null);
                                try {
                                  const r = await fetch("/api/supabase/plan-requests", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      facilityId: req.facilityId,
                                      requestId: req.id,
                                      decision: "approved",
                                      reviewNoteAr: planDecisionNoteById[req.id]?.trim() || undefined,
                                    }),
                                  });
                                  const d = (await r.json().catch(() => null)) as {
                                    ok?: boolean;
                                    request?: FacilityPlanRequest;
                                  } | null;
                                  if (r.ok && d?.ok && d.request) {
                                    setPlanRequestsRows((prev) =>
                                      prev.map((x) => (x.id === req.id ? d.request! : x))
                                    );
                                    setPlanFeedback({
                                      ok: true,
                                      msg: `تم اعتماد ترقية «${req.facilityNameAr}» بنجاح ✓`,
                                    });
                                  } else {
                                    setPlanFeedback({ ok: false, msg: "تعذر اعتماد طلب الترقية." });
                                  }
                                } finally {
                                  setPlanBusyId(null);
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-primary hover:bg-tertiary text-on-primary font-black disabled:opacity-50 cursor-pointer"
                            >
                              اعتماد الترقية ✓
                            </button>
                            <button
                              type="button"
                              disabled={planBusyId === req.id}
                              onClick={async () => {
                                setPlanBusyId(req.id);
                                setPlanFeedback(null);
                                try {
                                  const r = await fetch("/api/supabase/plan-requests", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      facilityId: req.facilityId,
                                      requestId: req.id,
                                      decision: "rejected",
                                      reviewNoteAr:
                                        planDecisionNoteById[req.id]?.trim() ||
                                        "تعذر مطابقة رقم المرجع، يرجى مراجعة الإيصال وإعادة الإرسال.",
                                    }),
                                  });
                                  const d = (await r.json().catch(() => null)) as {
                                    ok?: boolean;
                                    request?: FacilityPlanRequest;
                                  } | null;
                                  if (r.ok && d?.ok && d.request) {
                                    setPlanRequestsRows((prev) =>
                                      prev.map((x) => (x.id === req.id ? d.request! : x))
                                    );
                                    setPlanFeedback({
                                      ok: true,
                                      msg: `تم رفض طلب الترقية لـ «${req.facilityNameAr}».`,
                                    });
                                  } else {
                                    setPlanFeedback({ ok: false, msg: "تعذر تنفيذ رفض الطلب." });
                                  }
                                } finally {
                                  setPlanBusyId(null);
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-error-container text-on-error-container border border-error/25 font-black disabled:opacity-50 cursor-pointer"
                            >
                              رفض ✕
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ADM5: ABUSE & SAFETY REPORTS MODERATION */}
            {activeAdminTab === "abuse_reports" && (
              <div className="bg-surface-card rounded-3xl p-6 border border-outline-variant shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-black text-on-surface">
                      بلاغات الأمان والشكاوى ({abuseReportsRows.length})
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      البلاغات الفعلية من جدول captenly_abuse_reports مع متابعة حالة التنفيذ ووقت الاستجابة SLA.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={abuseReportsLoading}
                    onClick={loadAbuseReports}
                    className="px-3.5 py-1.5 rounded-full bg-lime-tint text-primary text-xs font-extrabold disabled:opacity-60 cursor-pointer"
                  >
                    {abuseReportsLoading ? "جاري التحديث..." : "تحديث البلاغات ↻"}
                  </button>
                </div>

                {abuseFeedback && (
                  <div
                    className={`rounded-2xl p-3.5 text-xs font-bold border ${
                      abuseFeedback.ok
                        ? "bg-emerald-50 border-emerald-200 text-status-success"
                        : "bg-error-container border-error/25 text-on-error-container"
                    }`}
                  >
                    {abuseFeedback.msg}
                  </div>
                )}

                {abuseReportsError && (
                  <ScreenErrorBanner messageAr={abuseReportsError} onRetry={loadAbuseReports} />
                )}

                {abuseReportsLoading && abuseReportsRows.length === 0 ? (
                  <ScreenLoadingSkeleton cards={2} label="جاري تحميل بلاغات الأمان..." />
                ) : abuseReportsRows.length === 0 && !abuseReportsError ? (
                  <ScreenEmptyState
                    icon="verified_user"
                    titleAr="لا توجد بلاغات أمان أو شكاوى مسجلة"
                    descriptionAr="عند تسجيل بلاغ من أي مستخدم أو منشأة، سيظهر هنا فوراً للمتابعة."
                  />
                ) : (
                  <div className="space-y-3">
                    {abuseReportsRows.map((rep) => (
                      <div
                        key={rep.id}
                        className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                rep.status === "resolved"
                                  ? "bg-emerald-50 text-status-success"
                                  : rep.status === "investigating"
                                    ? "bg-lime-tint text-primary"
                                    : rep.status === "dismissed"
                                      ? "bg-surface-container-low text-outline"
                                      : "bg-amber-50 text-status-warning"
                              }`}
                            >
                              {rep.status === "resolved"
                                ? "تم الحل ✓"
                                : rep.status === "investigating"
                                  ? "قيد الفحص"
                                  : rep.status === "dismissed"
                                    ? "مغلق"
                                    : "مفتوح"}
                            </span>
                            <span className="font-bold text-on-surface">
                              الهدف: {rep.targetEntityType} ({rep.targetEntityId})
                            </span>
                            {rep.reporterMemberCode && (
                              <span className="font-mono text-outline">
                                المُبلّغ: {rep.reporterMemberCode}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-outline">
                            {rep.createdAt ? rep.createdAt.slice(0, 10) : ""}
                            {rep.slaDueAt ? ` • SLA ${rep.slaDueAt.slice(0, 10)}` : ""}
                          </div>
                        </div>

                        <p className="text-on-surface leading-relaxed">{rep.reasonAr}</p>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                          {(["investigating", "resolved", "dismissed"] as const).map((nextStatus) => (
                            <button
                              key={nextStatus}
                              type="button"
                              disabled={abuseBusyId === rep.id || rep.status === nextStatus}
                              onClick={async () => {
                                setAbuseBusyId(rep.id);
                                setAbuseFeedback(null);
                                try {
                                  const r = await fetch("/api/supabase/abuse-reports", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ id: rep.id, status: nextStatus }),
                                  });
                                  const d = (await r.json().catch(() => null)) as {
                                    ok?: boolean;
                                    report?: typeof rep;
                                  } | null;
                                  if (r.ok && d?.ok && d.report) {
                                    setAbuseReportsRows((prev) =>
                                      prev.map((x) => (x.id === rep.id ? d.report! : x))
                                    );
                                    setAbuseFeedback({ ok: true, msg: "تم تحديث حالة البلاغ بنجاح ✓" });
                                  } else {
                                    setAbuseFeedback({ ok: false, msg: "تعذر تحديث حالة البلاغ." });
                                  }
                                } finally {
                                  setAbuseBusyId(null);
                                }
                              }}
                              className={`px-3.5 py-1.5 rounded-xl font-bold text-[11px] disabled:opacity-45 cursor-pointer ${
                                nextStatus === "resolved"
                                  ? "bg-primary hover:bg-tertiary text-on-primary"
                                  : "bg-surface-card border border-outline-variant text-on-surface hover:border-primary"
                              }`}
                            >
                              {nextStatus === "investigating"
                                ? "وضع قيد الفحص"
                                : nextStatus === "resolved"
                                  ? "تم الحل ✓"
                                  : "إغلاق البلاغ"}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
