"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { useCaptenly } from "@/context/CaptenlyContext";
import { parseCaptenlyQr } from "@/lib/qrPayload";
import type { SessionLedger } from "@/types/captenly";
import { useBackButtonDismiss } from "@/hooks/useBackButtonDismiss";

interface QrCameraScannerModalProps {
  open: boolean;
  onClose: () => void;
  scopeFacilityId?: string;
  scopeCoachId?: string;
  onMemberDetectedForEnroll?: (payload: { memberCode: string; athleteNameAr?: string }) => void;
  onLedgerCheckedIn?: (ledgerId: string, messageAr: string) => void;
}

export function QrCameraScannerModal({
  open,
  onClose,
  scopeFacilityId,
  scopeCoachId,
  onMemberDetectedForEnroll,
  onLedgerCheckedIn,
}: QrCameraScannerModalProps) {
  const {
    currentPersona,
    activeStaffAssignment,
    sessionLedgers,
    checkInSession,
    checkInBySubscriptionCode,
    lookupRemoteLedgersOrProfile,
  } = useCaptenly();

  const effectiveFacilityId =
    scopeFacilityId ||
    activeStaffAssignment?.facilityId ||
    (currentPersona.role === "facility_manager" ? currentPersona.linkedFacilityId : undefined);
  const effectiveCoachId =
    scopeCoachId ||
    (currentPersona.role === "coach" ? currentPersona.linkedCoachId || currentPersona.id : undefined);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const busyHandlingRef = useRef(false);
  const jsQrRef = useRef<typeof import("jsqr")["default"] | null>(null);

  const loadJsQr = useCallback(async () => {
    if (jsQrRef.current) return jsQrRef.current;
    const mod = await import("jsqr");
    const fn = (mod.default ?? mod) as typeof import("jsqr")["default"];
    jsQrRef.current = fn;
    return fn;
  }, []);

  type ErrorCategory =
    | "generic"
    | "out_of_scope"
    | "unknown_code"
    | "expired"
    | "duplicate";

  const classifyError = (titleAr: string, detailAr?: string): ErrorCategory => {
    const combined = `${titleAr} ${detailAr || ""}`;
    if (/خارج نطاق|صلاحية|يتبع منشأة|غير مصرح/i.test(combined)) return "out_of_scope";
    if (/مكرر|مسجل بالفعل|قبل|ساعات|نافذة|متكرر/i.test(combined)) return "duplicate";
    if (/منتهي|منتهية|مكتمل|مكتملة|رصيد.*صفر/i.test(combined)) return "expired";
    if (/غير معروف|غير موجود|لم يتم العثور/i.test(combined)) return "unknown_code";
    return "generic";
  };

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [manualInput, setManualInput] = useState("");
  const [scanStatus, setScanStatus] = useState<{
    type: "idle" | "loading" | "success" | "needs_enroll" | "error";
    titleAr: string;
    detailAr?: string;
    errorCategory?: ErrorCategory;
    savedOffline?: boolean;
    matchedLedger?: SessionLedger;
    memberCode?: string;
    memberNameAr?: string;
  }>({ type: "idle", titleAr: "" });

  useBackButtonDismiss(open, onClose, "qr-camera-scanner-modal");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const handleDecodedPayload = useCallback(
    async (rawText: string) => {
      if (busyHandlingRef.current) return;
      busyHandlingRef.current = true;
      setScanStatus({ type: "loading", titleAr: "جاري التحقق ومزامنة البيانات..." });

      try {
        const parsed = parseCaptenlyQr(rawText);

        if (parsed.kind === "subscription_qr") {
          const res = checkInBySubscriptionCode(
            parsed.subscriptionCode,
            effectiveFacilityId,
            "تم المسح المباشر لكود الاشتراك بالـ QR",
            effectiveCoachId
          );
          if (res.ok && res.ledger) {
            stopCamera();
            setScanStatus({
              type: "success",
              titleAr: `تم خصم حصة للسباح ${res.ledger.athleteNameAr} ✓`,
              detailAr: res.messageAr,
              savedOffline: typeof navigator !== "undefined" && !navigator.onLine,
              matchedLedger: res.ledger,
            });
            onLedgerCheckedIn?.(res.ledger.id, res.messageAr);
          } else {
            const titleAr = "كود الاشتراك منتهي الصلاحية أو غير صالح";
            setScanStatus({
              type: "error",
              titleAr,
              detailAr: res.messageAr,
              errorCategory: classifyError(titleAr, res.messageAr),
            });
          }
          return;
        }

        if (parsed.kind === "ledger_qr") {
          let targetLedger = sessionLedgers.find(
            (l) => l.ledgerCode.toUpperCase() === parsed.ledgerCode
          );

          if (!targetLedger && parsed.ledgerCode) {
            const remote = await lookupRemoteLedgersOrProfile({
              ledgerCode: parsed.ledgerCode,
            });
            targetLedger = remote.ledgers[0];
          }

          if (!targetLedger) {
            setScanStatus({
              type: "error",
              titleAr: "دفتر الحصص غير موجود",
              detailAr: `لم يتم العثور على الدفتر ${parsed.ledgerCode} محلياً أو على الخادم.`,
              errorCategory: "unknown_code",
            });
            return;
          }

          if (
            (effectiveFacilityId && targetLedger.facilityId !== effectiveFacilityId) ||
            (!effectiveFacilityId &&
              effectiveCoachId &&
              targetLedger.coachId !== effectiveCoachId)
          ) {
            setScanStatus({
              type: "error",
              titleAr: "هذا الدفتر يتبع منشأة أو كابتن آخر",
              detailAr: `الدفتر (${targetLedger.facilityNameAr}) خارج نطاق منشأتك أو متدربيك.`,
              errorCategory: "out_of_scope",
            });
            return;
          }

          const res = checkInSession(
            targetLedger.id,
            parsed.pinCode || targetLedger.pinCode,
            "qr_scan",
            "تم المسح المباشر بكاميرا QR"
          );

          if (res.ok) {
            stopCamera();
            setScanStatus({
              type: "success",
              titleAr: `تم مسح باركود ${targetLedger.athleteNameAr} ✓`,
              detailAr: res.messageAr,
              savedOffline: typeof navigator !== "undefined" && !navigator.onLine,
              matchedLedger: targetLedger,
            });
            onLedgerCheckedIn?.(targetLedger.id, res.messageAr);
          } else {
            const titleAr = "تعذر خصم الحصة";
            setScanStatus({
              type: "error",
              titleAr,
              detailAr: res.messageAr,
              errorCategory: classifyError(titleAr, res.messageAr),
            });
          }
          return;
        }

        if (parsed.kind === "member_qr") {
          if (!effectiveFacilityId && !effectiveCoachId) {
            setScanStatus({
              type: "error",
              titleAr: "النطاق الوظيفي غير محدد",
              detailAr: "يلزم فتح الماسح من لوحة منشأة أو كابتن مرتبط للتحقق من أكواد العضوية.",
              errorCategory: "out_of_scope",
            });
            return;
          }
          const code = parsed.memberCode;
          const remote = await lookupRemoteLedgersOrProfile({ memberCode: code });
          const rawMatched = remote.ledgers.length > 0
            ? remote.ledgers
            : sessionLedgers.filter(
                (l) => (l.memberCode || "").toUpperCase() === code
              );
          const allMatched = rawMatched.filter((l) => {
            if (effectiveFacilityId) return l.facilityId === effectiveFacilityId;
            if (effectiveCoachId) return l.coachId === effectiveCoachId;
            return false;
          });
          const activeLedger = allMatched.find((l) => l.status !== "completed") || allMatched[0];

          if (activeLedger) {
            const res = checkInSession(
              activeLedger.id,
              activeLedger.pinCode,
              "qr_scan",
              "حضور بمسح كود العضوية QR"
            );
            if (res.ok) {
              stopCamera();
              setScanStatus({
                type: "success",
                titleAr: `حضور مؤكد: ${activeLedger.athleteNameAr}`,
                detailAr: res.messageAr,
                savedOffline: typeof navigator !== "undefined" && !navigator.onLine,
                matchedLedger: activeLedger,
              });
              onLedgerCheckedIn?.(activeLedger.id, res.messageAr);
              return;
            }
            const titleAr = "تعذر خصم الحصة";
            setScanStatus({
              type: "error",
              titleAr,
              detailAr: res.messageAr,
              errorCategory: classifyError(titleAr, res.messageAr),
            });
            return;
          }

          stopCamera();
          setScanStatus({
            type: "needs_enroll",
            titleAr: `تمت قراءة كود العضوية: ${code}`,
            detailAr: remote.profile?.fullNameAr
              ? `العضو: ${remote.profile.fullNameAr} (${remote.profile.city}) — لم تُفعّل له باقة بعد.`
              : "هذا السباح ليس لديه باقة نشطة بعد. يمكنك تفعيل باقة له مباشرة الآن.",
            memberCode: code,
            memberNameAr: remote.profile?.fullNameAr,
          });
          return;
        }

        setScanStatus({
          type: "error",
          titleAr: "كود QR غير معروف",
          detailAr: `القيمة المقروءة (${parsed.raw}) لا تخص كابتنلي.`,
          errorCategory: "unknown_code",
        });
      } finally {
        setTimeout(() => {
          busyHandlingRef.current = false;
        }, 700);
      }
    },
    [
      sessionLedgers,
      checkInSession,
      checkInBySubscriptionCode,
      lookupRemoteLedgersOrProfile,
      effectiveFacilityId,
      effectiveCoachId,
      stopCamera,
      onLedgerCheckedIn,
    ]
  );

  const [restartNonce, setRestartNonce] = useState(0);

  const handleScanNext = () => {
    stopCamera();
    setCameraError(null);
    setManualInput("");
    setScanStatus({ type: "idle", titleAr: "" });
    setRestartNonce((n) => n + 1);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setScanStatus({ type: "idle", titleAr: "" });
      setCameraError(null);
      return;
    }

    let cancelled = false;
    setCameraError(null);

    const startCamera = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("المتصفح الحالي لا يدعم الوصول المباشر للكاميرا؛ يمكنك رفع صورة QR أو إدخال الكود يدوياً.");
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const jsQR = await loadJsQr();
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
          setCameraReady(true);
        }

        const scanLoop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA && !busyHandlingRef.current) {
            const w = video.videoWidth || 640;
            const h = video.videoHeight || 480;
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const decoded = jsQR(imgData.data, w, h, { inversionAttempts: "dontInvert" });
              if (decoded?.data) {
                handleDecodedPayload(decoded.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };

        rafRef.current = requestAnimationFrame(scanLoop);
      } catch {
        if (!cancelled) {
          setCameraError(
            "تعذر فتح الكاميرا (تأكد من السماح بصلاحية الكاميرا للموقع) — يمكنك رفع صورة الـ QR أو كتابة الكود بالأسفل."
          );
        }
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, restartNonce, stopCamera, handleDecodedPayload, loadJsQr]);

  const handleImageFileScan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, img.width, img.height);
        try {
          const jsQR = await loadJsQr();
          const decoded = jsQR(imgData.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
          if (decoded?.data) {
            handleDecodedPayload(decoded.data);
          } else {
            setScanStatus({
              type: "error",
              titleAr: "لم يتم اكتشاف باركود QR واضح في الصورة",
              detailAr: "تأكد من وضوح الـ QR وقربه داخل الإطار.",
            });
          }
        } catch {
          setScanStatus({
            type: "error",
            titleAr: "تعذر تحميل قارئ QR",
            detailAr: "تأكد من اتصالك بالشبكة ثم أعد المحاولة.",
          });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-deep-carbon/75 backdrop-blur-sm flex items-center justify-center p-4"
      dir="rtl"
    >
      <div className="w-full max-w-lg rounded-3xl bg-surface-card border border-outline-variant shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-primary text-on-primary flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-surface-card/15 text-on-primary flex items-center justify-center border border-surface-card/20">
              <Icon name="qr_code_scanner" className="text-[22px]" />
            </div>
            <div>
              <h3 className="font-card-title text-sm sm:text-base text-on-primary">ماسح QR لحضور السباحين</h3>
              <p className="text-[11px] text-on-primary/80">
                وجّه الكاميرا نحو باركود السباح لخصم الحصة أو تفعيل باقته فوراً
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isOnline && (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-300/40 text-amber-100 text-[10px] font-bold">
                وضع أوفلاين
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-surface-card/15 hover:bg-surface-card/25 text-on-primary flex items-center justify-center transition-colors"
              aria-label="إغلاق الماسح"
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex flex-col gap-4">
          {!isOnline && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2 font-bold">
              <Icon name="wifi_off" className="text-[16px] text-status-warning shrink-0" />
              <span>لا يوجد اتصال بالإنترنت — سيتم حفظ عمليات المسح محلياً والمزامنة تلقائياً فور عودة الشبكة.</span>
            </div>
          )}

          {/* Camera Viewfinder */}
          {scanStatus.type !== "success" && scanStatus.type !== "needs_enroll" && (
            <div className="relative rounded-2xl overflow-hidden bg-deep-carbon aspect-[4/3] w-full flex items-center justify-center border border-outline-variant">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />

              {!cameraError && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-48 h-48 rounded-2xl border-2 border-electric-volt shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] flex items-center justify-center">
                    <div className="w-full h-0.5 bg-electric-volt/90 animate-pulse" />
                  </div>
                </div>
              )}

              {!cameraReady && !cameraError && (
                <div className="absolute inset-0 bg-deep-carbon/85 text-on-primary flex flex-col items-center justify-center gap-2 text-xs font-bold">
                  <span className="w-7 h-7 rounded-full border-2 border-electric-volt border-t-transparent animate-spin" />
                  <span>جاري طلب صلاحية وتشغيل الكاميرا الخلفية...</span>
                </div>
              )}

              {cameraError && (
                <div className="absolute inset-0 bg-deep-carbon/95 text-on-primary p-6 flex flex-col items-center justify-center text-center gap-3">
                  <Icon name="no_photography" className="text-[36px] text-electric-volt" />
                  <p className="text-xs leading-relaxed text-on-primary/90">{cameraError}</p>
                  <button
                    type="button"
                    onClick={handleScanNext}
                    className="px-4 py-1.5 rounded-full bg-surface-card/15 hover:bg-surface-card/25 text-on-primary text-[11px] font-bold transition-colors"
                  >
                    إعادة محاولة الكاميرا
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Scan Status Box */}
          {scanStatus.type === "loading" && (
            <div className="rounded-2xl bg-canvas-alabaster p-4 text-xs font-bold text-on-surface border border-outline-variant flex items-center gap-2.5">
              <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              <span>{scanStatus.titleAr}</span>
            </div>
          )}

          {scanStatus.type === "success" && (
            <div className="rounded-2xl bg-lime-tint border border-primary/25 p-5 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-sm">
                <Icon name="check_circle" className="text-[28px]" />
              </div>
              <div className="font-card-title text-base text-on-surface">{scanStatus.titleAr}</div>
              {scanStatus.matchedLedger && (
                <div className="px-3.5 py-1 rounded-full bg-surface-card border border-primary/20 text-xs font-extrabold text-primary">
                  المتبقي: {Math.max(0, scanStatus.matchedLedger.totalSessions - scanStatus.matchedLedger.completedSessions)} من أصل {scanStatus.matchedLedger.totalSessions} حصص
                </div>
              )}
              {scanStatus.detailAr && (
                <p className="text-xs font-bold text-primary leading-relaxed">{scanStatus.detailAr}</p>
              )}
              {scanStatus.savedOffline && (
                <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                  تم الحفظ محلياً (بانتظار المزامنة عند توفر الإنترنت)
                </span>
              )}
              <div className="w-full grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleScanNext}
                  className="py-2.5 rounded-full bg-surface-card border border-primary/25 hover:bg-canvas-alabaster text-primary text-xs font-bold transition-colors"
                >
                  مسح السباح التالي
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors"
                >
                  تم — إغلاق ✓
                </button>
              </div>
            </div>
          )}

          {scanStatus.type === "needs_enroll" && scanStatus.memberCode && (
            <div className="rounded-2xl bg-lime-tint/70 border border-primary/25 p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2 text-primary font-bold text-sm">
                <Icon name="person_add" className="text-[20px]" />
                <span>{scanStatus.titleAr}</span>
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed">{scanStatus.detailAr}</p>
              <button
                type="button"
                onClick={() => {
                  onMemberDetectedForEnroll?.({
                    memberCode: scanStatus.memberCode!,
                    athleteNameAr: scanStatus.memberNameAr,
                  });
                  onClose();
                }}
                className="w-full py-2.5 rounded-full bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-colors"
              >
                تعبئة كود العضوية ({scanStatus.memberCode}) وتفعيل باقة الآن ←
              </button>
            </div>
          )}

          {scanStatus.type === "error" && (
            <div
              className={`rounded-2xl border p-3.5 flex flex-col gap-1 ${
                scanStatus.errorCategory === "duplicate"
                  ? "bg-amber-50 border-amber-200 text-amber-900"
                  : "bg-error-container border-error/25 text-on-error-container"
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon
                  name={
                    scanStatus.errorCategory === "duplicate"
                      ? "schedule"
                      : scanStatus.errorCategory === "out_of_scope"
                        ? "lock"
                        : "warning"
                  }
                  className="text-[18px] shrink-0"
                />
                <span className="text-xs font-extrabold">{scanStatus.titleAr}</span>
              </div>
              {scanStatus.detailAr && <span className="text-[11px]">{scanStatus.detailAr}</span>}
              <div className="pt-1.5">
                <button
                  type="button"
                  onClick={handleScanNext}
                  className="text-[11px] font-bold underline cursor-pointer"
                >
                  إعادة المسح بكود آخر
                </button>
              </div>
            </div>
          )}

          {/* Upload QR Photo + Manual Fallback */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 px-4 rounded-xl bg-canvas-alabaster hover:bg-lime-tint border border-outline-variant text-xs font-bold text-on-surface flex items-center justify-center gap-1.5 transition-colors"
            >
              <Icon name="image_search" className="text-[17px] text-primary" />
              <span>مسح من صورة باركود محفوظة</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageFileScan}
              className="hidden"
            />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualInput.trim()) return;
                handleDecodedPayload(manualInput.trim());
              }}
              className="flex gap-1.5"
            >
              <input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="اكتب كود الاشتراك SUB-XXXX-XX أو CAP-M-XXXX..."
                className="flex-1 min-w-0 rounded-xl bg-canvas-alabaster px-3 py-2 text-xs font-mono border border-outline-variant focus:border-primary outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-xs font-bold shrink-0 transition-colors"
              >
                تحقق
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
