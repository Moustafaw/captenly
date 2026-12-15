export const CAPTENLY_OVERLAY_STATE_KEY = "__captenlyOverlayId";

export interface OverlayStackEntry {
  key: string;
  id: string;
  pushedHref: string;
}

export interface OverlayHistoryEnv {
  window: {
    location: { href: string; origin: string; pathname: string; search: string };
    history: {
      state: unknown;
      pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
      replaceState: (data: unknown, unused: string, url?: string | URL | null) => void;
      back: () => void;
    };
    addEventListener: (type: "popstate", listener: (e: unknown) => void) => void;
    removeEventListener: (type: "popstate", listener: (e: unknown) => void) => void;
  };
  document?: {
    addEventListener: (
      type: "click",
      listener: (e: unknown) => void,
      options?: boolean | { capture?: boolean }
    ) => void;
    removeEventListener: (
      type: "click",
      listener: (e: unknown) => void,
      options?: boolean | { capture?: boolean }
    ) => void;
  };
}

let seq = 0;
const activeStack: OverlayStackEntry[] = [];
const pendingCleanups = new Map<string, ReturnType<typeof setTimeout>>();

export function resetOverlayHistoryForTests(): void {
  for (const timer of pendingCleanups.values()) {
    clearTimeout(timer);
  }
  pendingCleanups.clear();
  activeStack.length = 0;
  seq = 0;
}

function getOverlayIdFromState(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const val = (state as Record<string, unknown>)[CAPTENLY_OVERLAY_STATE_KEY];
  return typeof val === "string" ? val : null;
}

function cloneStateWithoutOverlayKey(state: unknown): Record<string, unknown> {
  if (!state || typeof state !== "object") return {};
  const copy = { ...(state as Record<string, unknown>) };
  delete copy[CAPTENLY_OVERLAY_STATE_KEY];
  return copy;
}

function findAnchorHrefFromClickTarget(target: unknown): HTMLAnchorElement | null {
  if (!target || typeof target !== "object") return null;
  const el = target as { closest?: (selector: string) => unknown };
  if (typeof el.closest !== "function") return null;
  const anchor = el.closest("a[href]");
  return anchor && typeof anchor === "object" ? (anchor as HTMLAnchorElement) : null;
}

/**
 * Registers an overlay (mobile drawer or modal) on the browser History API stack so
 * hardware/gesture Back dismisses the topmost overlay instead of navigating away.
 */
export function registerOverlayBackHandler(
  overlayKey: string,
  onClose: () => void,
  env?: OverlayHistoryEnv
): () => void {
  const win = env?.window ?? (typeof window !== "undefined" ? window : undefined);
  const doc = env?.document ?? (typeof document !== "undefined" ? document : undefined);

  if (!win || !win.history || typeof win.history.pushState !== "function") {
    return () => {};
  }

  let entry: OverlayStackEntry;
  const pendingTimer = pendingCleanups.get(overlayKey);
  if (pendingTimer !== undefined) {
    clearTimeout(pendingTimer);
    pendingCleanups.delete(overlayKey);
    const existing = activeStack.find((item) => item.key === overlayKey);
    if (existing) {
      entry = existing;
    } else {
      const id = `cap-ov-${++seq}`;
      const pushedHref = win.location.href;
      const prevState =
        win.history.state && typeof win.history.state === "object"
          ? (win.history.state as Record<string, unknown>)
          : {};
      win.history.pushState({ ...prevState, [CAPTENLY_OVERLAY_STATE_KEY]: id }, "", pushedHref);
      entry = { key: overlayKey, id, pushedHref };
      activeStack.push(entry);
    }
  } else {
    const id = `cap-ov-${++seq}`;
    const pushedHref = win.location.href;
    const prevState =
      win.history.state && typeof win.history.state === "object"
        ? (win.history.state as Record<string, unknown>)
        : {};
    win.history.pushState({ ...prevState, [CAPTENLY_OVERLAY_STATE_KEY]: id }, "", pushedHref);
    entry = { key: overlayKey, id, pushedHref };
    activeStack.push(entry);
  }

  let closedByPopstate = false;
  let navigatingViaLink = false;

  const onPopState = () => {
    const top = activeStack[activeStack.length - 1];
    if (!top || top.id !== entry.id) return;
    if (getOverlayIdFromState(win.history.state) === entry.id) return;
    closedByPopstate = true;
    activeStack.pop();
    onClose();
  };

  const onClickCapture = (event: unknown) => {
    const evt = event as { target?: unknown; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean };
    if (evt?.metaKey || evt?.ctrlKey || evt?.shiftKey || evt?.altKey) return;
    const anchor = findAnchorHrefFromClickTarget(evt?.target);
    if (!anchor) return;
    const targetAttr = anchor.getAttribute?.("target") || anchor.target;
    const hasDownload = anchor.hasAttribute?.("download") || Boolean(anchor.download);
    if (targetAttr === "_blank" || hasDownload) return;
    const rawHref = anchor.getAttribute?.("href") || anchor.href || "";
    if (!rawHref || rawHref.startsWith("#")) return;

    try {
      const parsed = new URL(rawHref, win.location.href);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
      if (parsed.origin !== win.location.origin) return;
      const currentPathSearch = `${win.location.pathname}${win.location.search}`;
      const nextPathSearch = `${parsed.pathname}${parsed.search}`;
      if (nextPathSearch !== currentPathSearch) {
        navigatingViaLink = true;
        if (getOverlayIdFromState(win.history.state) === entry.id) {
          win.history.replaceState(
            cloneStateWithoutOverlayKey(win.history.state),
            "",
            win.location.href
          );
        }
      }
    } catch {
      // Ignore malformed hrefs
    }
  };

  win.addEventListener("popstate", onPopState);
  doc?.addEventListener("click", onClickCapture, true);

  return () => {
    win.removeEventListener("popstate", onPopState);
    doc?.removeEventListener("click", onClickCapture, true);
    if (closedByPopstate) return;

    const timer = setTimeout(() => {
      pendingCleanups.delete(overlayKey);
      const idx = activeStack.findIndex((item) => item.id === entry.id);
      if (idx !== -1) activeStack.splice(idx, 1);

      if (
        !navigatingViaLink &&
        getOverlayIdFromState(win.history.state) === entry.id &&
        win.location.href === entry.pushedHref
      ) {
        win.history.back();
      }
    }, 0);

    pendingCleanups.set(overlayKey, timer);
  };
}
