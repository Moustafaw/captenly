"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCaptenly } from "@/context/CaptenlyContext";
import { isExplicitlyLoggedOut } from "@/context/modules/storageHelpers";

const PENDING_ONBOARDING_EMAIL_KEY = "captenly_pending_onboarding_email";

/**
 * Syncs an authenticated real NextAuth Google session into CaptenlyContext once per email,
 * enforces one-time onboarding completion for new Google users across all routes,
 * and allows normal navigation once onboarding is completed.
 */
export function GoogleSessionBridge() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { data: session, status } = useSession();
  const { isAuthenticated, currentPersona, restoreOrLoginWithGoogle } = useCaptenly();
  const syncedEmailRef = useRef<string | null>(null);
  const restoreRef = useRef(restoreOrLoginWithGoogle);
  restoreRef.current = restoreOrLoginWithGoogle;

  useEffect(() => {
    if (status === "unauthenticated") {
      syncedEmailRef.current = null;
      return;
    }
    if (status !== "authenticated") return;
    if (isExplicitlyLoggedOut()) return;
    const isExplicitGoogleFlow =
      pathname.startsWith("/auth/google-complete") || pathname.startsWith("/auth/onboarding");
    if (!isExplicitGoogleFlow && !isAuthenticated) return;
    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) return;

    if (syncedEmailRef.current === email) return;
    syncedEmailRef.current = email;

    if (currentPersona.email?.toLowerCase() !== email) {
      let active = true;
      void (async () => {
        try {
          const res = await restoreRef.current({
            name: session.user?.name || email.split("@")[0] || "عضو كابتنلي",
            email,
            image: session.user?.image || null,
            isSimulatedPreview: false,
          });
          if (!active) return;
          if (res.ok && (res.isNewUser || res.persona.needsOnboarding)) {
            try {
              window.sessionStorage.setItem(PENDING_ONBOARDING_EMAIL_KEY, email);
            } catch {
              // ignore storage errors
            }
            if (pathname !== "/auth/onboarding") {
              router.replace("/auth/onboarding");
            }
          } else if (res.ok) {
            try {
              window.sessionStorage.removeItem(PENDING_ONBOARDING_EMAIL_KEY);
            } catch {
              // ignore storage errors
            }
          }
        } catch {
          // leave session unblocked on transient network errors
        }
      })();
      return () => {
        active = false;
      };
    }
  }, [status, session, currentPersona.email, isAuthenticated, pathname, router]);

  useEffect(() => {
    if (!isAuthenticated || !currentPersona.needsOnboarding) return;
    if (pathname === "/auth/onboarding" || pathname.startsWith("/auth/google-complete")) {
      return;
    }
    router.replace("/auth/onboarding");
  }, [isAuthenticated, currentPersona.needsOnboarding, pathname, router]);

  return null;
}
