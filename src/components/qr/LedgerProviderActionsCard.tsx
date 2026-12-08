"use client";

import React, { useState } from "react";
import { Icon } from "@/components/Icon";
import type { SessionLedger } from "@/types/captenly";

interface LedgerProviderActionsCardProps {
  ledger: SessionLedger;
  compact?: boolean;
  onSyncAfterUpdate: () => Promise<void>;
  onResult: (ok: boolean, messageAr: string) => void;
}

/**
 * M05: إجراءات الكابتن والمنشأة على دفتر الحصص (تجميد، تعويض حصة، ملاحظات تشغيلية).
 */
export function LedgerProviderActionsCard({
  ledger,
  compact = false,
  onSyncAfterUpdate,
  onResult,
}: LedgerProviderActionsCardProps) {
  const [freezeNote, setFreezeNote] = useState("");
  const [noteText, setNoteText] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const callPatch = async (payload: Record<string, unknown>, successFallbackAr: string, actionKey: string) => {
    if (busyAction) return;
    setBusyAction(actionKey);
    try {
      const res = await fetch("/api/supabase/session-ledgers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ledgerId: ledger.id, ...payload }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        messageAr?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        onResult(false, data?.messageAr || "تعذر تنفيذ العملية على الدفتر.");
        return false;
      }
      await onSyncAfterUpdate();
      onResult(true, successFallbackAr);
      return true;
    } catch {
      onResult(false, "تعذر الاتصال بالخادم لتحديث الدفتر.");
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const notes = Array.isArray(ledger.providerNotesAr) ? ledger.providerNotesAr : [];

  return (
    <div
      className={`bg-surface-card rounded-[20px] border border-outline-variant flex flex-col gap-3 ${
        compact ? "p-4" : "p-6 shadow-sm rounded-[24px]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Icon name="admin_panel_settings" className="text-[18px] text-primary" />
          <h3 className="font-card-title-sm text-dark-slate">إجراءات الإدارة على الدفتر</h3>
        </div>
        {typeof ledger.compensatedSessions === "number" && ledger.compensatedSessions > 0 && (
          <span className="px-2.5 py-0.5 rounded-full bg-lime-tint text-primary text-[10px] font-extrabold">
            حصص معوّضة: {ledger.compensatedSessions}
          </span>
        )}
      </div>

      {/* Freeze / Unfreeze */}
      <div className="rounded-2xl bg-canvas-alabaster border border-border-hairline p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-bold text-dark-slate">
            {ledger.isFrozen ? "الاشتراك مجمد حالياً" : "تجميد الاشتراك مؤقتاً"}
          </span>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              callPatch(
                {
                  action: "toggle_freeze",
                  isFrozen: !ledger.isFrozen,
                  frozenNoteAr: freezeNote.trim() || undefined,
                },
                ledger.isFrozen ? "تم فك تجميد الاشتراك بنجاح ✓" : "تم تجميد الاشتراك مؤقتاً ✓",
                "freeze"
              ).then((ok) => {
                if (ok) setFreezeNote("");
              })
            }
            className={`px-3.5 py-1.5 rounded-full text-[11px] font-black transition-colors cursor-pointer disabled:opacity-50 ${
              ledger.isFrozen
                ? "bg-primary hover:bg-tertiary text-on-primary"
                : "bg-amber-50 text-status-warning border border-amber-200 hover:bg-amber-100"
            }`}
          >
            {busyAction === "freeze"
              ? "جاري التنفيذ..."
              : ledger.isFrozen
                ? "فك التجميد وتنشيط الدفتر"
                : "تجميد الاشتراك"}
          </button>
        </div>

        {!ledger.isFrozen && (
          <input
            value={freezeNote}
            onChange={(e) => setFreezeNote(e.target.value)}
            placeholder="سبب التجميد (اختياري — مثال: إجازة سفر أو عذر صحي)"
            className="rounded-xl bg-surface-card px-3 py-1.5 text-xs outline-none border border-outline-variant focus:border-primary"
          />
        )}
      </div>

      {/* Compensate 1 session */}
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-canvas-alabaster border border-border-hairline p-3">
        <div>
          <div className="text-xs font-bold text-dark-slate">تعويض حصة (+1)</div>
          <div className="text-[11px] text-outline">
            يُعيد قيد حصة مخصومة إلى رصيد السباح في الحالات الاستثنائية.
          </div>
        </div>
        <button
          type="button"
          disabled={busyAction !== null || ledger.completedSessions <= 0}
          onClick={() =>
            callPatch(
              { action: "compensate_session" },
              "تم تعويض حصة وإعادتها إلى رصيد السباح بنجاح ✓",
              "compensate"
            )
          }
          className="px-3.5 py-1.5 rounded-full bg-lime-tint hover:bg-primary text-primary hover:text-on-primary border border-primary/20 text-[11px] font-black shrink-0 disabled:opacity-40 transition-colors cursor-pointer"
        >
          {busyAction === "compensate" ? "..." : "تعويض حصة (+1)"}
        </button>
      </div>

      {/* Add operational note */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!noteText.trim()) return;
          callPatch(
            { action: "add_note", textAr: noteText.trim() },
            "تم حفظ الملاحظة التشغيلية على الدفتر ✓",
            "note"
          ).then((ok) => {
            if (ok) setNoteText("");
          });
        }}
        className="flex gap-2"
      >
        <input
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="أضف ملاحظة تشغيلية داخلية على الدفتر..."
          className="flex-1 min-w-0 rounded-xl bg-canvas-alabaster px-3 py-2 text-xs outline-none border border-outline-variant focus:border-primary"
        />
        <button
          type="submit"
          disabled={busyAction !== null || !noteText.trim()}
          className="px-4 py-2 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-xs font-black shrink-0 disabled:opacity-50 transition-colors cursor-pointer"
        >
          حفظ الملاحظة
        </button>
      </form>

      {notes.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1 border-t border-border-hairline">
          <div className="text-[11px] font-extrabold text-on-surface-variant">
            سجل ملاحظات الإدارة ({notes.length})
          </div>
          {notes.slice(0, 5).map((n) => (
            <div
              key={n.id}
              className="rounded-xl bg-canvas-alabaster px-3 py-2 text-[11px] border border-border-hairline flex items-start justify-between gap-2"
            >
              <span className="text-dark-slate leading-relaxed">{n.textAr}</span>
              <span className="text-[10px] font-mono text-outline shrink-0">
                {n.createdAtIso ? n.createdAtIso.slice(0, 10) : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
