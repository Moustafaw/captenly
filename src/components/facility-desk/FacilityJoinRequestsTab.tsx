"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import {
  ScreenEmptyState,
  ScreenErrorBanner,
  ScreenLoadingSkeleton,
} from "@/components/editorial/ScreenStatePrimitives";

export interface FacilityLeadItem {
  id: string;
  facilityId: string;
  facilityNameAr: string;
  memberCode?: string;
  memberNameAr: string;
  phone: string;
  packageNameAr: string;
  estimatedTotalEgp?: number;
  status: string;
  notes: string;
  createdAt: string;
}

interface FacilityJoinRequestsTabProps {
  facilityId: string;
  facilityNameAr: string;
  onStartEnrollLead?: (lead: FacilityLeadItem) => void;
}

const STATUS_META: Record<
  string,
  { labelAr: string; badgeCls: string }
> = {
  pending: {
    labelAr: "طلب جديد",
    badgeCls: "bg-amber-50 text-status-warning border border-amber-200",
  },
  whatsapp_initiated: {
    labelAr: "استفسار واتساب",
    badgeCls: "bg-lime-tint text-primary border border-primary/20",
  },
  contacted: {
    labelAr: "تم التواصل",
    badgeCls: "bg-sky-50 text-sky-800 border border-sky-200",
  },
  accepted: {
    labelAr: "مقبول",
    badgeCls: "bg-emerald-50 text-status-success border border-emerald-200",
  },
  converted: {
    labelAr: "محوّل لاشتراك",
    badgeCls: "bg-primary text-on-primary border border-primary",
  },
  declined: {
    labelAr: "مؤرشف",
    badgeCls: "bg-surface-container text-on-surface-variant border border-outline-variant",
  },
};

