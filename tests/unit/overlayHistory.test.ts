import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CAPTENLY_OVERLAY_STATE_KEY,
  registerOverlayBackHandler,
  resetOverlayHistoryForTests,
  type OverlayHistoryEnv,
} from "@/lib/overlayHistory";

function createMockHistoryEnv(initialHref = "https://captenly.vercel.app/explore", initialState: unknown = { __NA: true, tree: ["root"] }) {
  const stack: Array<{ href: string; state: unknown }> = [{ href: initialHref, state: initialState }];
  let cursor = 0;
  let backCalls = 0;
  let pushCalls = 0;
  const popListeners = new Set<(e: unknown) => void>();
  const clickListeners = new Set<(e: unknown) => void>();

  const updateUrl = (href: string) => {
    const u = new URL(href);
    env.window.location.href = u.href;
    env.window.location.origin = u.origin;
    env.window.location.pathname = u.pathname;
    env.window.location.search = u.search;
  };

  const env: OverlayHistoryEnv & {
    simulateBack: () => void;
    simulateClickLink: (href: string, opts?: { target?: string; download?: boolean }) => void;
    getCounts: () => { backCalls: number; pushCalls: number; depth: number; cursor: number };
  } = {
    window: {
      location: {
        href: initialHref,
        origin: new URL(initialHref).origin,
        pathname: new URL(initialHref).pathname,
        search: new URL(initialHref).search,
      },
      history: {
        get state() {
          return stack[cursor]?.state ?? null;
        },
        pushState(data: unknown, _unused: string, url?: string | URL | null) {
          pushCalls += 1;
          const nextHref = url ? new URL(String(url), env.window.location.href).href : env.window.location.href;
          stack.splice(cursor + 1);
          stack.push({ href: nextHref, state: data });
          cursor = stack.length - 1;
          updateUrl(nextHref);
        },
        replaceState(data: unknown, _unused: string, url?: string | URL | null) {
          const nextHref = url ? new URL(String(url), env.window.location.href).href : env.window.location.href;
          stack[cursor] = { href: nextHref, state: data };
          updateUrl(nextHref);
        },
        back() {
          backCalls += 1;
          if (cursor > 0) {
            cursor -= 1;
            updateUrl(stack[cursor].href);
            for (const fn of [...popListeners]) fn({ state: stack[cursor].state });
          }
        },
      },
      addEventListener(_type, listener) {
        popListeners.add(listener);
      },
      removeEventListener(_type, listener) {
        popListeners.delete(listener);
      },
    },
    document: {
      addEventListener(_type, listener) {
        clickListeners.add(listener);
      },
      removeEventListener(_type, listener) {
        clickListeners.delete(listener);
      },
    },
    simulateBack() {
      if (cursor > 0) {
        cursor -= 1;
        updateUrl(stack[cursor].href);
        for (const fn of [...popListeners]) fn({ state: stack[cursor].state });
      }
    },
    simulateClickLink(href: string, opts) {
      const anchor = {
        href,
        target: opts?.target || "",
        download: opts?.download ? "file" : "",
        getAttribute(name: string) {
          if (name === "href") return href;
          if (name === "target") return opts?.target || null;
          return null;
        },
        hasAttribute(name: string) {
          return name === "download" ? Boolean(opts?.download) : false;
        },
      };
      const event = {
        target: {
          closest: (sel: string) => (sel === "a[href]" ? anchor : null),
        },
      };
      for (const fn of [...clickListeners]) fn(event);
    },
    getCounts() {
      return { backCalls, pushCalls, depth: stack.length, cursor };
    },
  };

  return env;
}

const waitTicks = () => new Promise((r) => setTimeout(r, 25));

