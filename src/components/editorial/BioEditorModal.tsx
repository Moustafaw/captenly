"use client";

import React, { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useBackButtonDismiss } from "@/hooks/useBackButtonDismiss";

export interface BioEditorModalProps {
  open: boolean;
  onClose: () => void;
  initialBio?: string;
  titleAr?: string;
  subtitleAr?: string;
  placeholderAr?: string;
  suggestionsAr?: string[];
  maxLength?: number;
  onSave: (bio: string) => { ok: boolean; messageAr?: string };
}

const DEFAULT_SUGGESTIONS_AR = [
  "سبّاح حرة وفراشة 50م • أسعى لتحسين رقمي إلى تحت 31 ثانية",
  "ولي أمر أتابع تدريبات أبنائي وحصص التأسيس والأمان المائي",
  "متدرب سباحة أسعى لإتقان النفس الجانبي ورفع اللياقة المائية",
];

export function BioEditorModal({
  open,
  onClose,
  initialBio = "",
  titleAr = "النبذة التعريفية",
  subtitleAr = "اكتب نبذة قصيرة تعبّر عنك وتظهر أعلى ملفك الشخصي",
  placeholderAr = "سبّاح حرة وفراشة 50م • أسعى لتحسين رقمي إلى تحت 31 ثانية",
  suggestionsAr = DEFAULT_SUGGESTIONS_AR,
  maxLength = 220,
  onSave,
}: BioEditorModalProps) {
  const [bio, setBio] = useState(initialBio);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useBackButtonDismiss(open, onClose, "bio-editor-modal");

  useEffect(() => {
    if (!open) return;
    setBio(initialBio || "");
    setErrorMsg(null);
  }, [open, initialBio]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = onSave(bio.trim());
    if (!res.ok) {
      setErrorMsg(res.messageAr || "تعذر حفظ النبذة التعريفية، يرجى مراجعة النص.");
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-on-surface/45 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bio-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-surface-card border border-outline-variant shadow-2xl p-5 sm:p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-lime-tint text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <Icon name="edit_note" className="text-[22px]" />
            </div>
            <div className="min-w-0">
              <h2 id="bio-modal-title" className="font-cairo font-extrabold text-base text-on-surface">
                {titleAr}
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                {subtitleAr}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="w-9 h-9 rounded-full bg-canvas-alabaster hover:bg-lime-tint text-on-surface-variant hover:text-primary flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl bg-error-container border border-error/25 px-3.5 py-2.5 text-xs font-bold text-on-error-container flex items-center justify-between gap-2"
            >
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-[11px] underline shrink-0"
              >
                إغلاق
              </button>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="bio-modal-textarea" className="text-xs font-bold text-on-surface">
                نص النبذة التعريفية
              </label>
              <span className="text-[11px] font-bold text-on-surface-variant tabular-nums">
                {bio.length} / {maxLength}
              </span>
            </div>
            <textarea
              id="bio-modal-textarea"
              rows={4}
              maxLength={maxLength}
              autoFocus
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={placeholderAr}
              className="w-full rounded-2xl bg-canvas-alabaster px-4 py-3 text-sm text-on-surface outline-none focus-visible:outline-none border border-outline-variant focus:border-primary focus:bg-surface-card transition-colors leading-relaxed resize-none"
            />
          </div>

          {suggestionsAr.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-on-surface-variant">
                اقتراحات سريعة (اضغط للتعبئة أو التعديل):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {suggestionsAr.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setBio(sample.slice(0, maxLength))}
                    className="text-right px-3 py-1.5 rounded-xl bg-canvas-alabaster hover:bg-lime-tint border border-outline-variant hover:border-primary/25 text-[11px] font-semibold text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-full bg-canvas-alabaster hover:bg-surface-container-low text-on-surface border border-outline-variant text-xs font-bold transition-colors cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary font-badge-label text-xs shadow-sm transition-colors cursor-pointer"
            >
              حفظ النبذة ✓
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
