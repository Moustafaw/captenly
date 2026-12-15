"use client";

import { useEffect, useId, useRef } from "react";
import { registerOverlayBackHandler } from "@/lib/overlayHistory";

/**
 * Dismisses a drawer or modal when the mobile/browser Back button is pressed
 * without affecting page navigation or Next.js App Router history state.
 */
export function useBackButtonDismiss(
  isOpen: boolean,
  onClose: () => void,
  overlayKey?: string
): void {
  const reactId = useId();
  const stableKey = overlayKey || reactId;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return registerOverlayBackHandler(stableKey, () => onCloseRef.current());
  }, [isOpen, stableKey]);
}