describe("overlayHistory: mobile hardware/browser back dismissal without route breakage or PII", () => {
  beforeEach(() => {
    resetOverlayHistoryForTests();
  });

  it("preserves Next.js App Router state keys, stores only an opaque ID, and closes via Back without extra history.back()", async () => {
    const env = createMockHistoryEnv("https://captenly.vercel.app/explore", { __NA: true, tree: ["explore"] });
    let closedCount = 0;

    const cleanup = registerOverlayBackHandler("mobile-drawer", () => {
      closedCount += 1;
    }, env);

    const stateAfterOpen = env.window.history.state as Record<string, unknown>;
    assert.equal(stateAfterOpen.__NA, true);
    assert.deepEqual(stateAfterOpen.tree, ["explore"]);
    assert.match(String(stateAfterOpen[CAPTENLY_OVERLAY_STATE_KEY]), /^cap-ov-\d+$/);
    assert.equal(env.getCounts().pushCalls, 1);

    // Hardware/browser back closes drawer and skips extra history.back() on React cleanup
    env.simulateBack();
    assert.equal(closedCount, 1);
    cleanup();
    await waitTicks();
    assert.equal(env.getCounts().backCalls, 0);
    assert.equal((env.window.history.state as Record<string, unknown>)[CAPTENLY_OVERLAY_STATE_KEY], undefined);
  });

  it("pops stacked overlays strictly LIFO (modal first, then drawer)", async () => {
    const env = createMockHistoryEnv();
    const closed: string[] = [];

    const cleanupDrawer = registerOverlayBackHandler("drawer", () => closed.push("drawer"), env);
    const cleanupModal = registerOverlayBackHandler("location", () => closed.push("location"), env);
    assert.equal(env.getCounts().cursor, 2);

    // 1st Back -> closes top modal only
    env.simulateBack();
    assert.deepEqual(closed, ["location"]);
    cleanupModal();

    // 2nd Back -> closes underlying drawer
    env.simulateBack();
    assert.deepEqual(closed, ["location", "drawer"]);
    cleanupDrawer();

    await waitTicks();
    assert.equal(env.getCounts().cursor, 0);
    assert.equal(env.getCounts().backCalls, 0);
  });

  it("pops synthetic history entry on manual close (X / Escape / backdrop) so user needs only 1 Back later", async () => {
    const env = createMockHistoryEnv();
    const cleanup = registerOverlayBackHandler("filter-modal", () => {}, env);
    assert.equal(env.getCounts().cursor, 1);

    cleanup();
    await waitTicks();
    assert.equal(env.getCounts().backCalls, 1);
    assert.equal(env.getCounts().cursor, 0);
  });

  it("never calls history.back() when user clicks a same-origin Link inside the drawer", async () => {
    const env = createMockHistoryEnv("https://captenly.vercel.app/");
    const cleanup = registerOverlayBackHandler("drawer", () => {}, env);

    env.simulateClickLink("/explore");
    assert.equal(
      (env.window.history.state as Record<string, unknown>)[CAPTENLY_OVERLAY_STATE_KEY],
      undefined
    );

    cleanup();
    await waitTicks();
    assert.equal(env.getCounts().backCalls, 0);
  });

  it("handles React StrictMode double-effect mount/cleanup/remount without pushing duplicates or firing history.back()", async () => {
    const env = createMockHistoryEnv();
    let closed = 0;

    // 1. First effect mount
    const cleanup1 = registerOverlayBackHandler("strict-modal", () => {
      closed += 1;
    }, env);
    // 2. Synchronous StrictMode fake cleanup
    cleanup1();
    // 3. Immediate StrictMode remount before setTimeout(0) fires
    const cleanup2 = registerOverlayBackHandler("strict-modal", () => {
      closed += 1;
    }, env);

    await waitTicks();
    assert.equal(env.getCounts().pushCalls, 1);
    assert.equal(env.getCounts().backCalls, 0);
    assert.equal(closed, 0);

    // Real Back still closes properly once
    env.simulateBack();
    assert.equal(closed, 1);
    cleanup2();
    await waitTicks();
    assert.equal(env.getCounts().backCalls, 0);
  });
});
