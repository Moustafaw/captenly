"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { QrCodeBox } from "@/components/editorial/QrCodeBox";
import { buildCaptenlyQrUrl } from "@/lib/qrPayload";
import type { MinorAthleteProfile, PersonaAccount, SessionLedger } from "@/types/captenly";
import { useBackButtonDismiss } from "@/hooks/useBackButtonDismiss";

interface FullScreenQrModalProps {
  open: boolean;
  onClose: () => void;
  currentPersona: PersonaAccount;
  minorAthletes: MinorAthleteProfile[];
  ledgers: SessionLedger[];
  initialAthleteId?: string;
}

export function FullScreenQrModal({
  open,
  onClose,
  currentPersona,
  minorAthletes,
  ledgers,
  initialAthleteId,
}: FullScreenQrModalProps) {
  const [selectedId, setSelectedId] = useState<string>(initialAthleteId || currentPersona.id);
  const [copied, setCopied] = useState(false);

  useBackButtonDismiss(open, onClose, "fullscreen-qr-modal");

  useEffect(() => {
    if (open) {
      setSelectedId(initialAthleteId || currentPersona.id);
    }
  }, [open, initialAthleteId, currentPersona.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const swimmers = useMemo(() => {
    const list: Array<{
      id: string;
      nameAr: string;
      badgeAr: string;
      code: string;
    }> = [
      {
        id: currentPersona.id,
        nameAr: currentPersona.fullNameAr,
        badgeAr: "حسابي",
        code: currentPersona.memberCode || "",
      },
    ];
    for (const child of minorAthletes) {
      list.push({
        id: child.id,
        nameAr: child.fullNameAr,
        badgeAr: "ابن/ابنة",
        code: child.childMemberCode || child.id,
      });
    }
    return list;
  }, [currentPersona, minorAthletes]);

  const activeSwimmer =
    swimmers.find((s) => s.id === selectedId) || swimmers[0];

  const activeLedger = useMemo(() => {
    const matching = ledgers.filter(
      (l) =>
        l.athleteId === activeSwimmer.id ||
        (activeSwimmer.code && l.memberCode?.toUpperCase() === activeSwimmer.code.toUpperCase())
    );
    return (
      matching.find((l) => l.status === "active" || l.status === "renewal_due") ||
      matching[0] ||
      null
    );
  }, [ledgers, activeSwimmer]);

  if (!open) return null;

  const displayCode =
    activeLedger?.subscriptionCode ||
    activeSwimmer.code ||
    activeLedger?.ledgerCode ||
    "";
  const qrPayload = activeLedger?.subscriptionCode
    ? buildCaptenlyQrUrl("subscription", activeLedger.subscriptionCode)
    : buildCaptenlyQrUrl("member", activeSwimmer.code || displayCode || "CAPTENLY");

  const remaining = activeLedger
    ? Math.max(0, activeLedger.totalSessions - activeLedger.completedSessions)
    : 0;
  const isExpired = Boolean(
    activeLedger && (remaining === 0 || activeLedger.status === "completed")
  );

  const handleCopy = () => {
    if (!displayCode || typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(displayCode).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fullscreen-qr-title"
      dir="rtl"
      className="fixed inset-0 z-[110] bg-dark-slate/95 backdrop-blur-md text-on-primary flex flex-col overflow-y-auto p-4 lg:p-8"
    >
      {/* Top Bar */}
      <div className="max-w-[920px] w-full mx-auto flex items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center">
            <Icon name="qr_code_2" className="text-[22px]" />
          </span>
          <div>
            <p className="font-card-title-sm text-on-primary">بطاقة المرور الرقمية (أوفلاين ✓)</p>
            <p className="font-micro-caption text-on-primary/70">
              كود جاهز للمسح عند بوابة المسبح حتى بدون إنترنت
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق شاشة الـ QR"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-card/10 hover:bg-surface-card/20 text-on-primary font-badge-label transition-colors"
        >
          <Icon name="close" className="text-[18px]" />
          <span>إغلاق</span>
        </button>
      </div>

      {/* Main Centered QR Card */}
      <div className="max-w-[920px] w-full mx-auto flex-1 flex flex-col items-center justify-center gap-5 py-2">
        {swimmers.length > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2 bg-surface-card/10 p-1.5 rounded-full">
            {swimmers.map((s) => {
              const active = s.id === activeSwimmer.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`px-4 py-2 rounded-full font-badge-label text-xs transition-colors ${
                    active
                      ? "bg-primary text-on-primary shadow-sm"
                      : "text-on-primary/80 hover:text-on-primary"
                  }`}
                >
                  {s.nameAr} ({s.badgeAr})
                </button>
              );
            })}
          </div>
        )}

        <section className="w-full max-w-md bg-surface-card text-on-surface rounded-2xl p-6 lg:p-8 flex flex-col items-center gap-4 shadow-floating">
          <div className="text-center flex flex-col gap-1">
            <h2 id="fullscreen-qr-title" className="font-section-title text-on-surface">
              {activeSwimmer.nameAr}
            </h2>
            {activeLedger ? (
              <p className="font-body-compact text-on-surface-variant">
                {activeLedger.facilityNameAr || activeLedger.coachNameAr} · {activeLedger.packageTitleAr}
              </p>
            ) : (
              <p className="font-body-compact text-on-surface-variant">
                لا يوجد دفتر حصص نشط لهذا الملف بعد — شارك كود العضوية عند الاشتراك
              </p>
            )}
          </div>

          <div className="p-2 rounded-xl bg-surface-card border-2 border-outline-variant">
            <QrCodeBox value={qrPayload} size={220} />
          </div>

          {displayCode && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-lime-tint text-primary font-mono text-sm font-bold tabular-nums hover:bg-primary hover:text-on-primary transition-colors"
            >
              <span>{displayCode}</span>
              <Icon name={copied ? "check" : "content_copy"} className="text-[15px]" />
            </button>
          )}

          {activeLedger ? (
            isExpired ? (
              <div className="w-full p-3.5 rounded-lg bg-error-container text-on-error-container font-badge-label text-center">
                باقة {activeSwimmer.nameAr} منتهية (0 من {activeLedger.totalSessions} حصة). جدّدها من دفتر الحصص
              </div>
            ) : (
              <div className="w-full p-3.5 rounded-lg bg-lime-tint text-primary font-badge-label text-center">
                جاهز للمسح · متبقي {remaining} من {activeLedger.totalSessions} حصة
              </div>
            )
          ) : (
            <div className="w-full p-3.5 rounded-lg bg-surface-container-low text-on-surface-variant font-badge-label text-center border border-border-hairline">
              اعرض كود العضوية للمنشأة أو الكابتن لربط أول باقة حصص
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
