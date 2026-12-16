"use client";

import React, { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import type {
  CoachCvCertification,
  CoachCvExperience,
  CoachCvExtractedData,
  CoachCvRecord,
} from "@/types/jobsAndCv";

type CvViewMode = "overview" | "upload" | "review";

const EMPTY_EXTRACTED: CoachCvExtractedData = {
  fullNameAr: "",
  titleAr: "",
  yearsExperience: 0,
  geographicScopeAr: "",
  languagesAr: ["العربية"],
  bioAr: "",
  experiences: [],
  certifications: [],
  skillsAr: [],
  missingFieldsAr: [],
};

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CoachCvManager({
  onFeedback,
}: {
  onFeedback?: (msg: { ok: boolean; msg: string }) => void;
}) {
  const [view, setView] = useState<CvViewMode>("overview");
  const [loading, setLoading] = useState(true);
  const [cv, setCv] = useState<CoachCvRecord | null>(null);
  const [draft, setDraft] = useState<CoachCvExtractedData>(EMPTY_EXTRACTED);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [localMsg, setLocalMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [skillInput, setSkillInput] = useState("");
  const [langInput, setLangInput] = useState("");

  const notify = (res: { ok: boolean; msg: string }) => {
    setLocalMsg(res);
    onFeedback?.(res);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/supabase/coach-cv", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (active && data?.ok && data.cv) {
          setCv(data.cv as CoachCvRecord);
          setDraft(data.cv.extractedData as CoachCvExtractedData);
        }
      } catch {
        // ignore network errors
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCvFileSelected = async (file: File | null) => {
    if (!file || busy) return;
    if (file.size > 5 * 1024 * 1024) {
      notify({ ok: false, msg: "حجم الملف يتجاوز الحد الأقصى المسموح (5 ميجابايت)." });
      return;
    }
    setBusy(true);
    setLocalMsg(null);
    setUploadProgress(30);
    try {
      const form = new FormData();
      form.append("file", file);
      setUploadProgress(65);
      const res = await fetch("/api/supabase/coach-cv", {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.cv) {
        notify({
          ok: false,
          msg: data?.messageAr || "تعذر قراءة ملف السيرة الذاتية — تأكد من صيغة الملف (PDF أو DOCX أو DOC).",
        });
        setUploadProgress(0);
        return;
      }
      setUploadProgress(100);
      const saved = data.cv as CoachCvRecord;
      setCv(saved);
      setDraft(saved.extractedData);
      notify({
        ok: true,
        msg: "تم رفع السيرة الذاتية واستخراج البيانات بنجاح — راجعها ثم أكّد الحفظ.",
      });
      setView("review");
    } catch {
      notify({ ok: false, msg: "تعذر رفع الملف حالياً، حاول مرة أخرى." });
      setUploadProgress(0);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReviewed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setLocalMsg(null);
    try {
      const res = await fetch("/api/supabase/coach-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_reviewed", extractedData: draft }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.cv) {
        notify({ ok: false, msg: data?.messageAr || "تعذر حفظ البيانات المستخرجة." });
        return;
      }
      const saved = data.cv as CoachCvRecord;
      setCv(saved);
      setDraft(saved.extractedData);
      notify({ ok: true, msg: data.messageAr || "تم اعتماد وحفظ السيرة الذاتية ✓" });
      setView("overview");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCv = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/supabase/coach-cv", { method: "DELETE" });
      if (res.ok) {
        setCv(null);
        setDraft(EMPTY_EXTRACTED);
        setView("overview");
        notify({ ok: true, msg: "تم حذف السيرة الذاتية من حسابك." });
      }
    } finally {
      setBusy(false);
    }
  };

  const addExperience = () => {
    const nextExp: CoachCvExperience = {
      id: `exp-${Date.now()}`,
      roleTitleAr: "",
      entityNameAr: "",
      periodAr: "",
      isCurrent: false,
    };
    setDraft((prev) => ({ ...prev, experiences: [...prev.experiences, nextExp] }));
  };

  const addCertification = () => {
    const nextCert: CoachCvCertification = {
      id: `cert-${Date.now()}`,
      titleAr: "",
      issuerAr: "",
      year: "",
    };
    setDraft((prev) => ({ ...prev, certifications: [...prev.certifications, nextCert] }));
  };

  if (loading) {
    return (
      <section className="bg-surface-card rounded-3xl p-6 shadow-sm border border-outline-variant text-xs text-on-surface-variant">
        جاري تحميل بيانات السيرة الذاتية...
      </section>
    );
  }

  return (
    <section className="bg-surface-card rounded-3xl p-5 md:p-6 shadow-sm border border-outline-variant flex flex-col gap-5">
      {/* Header + Sub-View Step Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-outline-variant">
        <div>
          <h2 className="font-black text-base md:text-lg text-on-surface flex items-center gap-2">
            <Icon name="description" className="text-primary text-[20px]" />
            <span>السيرة الذاتية والخبرات المهنية (CV)</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            ارفع سيرتك الذاتية لاستخراج الخبرات والشهادات تلقائياً والتقديم السريع على وظائف كابتنلي.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-canvas-alabaster p-1 rounded-full border border-outline-variant">
          {(
            [
              { id: "overview" as const, label: "عرض ملفي" },
              { id: "upload" as const, label: cv?.fileName ? "تحديث الـ CV" : "رفع CV" },
              { id: "review" as const, label: "مراجعة البيانات" },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                view === item.id
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-variant hover:text-primary"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {localMsg && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-bold border ${
            localMsg.ok
              ? "bg-lime-tint/70 border-primary/25 text-on-surface"
              : "bg-error-container border-error/25 text-on-error-container"
          }`}
        >
          {localMsg.msg}
        </div>
      )}

      {/* C05: CV Overview & Profile Summary */}
      {view === "overview" && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-lime-tint text-primary flex items-center justify-center shrink-0">
                <Icon name="upload_file" className="text-[22px]" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-on-surface">
                    {cv?.fileName || "لم يتم رفع ملف سيرة ذاتية بعد"}
                  </span>
                  {cv?.reviewConfirmed && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-status-success border border-emerald-200 text-[10px] font-extrabold">
                      معتمدة للتقديم ✓
                    </span>
                  )}
                  {cv && !cv.reviewConfirmed && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-status-warning border border-amber-200 text-[10px] font-extrabold">
                      بانتظار المراجعة
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  {cv?.fileName
                    ? `${formatBytes(cv.fileSizeBytes)} • آخر تحديث: ${new Date(cv.updatedAt).toLocaleDateString("ar-EG")}`
                    : "ارفع ملف PDF أو DOC أو DOCX بحد أقصى 5 ميجابايت."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {cv?.fileName && (
                <a
                  href="/api/supabase/coach-cv/download?scope=self"
                  className="px-3.5 py-2 rounded-full bg-surface-card border border-outline-variant text-xs font-bold text-on-surface hover:border-primary/40"
                >
                  تنزيل الملف
                </a>
              )}
              <button
                type="button"
                onClick={() => setView("upload")}
                className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold hover:bg-tertiary cursor-pointer"
              >
                {cv?.fileName ? "استبدال السيرة" : "رفع السيرة الآن"}
              </button>
              {cv && (
                <>
                  <button
                    type="button"
                    onClick={() => setView("review")}
                    className="px-3.5 py-2 rounded-full bg-lime-tint text-primary text-xs font-bold cursor-pointer"
                  >
                    مراجعة البيانات
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteCv}
                    disabled={busy}
                    className="px-3 py-2 rounded-full bg-error-container/60 text-status-danger text-xs font-bold cursor-pointer"
                  >
                    حذف
                  </button>
                </>
              )}
            </div>
          </div>

          {cv ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5">
                <h3 className="font-bold text-xs text-primary">الملخص المهني والبيانات الأساسية</h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-on-surface-variant">المسمى: </span>
                    <strong className="text-on-surface">{cv.extractedData.titleAr || "غير محدد"}</strong>
                  </div>
                  <div>
                    <span className="text-on-surface-variant">سنوات الخبرة: </span>
                    <strong className="text-on-surface">
                      {cv.extractedData.yearsExperience > 0 ? `${cv.extractedData.yearsExperience} سنوات` : "غير محدد"}
                    </strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-on-surface-variant">النطاق الجغرافي: </span>
                    <strong className="text-on-surface">{cv.extractedData.geographicScopeAr || "غير محدد"}</strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-on-surface-variant">اللغات: </span>
                    <strong className="text-on-surface">{cv.extractedData.languagesAr.join("، ")}</strong>
                  </div>
                </div>
                {cv.extractedData.bioAr && (
                  <p className="text-xs text-on-surface-variant leading-relaxed pt-2 border-t border-outline-variant">
                    {cv.extractedData.bioAr}
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5">
                <h3 className="font-bold text-xs text-primary">
                  الخبرات والشهادات ({cv.extractedData.experiences.length} خبرات • {cv.extractedData.certifications.length} شهادات)
                </h3>
                {cv.extractedData.experiences.length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {cv.extractedData.experiences.map((exp) => (
                      <li key={exp.id} className="flex items-center justify-between gap-2 bg-surface-card rounded-xl px-3 py-2 border border-outline-variant">
                        <span className="font-bold text-on-surface truncate">
                          {exp.roleTitleAr ? `${exp.roleTitleAr} — ` : ""}
                          {exp.entityNameAr}
                        </span>
                        <span className="text-[11px] text-on-surface-variant shrink-0">{exp.periodAr}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-on-surface-variant">لم تُضف أماكن عمل سابقة بعد.</p>
                )}

                {cv.extractedData.skillsAr.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {cv.extractedData.skillsAr.map((sk) => (
                      <span
                        key={sk}
                        className="px-2.5 py-1 rounded-full bg-lime-tint text-primary text-[11px] font-bold"
                      >
                        {sk}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-outline-variant p-6 text-center text-xs text-on-surface-variant space-y-2">
              <p>لم تقم بإضافة سيرتك الذاتية بعد. ارفع ملف CV أو أدخل خبراتك يدوياً من تبويب «مراجعة البيانات».</p>
            </div>
          )}
        </div>
      )}

      {/* C06: Upload CV Step (PDF / DOC / DOCX, max 5MB, local parser) */}
      {view === "upload" && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between text-xs font-bold text-primary">
            <span>الخطوة 1 من 2: رفع ملف السيرة الذاتية</span>
            <span className="text-on-surface-variant">PDF / DOC / DOCX — حد أقصى 5 ميجابايت</span>
          </div>

          <label className="rounded-2xl border-2 border-dashed border-primary/40 bg-canvas-alabaster hover:bg-lime-tint/30 p-8 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer transition-colors">
            <input
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              disabled={busy}
              onChange={(e) => handleCvFileSelected(e.target.files?.[0] || null)}
            />
            <div className="w-12 h-12 rounded-full bg-lime-tint text-primary flex items-center justify-center">
              <Icon name="cloud_upload" className="text-[26px]" />
            </div>
            <div className="font-bold text-sm text-on-surface">
              {busy ? "جاري فحص الملف واستخراج البيانات..." : "اضغط لاختيار ملف السيرة الذاتية من جهازك"}
            </div>
            <p className="text-xs text-on-surface-variant max-w-md">
              يُحفظ ملفك بخصوصية تامة ولا يظهر إلا عند التقديم المباشر على الوظائف التي تختارها.
            </p>
          </label>

          {uploadProgress > 0 && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-bold text-on-surface-variant">
                <span>تقدم الرفع والتحليل المحلي</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setView("overview")}
              className="px-4 py-2 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold text-on-surface"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => setView("review")}
              className="px-4 py-2 rounded-full bg-lime-tint text-primary text-xs font-bold"
            >
              إدخال أو مراجعة البيانات يدوياً ←
            </button>
          </div>
        </div>
      )}

      {/* C07: Review & Edit Extracted CV Data */}
      {view === "review" && (
        <form onSubmit={handleSaveReviewed} className="flex flex-col gap-4">
          <div className="flex items-center justify-between text-xs font-bold text-primary">
            <span>الخطوة 2 من 2: مراجعة وتأكيد البيانات المستخرجة</span>
            <button
              type="button"
              onClick={() => setView("upload")}
              className="text-on-surface-variant hover:text-primary underline cursor-pointer"
            >
              إعادة رفع السيرة الذاتية
            </button>
          </div>

          {draft.missingFieldsAr.length > 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
              <Icon name="warning" className="text-status-warning text-[18px] shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold">حقول يُفضّل استكمالها قبل الحفظ:</div>
                <p className="mt-0.5">{draft.missingFieldsAr.join(" • ")}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-on-surface-variant">الاسم الكامل</label>
              <input
                value={draft.fullNameAr}
                onChange={(e) => setDraft({ ...draft, fullNameAr: e.target.value })}
                placeholder="الاسم الثلاثي للكابتن"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs border border-outline-variant outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-on-surface-variant">المسمى المهني</label>
              <input
                value={draft.titleAr}
                onChange={(e) => setDraft({ ...draft, titleAr: e.target.value })}
                placeholder="مثال: مدرب سباحة تأسيس وفرق"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs border border-outline-variant outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-on-surface-variant">سنوات الخبرة</label>
              <input
                type="number"
                min={0}
                max={50}
                value={draft.yearsExperience}
                onChange={(e) => setDraft({ ...draft, yearsExperience: Number(e.target.value) || 0 })}
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs border border-outline-variant outline-none focus:border-primary"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-bold text-on-surface-variant">النطاق الجغرافي للعمل</label>
              <input
                value={draft.geographicScopeAr}
                onChange={(e) => setDraft({ ...draft, geographicScopeAr: e.target.value })}
                placeholder="مثال: القاهرة الجديدة، مدينة نصر"
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs border border-outline-variant outline-none focus:border-primary"
              />
            </div>
            <div className="md:col-span-2 flex flex-col gap-1">
              <label className="text-[11px] font-bold text-on-surface-variant">الملخص المهني</label>
              <textarea
                rows={3}
                value={draft.bioAr}
                onChange={(e) => setDraft({ ...draft, bioAr: e.target.value })}
                placeholder="ملخص خبراتك وتخصصك التدريبي..."
                className="rounded-xl bg-canvas-alabaster px-3.5 py-2.5 text-xs border border-outline-variant outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Work Experiences */}
          <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-on-surface">أماكن العمل والخبرات</h4>
              <button
                type="button"
                onClick={addExperience}
                className="px-3 py-1 rounded-full bg-lime-tint text-primary text-[11px] font-bold cursor-pointer"
              >
                + إضافة خبرة
              </button>
            </div>
            {draft.experiences.map((exp, idx) => (
              <div key={exp.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center bg-surface-card p-2.5 rounded-xl border border-outline-variant">
                <input
                  value={exp.roleTitleAr}
                  onChange={(e) => {
                    const next = [...draft.experiences];
                    next[idx] = { ...exp, roleTitleAr: e.target.value };
                    setDraft({ ...draft, experiences: next });
                  }}
                  placeholder="الدور (مثال: مدرب سباحة)"
                  className="rounded-lg bg-canvas-alabaster px-3 py-2 text-xs border border-outline-variant outline-none"
                />
                <input
                  value={exp.entityNameAr}
                  onChange={(e) => {
                    const next = [...draft.experiences];
                    next[idx] = { ...exp, entityNameAr: e.target.value };
                    setDraft({ ...draft, experiences: next });
                  }}
                  placeholder="اسم النادي أو الأكاديمية"
                  className="rounded-lg bg-canvas-alabaster px-3 py-2 text-xs border border-outline-variant outline-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    value={exp.periodAr}
                    onChange={(e) => {
                      const next = [...draft.experiences];
                      next[idx] = { ...exp, periodAr: e.target.value };
                      setDraft({ ...draft, experiences: next });
                    }}
                    placeholder="الفترة (مثال: 2021 – الآن)"
                    className="flex-1 rounded-lg bg-canvas-alabaster px-3 py-2 text-xs border border-outline-variant outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        experiences: draft.experiences.filter((x) => x.id !== exp.id),
                      })
                    }
                    className="text-status-danger text-xs font-bold px-2 cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Certifications */}
          <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-on-surface">الشهادات والاعتمادات</h4>
              <button
                type="button"
                onClick={addCertification}
                className="px-3 py-1 rounded-full bg-lime-tint text-primary text-[11px] font-bold cursor-pointer"
              >
                + إضافة شهادة
              </button>
            </div>
            {draft.certifications.map((cert, idx) => (
              <div key={cert.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center bg-surface-card p-2.5 rounded-xl border border-outline-variant">
                <input
                  value={cert.titleAr}
                  onChange={(e) => {
                    const next = [...draft.certifications];
                    next[idx] = { ...cert, titleAr: e.target.value };
                    setDraft({ ...draft, certifications: next });
                  }}
                  placeholder="اسم الشهادة"
                  className="rounded-lg bg-canvas-alabaster px-3 py-2 text-xs border border-outline-variant outline-none"
                />
                <input
                  value={cert.issuerAr || ""}
                  onChange={(e) => {
                    const next = [...draft.certifications];
                    next[idx] = { ...cert, issuerAr: e.target.value };
                    setDraft({ ...draft, certifications: next });
                  }}
                  placeholder="الجهة المانحة"
                  className="rounded-lg bg-canvas-alabaster px-3 py-2 text-xs border border-outline-variant outline-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    value={cert.year || ""}
                    onChange={(e) => {
                      const next = [...draft.certifications];
                      next[idx] = { ...cert, year: e.target.value, missingDetails: !e.target.value };
                      setDraft({ ...draft, certifications: next });
                    }}
                    placeholder="سنة الحصول (مثال: 2023)"
                    className="flex-1 rounded-lg bg-canvas-alabaster px-3 py-2 text-xs border border-outline-variant outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        certifications: draft.certifications.filter((x) => x.id !== cert.id),
                      })
                    }
                    className="text-status-danger text-xs font-bold px-2 cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Skills & Languages */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-on-surface">المهارات التدريبية</div>
              <div className="flex flex-wrap gap-1.5">
                {draft.skillsAr.map((sk) => (
                  <span key={sk} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-lime-tint text-primary text-[11px] font-bold">
                    <span>{sk}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, skillsAr: draft.skillsAr.filter((x) => x !== sk) })
                      }
                      className="text-status-danger font-black cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  placeholder="أضف مهارة..."
                  className="flex-1 rounded-lg bg-surface-card px-3 py-1.5 text-xs border border-outline-variant outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = skillInput.trim();
                    if (!clean || draft.skillsAr.includes(clean)) return;
                    setDraft({ ...draft, skillsAr: [...draft.skillsAr, clean] });
                    setSkillInput("");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold cursor-pointer"
                >
                  إضافة
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-canvas-alabaster border border-outline-variant p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-on-surface">اللغات</div>
              <div className="flex flex-wrap gap-1.5">
                {draft.languagesAr.map((lang) => (
                  <span key={lang} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-card border border-outline-variant text-on-surface text-[11px] font-bold">
                    <span>{lang}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ ...draft, languagesAr: draft.languagesAr.filter((x) => x !== lang) })
                      }
                      className="text-status-danger font-black cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={langInput}
                  onChange={(e) => setLangInput(e.target.value)}
                  placeholder="أضف لغة..."
                  className="flex-1 rounded-lg bg-surface-card px-3 py-1.5 text-xs border border-outline-variant outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = langInput.trim();
                    if (!clean || draft.languagesAr.includes(clean)) return;
                    setDraft({ ...draft, languagesAr: [...draft.languagesAr, clean] });
                    setLangInput("");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold cursor-pointer"
                >
                  إضافة
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setView("overview")}
              className="px-4 py-2.5 rounded-full bg-canvas-alabaster border border-outline-variant text-xs font-bold text-on-surface"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {busy ? "جاري الحفظ..." : "تأكيد وحفظ البيانات في ملفي ✓"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
