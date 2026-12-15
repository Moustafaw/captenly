"use client";

import React, { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { ScreenErrorBanner } from "@/components/editorial/ScreenStatePrimitives";
import { useBackButtonDismiss } from "@/hooks/useBackButtonDismiss";

export interface JoinRequestModalProps {
  open: boolean;
  onClose: () => void;
  targetType: "facility" | "coach";
  targetId: string;
  targetNameAr: string;
  whatsappNumber?: string;
  defaultPackageNameAr?: string;
  estimatedTotalEgp?: number;
  defaultSpecialtyAr?: string;
}

export function JoinRequestModal({
  open,
  onClose,
  targetType,
  targetId,
  targetNameAr,
  whatsappNumber,
  defaultPackageNameAr,
  estimatedTotalEgp,
  defaultSpecialtyAr,
}: JoinRequestModalProps) {
  const {
    isAuthenticated,
    currentPersona,
    minorAthletes,
    openAuthGateModal,
    createStructuredWhatsappLead,
  } = useCaptenly();

  const [memberNameAr, setMemberNameAr] = useState("");
  const [phone, setPhone] = useState("");
  const [packageNameAr, setPackageNameAr] = useState("");
  const [selectedChildId, setSelectedChildId] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorAr, setErrorAr] = useState<string | null>(null);
  const [sentResult, setSentResult] = useState<{ referralCode?: string; whatsappUrl?: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setMemberNameAr(isAuthenticated ? currentPersona.fullNameAr || "" : "");
    setPhone(isAuthenticated ? currentPersona.phone || "" : "");
    setPackageNameAr(defaultPackageNameAr || defaultSpecialtyAr || "");
    setSelectedChildId("");
    setNotes("");
    setErrorAr(null);
    setSentResult(null);
  }, [open, isAuthenticated, currentPersona.fullNameAr, currentPersona.phone, defaultPackageNameAr, defaultSpecialtyAr]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useBackButtonDismiss(open, onClose, "join-request-modal");

  if (!open) return null;

  const selectedChild = minorAthletes.find((m) => m.id === selectedChildId);

  const submitRequest = async () => {
    const cleanName = memberNameAr.trim();
    const cleanPhone = phone.trim();
    if (!cleanName || !cleanPhone) {
      setErrorAr("يرجى إدخال الاسم الكامل ورقم الموبايل لإرسال طلب الانضمام.");
      return;
    }

    setSubmitting(true);
    setErrorAr(null);

    const combinedNotes = [
      selectedChild ? `للمتدرب القاصر: ${selectedChild.fullNameAr} (${selectedChild.age} سنوات)` : "",
      notes.trim(),
    ]
      .filter(Boolean)
      .join(" — ");

    try {
      const res = await fetch("/api/supabase/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId: targetId,
          facilityNameAr: targetNameAr,
          memberCode: currentPersona.memberCode,
          memberNameAr: cleanName,
          phone: cleanPhone,
          packageNameAr: packageNameAr.trim() || defaultSpecialtyAr || "طلب انضمام",
          estimatedTotalEgp: typeof estimatedTotalEgp === "number" && estimatedTotalEgp > 0 ? estimatedTotalEgp : null,
          status: "pending",
          notes: combinedNotes || null,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.persisted) {
        setErrorAr("تعذر حفظ طلب الانضمام في الخادم حالياً. يرجى المحاولة مرة أخرى.");
        return;
      }

      const waLead = whatsappNumber
        ? createStructuredWhatsappLead({
            targetType,
            targetId,
            targetNameAr,
            whatsappNumber,
            inquirerNameAr: cleanName,
            inquirerPhone: cleanPhone,
            athleteAge: selectedChild?.age || 18,
            requestedSpecialtyAr: packageNameAr.trim() || defaultSpecialtyAr || "انضمام وتدريب",
            preferredScheduleAr: combinedNotes || "بالتنسيق المباشر",
          })
        : null;

      setSentResult({
        referralCode: waLead?.referralCode,
        whatsappUrl: waLead?.whatsappUrl || undefined,
      });
    } catch {
      setErrorAr("تعذر الاتصال بالخادم لإرسال الطلب. تحقق من الإنترنت وحاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitRequest();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-request-modal-title"
      className="fixed inset-0 z-50 bg-dark-slate/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="bg-surface-card border border-border-hairline rounded-2xl shadow-floating max-w-lg w-full p-5 lg:p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-hairline">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-lime-tint text-primary flex items-center justify-center shrink-0">
              <Icon name="person_add" className="text-[22px]" />
            </div>
            <div className="min-w-0">
              <h2
                id="join-request-modal-title"
                className="font-card-title text-dark-slate truncate"
              >
                إرسال طلب انضمام مباشر
              </h2>
              <p className="text-micro-caption text-text-muted truncate">
                {targetType === "coach" ? "للكابتن:" : "إلى:"} {targetNameAr}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="إغلاق نافذة طلب الانضمام"
            className="w-8 h-8 rounded-full bg-surface-snow hover:bg-surface-container text-text-muted flex items-center justify-center shrink-0 transition-colors"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        {!isAuthenticated ? (
          <div className="py-4 flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-lime-tint text-primary flex items-center justify-center">
              <Icon name="lock" className="text-[24px]" />
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="font-card-title-sm text-dark-slate">
                سجّل دخولك أولاً لإرسال طلب انضمام رسمي
              </h3>
              <p className="text-body-compact text-text-muted leading-relaxed max-w-sm">
                ربط الطلب بحسابك وكود عضويتك يسمح لإدارة {targetNameAr} بمتابعة طلبك وتفعيل دفتر الحصص بدون وسطاء.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openAuthGateModal(`إرسال طلب انضمام إلى ${targetNameAr}`);
                }}
                className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors"
              >
                تسجيل الدخول أو إنشاء حساب
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-full bg-surface-snow border border-border-hairline text-dark-slate text-xs font-bold"
              >
                إلغاء
              </button>
            </div>
          </div>
        ) : sentResult ? (
          <div className="py-3 flex flex-col gap-4">
            <div className="rounded-xl bg-lime-tint border border-primary/20 p-4 flex items-start gap-3">
              <Icon name="check_circle" className="text-[22px] text-primary shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1">
                <h3 className="font-card-title-sm text-dark-slate">
                  تم إرسال طلب الانضمام بنجاح إلى {targetNameAr}
                </h3>
                <p className="text-micro-caption text-text-muted leading-relaxed">
                  ظهر الطلب الآن في سجل طلبات الانضمام الخاص بإدارة {targetNameAr} مرفقاً بكود عضويتك{" "}
                  <span className="font-mono font-bold text-primary">
                    {currentPersona.memberCode}
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {sentResult.whatsappUrl && (
                <a
                  href={sentResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 rounded-full bg-action-whatsapp hover:opacity-90 text-on-primary text-xs font-bold inline-flex items-center gap-1.5 transition-opacity"
                >
                  <Icon name="chat" className="text-[16px]" />
                  <span>متابعة عبر واتساب الآن</span>
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-full bg-dark-slate text-electric-volt text-xs font-bold hover:bg-deep-carbon transition-colors"
              >
                إغلاق
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            {errorAr && (
              <ScreenErrorBanner
                messageAr={errorAr}
                onRetry={() => {
                  void submitRequest();
                }}
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-micro-caption font-bold text-dark-slate">
                  الاسم الكامل *
                </span>
                <input
                  required
                  value={memberNameAr}
                  onChange={(e) => setMemberNameAr(e.target.value)}
                  placeholder="أدخل اسمك الكامل"
                  className="rounded-xl bg-surface-snow border border-border-hairline px-3.5 py-2.5 text-xs text-dark-slate outline-none focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-micro-caption font-bold text-dark-slate">
                  رقم الموبايل للتواصل *
                </span>
                <input
                  required
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="rounded-xl bg-surface-snow border border-border-hairline px-3.5 py-2.5 text-xs text-dark-slate text-right outline-none focus:border-primary"
                />
              </label>
            </div>

            {minorAthletes.length > 0 && (
              <label className="flex flex-col gap-1">
                <span className="text-micro-caption font-bold text-dark-slate">
                  المتدرب (اختياري)
                </span>
                <select
                  value={selectedChildId}
                  onChange={(e) => setSelectedChildId(e.target.value)}
                  className="rounded-xl bg-surface-snow border border-border-hairline px-3.5 py-2.5 text-xs text-dark-slate outline-none focus:border-primary"
                >
                  <option value="">لنفسي شخصياً ({currentPersona.fullNameAr})</option>
                  {minorAthletes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullNameAr} ({m.age} سنوات)
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-micro-caption font-bold text-dark-slate">
                الباقة أو التخصص المطلوب
              </span>
              <input
                value={packageNameAr}
                onChange={(e) => setPackageNameAr(e.target.value)}
                placeholder="مثال: اشتراك شهري أو تأسيس سباحة"
                className="rounded-xl bg-surface-snow border border-border-hairline px-3.5 py-2.5 text-xs text-dark-slate outline-none focus:border-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-micro-caption font-bold text-dark-slate">
                ملاحظات والمواعيد المفضلة (اختياري)
              </span>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="اكتب الأيام المناسبة أو مستوى السباحة الحالي..."
                className="rounded-xl bg-surface-snow border border-border-hairline px-3.5 py-2.5 text-xs text-dark-slate outline-none focus:border-primary resize-none"
              />
            </label>

            <div className="rounded-xl bg-surface-snow border border-border-hairline px-3.5 py-2.5 flex items-center justify-between text-micro-caption text-text-muted">
              <span>كود عضويتك المرفق مع الطلب:</span>
              <span className="font-mono font-bold text-primary">
                {currentPersona.memberCode}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2.5 rounded-full bg-surface-snow border border-border-hairline text-dark-slate text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                <Icon name="send" className="text-[15px]" />
                <span>{submitting ? "جاري إرسال الطلب..." : "تأكيد وإرسال طلب الانضمام"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