export function FacilityJoinRequestsTab({
  facilityId,
  facilityNameAr,
  onStartEnrollLead,
}: FacilityJoinRequestsTabProps) {
  const [leads, setLeads] = useState<FacilityLeadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorAr, setErrorAr] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "new" | "contacted" | "accepted" | "declined"
  >("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!facilityId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErrorAr(null);

    fetch(`/api/supabase/leads?targetId=${encodeURIComponent(facilityId)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "تعذر تحميل طلبات الانضمام والاستفسارات");
        }
        return Array.isArray(data.leads) ? (data.leads as FacilityLeadItem[]) : [];
      })
      .then((rows) => {
        if (!cancelled) {
          setLeads(rows);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorAr(
            err instanceof Error && err.message
              ? err.message
              : "تعذر الاتصال بالخادم لتحميل الطلبات."
          );
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [facilityId, retryNonce]);

  const handleUpdateStatus = async (
    leadId: string,
    nextStatus: "contacted" | "accepted" | "converted" | "declined"
  ) => {
    setUpdatingId(leadId);
    setActionMsg(null);
    try {
      const res = await fetch("/api/supabase/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: leadId,
          facilityId,
          status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.lead) {
        setActionMsg({
          ok: false,
          msg: "تعذر تحديث حالة الطلب — يرجى المحاولة مجدداً.",
        });
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? data.lead : l)));
      setActionMsg({
        ok: true,
        msg: "تم تحديث حالة الطلب وحفظها في السجل ✓",
      });
    } catch {
      setActionMsg({
        ok: false,
        msg: "حدث خطأ أثناء الاتصال بالخادم.",
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredLeads = useMemo(() => {
    if (statusFilter === "all") return leads;
    if (statusFilter === "new") {
      return leads.filter((l) => l.status === "pending" || l.status === "whatsapp_initiated");
    }
    if (statusFilter === "accepted") {
      return leads.filter((l) => l.status === "accepted" || l.status === "converted");
    }
    return leads.filter((l) => l.status === statusFilter);
  }, [leads, statusFilter]);

  return (
    <section className="bg-surface-card rounded-3xl p-5 sm:p-6 shadow-sm border border-outline-variant flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-on-surface flex items-center gap-2">
            <Icon name="inbox" size={20} className="text-primary" />
            <span>طلبات الانضمام والاستفسارات الواردة ({leads.length})</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            إدارة استفسارات السباحين وأولياء الأمور الواردة لـ {facilityNameAr} وتحديث حالة المتابعة.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRetryNonce((n) => n + 1)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold text-on-surface hover:border-primary/40 cursor-pointer shrink-0"
        >
          <Icon name="refresh" size={15} />
          <span>تحديث السجل</span>
        </button>
      </div>

      {actionMsg && (
        <div
          className={`rounded-2xl p-3 text-xs font-bold flex items-center justify-between border ${
            actionMsg.ok
              ? "bg-emerald-50 border-emerald-200 text-status-success"
              : "bg-error-container border-error/25 text-on-error-container"
          }`}
        >
          <span>{actionMsg.msg}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="underline cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      )}

      {errorAr && (
        <ScreenErrorBanner
          messageAr={errorAr}
          onRetry={() => setRetryNonce((n) => n + 1)}
        />
      )}

      {loading ? (
        <ScreenLoadingSkeleton cards={3} label="جاري تحميل طلبات الانضمام..." />
      ) : leads.length === 0 && !errorAr ? (
        <ScreenEmptyState
          icon="inbox"
          titleAr="لا توجد طلبات انضمام مسجلة حتى الآن"
          descriptionAr="عند إرسال أي سبّاح أو ولي أمر طلب اشتراك أو استفسار من صفحة منشأتك، سيظهر هنا فوراً للمتابعة والتفعيل."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: `الكل (${leads.length})` },
                {
                  id: "new",
                  label: `جديد (${leads.filter((l) => l.status === "pending" || l.status === "whatsapp_initiated").length})`,
                },
                {
                  id: "contacted",
                  label: `تم التواصل (${leads.filter((l) => l.status === "contacted").length})`,
                },
                {
                  id: "accepted",
                  label: `مقبول ومفعل (${leads.filter((l) => l.status === "accepted" || l.status === "converted").length})`,
                },
                {
                  id: "declined",
                  label: `مؤرشف (${leads.filter((l) => l.status === "declined").length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  statusFilter === f.id
                    ? "bg-primary text-on-primary"
                    : "bg-canvas-alabaster border border-outline-variant text-on-surface-variant hover:border-primary/40"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredLeads.length === 0 ? (
            <div className="rounded-2xl bg-canvas-alabaster border border-dashed border-outline-variant p-6 text-center text-xs text-on-surface-variant font-semibold">
              لا توجد طلبات ضمن هذه الفئة.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredLeads.map((lead) => {
                const meta = STATUS_META[lead.status] || {
                  labelAr: lead.status,
                  badgeCls: "bg-surface-container text-on-surface-variant border border-outline-variant",
                };
                const busy = updatingId === lead.id;
                return (
                  <div
                    key={lead.id}
                    className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-black text-sm text-on-surface truncate">
                          {lead.memberNameAr}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-variant mt-0.5">
                          {lead.phone && (
                            <span dir="ltr" className="font-mono font-bold text-primary">
                              {lead.phone}
                            </span>
                          )}
                          {lead.memberCode && (
                            <span className="font-mono px-1.5 py-0.5 rounded bg-surface-card border border-outline-variant text-[10px]">
                              {lead.memberCode}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${meta.badgeCls}`}>
                        {meta.labelAr}
                      </span>
                    </div>

                    {(lead.packageNameAr || lead.notes || lead.estimatedTotalEgp) && (
                      <div className="rounded-xl bg-surface-card border border-outline-variant p-2.5 text-xs text-on-surface-variant flex flex-col gap-1">
                        {lead.packageNameAr && (
                          <div className="font-bold text-on-surface">
                            البرنامج / الباقة: {lead.packageNameAr}
                            {lead.estimatedTotalEgp ? ` (${lead.estimatedTotalEgp} ج.م)` : ""}
                          </div>
                        )}
                        {lead.notes && <p className="text-[11px] leading-relaxed">{lead.notes}</p>}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
                      <span className="text-[10px] text-on-surface-variant">
                        {new Date(lead.createdAt).toLocaleDateString("ar-EG")}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {lead.status !== "contacted" && lead.status !== "converted" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUpdateStatus(lead.id, "contacted")}
                            className="px-2.5 py-1 rounded-full bg-surface-card border border-outline-variant hover:border-primary/40 text-on-surface text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            تم التواصل
                          </button>
                        )}
                        {lead.status !== "accepted" && lead.status !== "converted" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUpdateStatus(lead.id, "accepted")}
                            className="px-2.5 py-1 rounded-full bg-primary hover:bg-tertiary text-on-primary text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            قبول ✓
                          </button>
                        )}
                        {onStartEnrollLead && lead.status !== "converted" && lead.status !== "declined" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onStartEnrollLead(lead)}
                            className="px-2.5 py-1 rounded-full bg-lime-tint text-primary border border-primary/25 text-[10px] font-bold cursor-pointer"
                          >
                            تفعيل باقة ←
                          </button>
                        )}
                        {lead.status !== "declined" && lead.status !== "converted" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUpdateStatus(lead.id, "declined")}
                            className="px-2 py-1 rounded-full text-on-surface-variant hover:text-status-danger text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            أرشفة
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
