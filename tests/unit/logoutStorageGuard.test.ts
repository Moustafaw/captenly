import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GUEST_PERSONA } from "@/data/seedData";
import {
  clearExplicitLogout,
  EXPLICIT_LOGOUT_KEY,
  isExplicitlyLoggedOut,
  LEGACY_STORAGE_KEY_V5,
  markExplicitLogout,
  STORAGE_KEY,
} from "@/context/modules/storageHelpers";
import { hydrateCaptenlyFromLocalStorage, type HydrationTargets } from "@/context/modules/hydrateLocalState";

function installMemoryStorages() {
  const localMap = new Map<string, string>();
  const sessionMap = new Map<string, string>();
  const makeStorage = (map: Map<string, string>) => ({
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  });
  Object.defineProperty(globalThis, "localStorage", { value: makeStorage(localMap), configurable: true });
  Object.defineProperty(globalThis, "window", {
    value: { sessionStorage: makeStorage(sessionMap) },
    configurable: true,
  });
  return { localMap, sessionMap };
}

describe("logoutStorageGuard — no ghost accounts after explicit logout or legacy v5", () => {
  it("tracks explicit logout across storage and forces GUEST_PERSONA on hydration", () => {
    const { localMap, sessionMap } = installMemoryStorages();

    localMap.set(
      STORAGE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        personaId: "user-123",
        allPersonas: [{ id: "user-123", role: "adult_athlete", memberCode: "CAP-M-9999" }],
      })
    );

    assert.equal(isExplicitlyLoggedOut(), false);
    markExplicitLogout();
    assert.equal(localMap.get(EXPLICIT_LOGOUT_KEY), "1");
    assert.equal(sessionMap.get(EXPLICIT_LOGOUT_KEY), "1");
    assert.equal(isExplicitlyLoggedOut(), true);

    let hydratedPersona: unknown = null;
    let hydratedPersonasList: unknown = null;
    const targets = new Proxy(
      {
        setCurrentPersona: (p: unknown) => {
          hydratedPersona = p;
        },
        setAllPersonas: (list: unknown) => {
          hydratedPersonasList = list;
        },
      },
      {
        get: (obj, prop) => (prop in obj ? (obj as Record<string | symbol, unknown>)[prop] : () => {}),
      }
    ) as unknown as HydrationTargets;

    const didHydrate = hydrateCaptenlyFromLocalStorage(targets);
    assert.equal(didHydrate, false);
    assert.equal(hydratedPersona, GUEST_PERSONA);
    assert.deepEqual(hydratedPersonasList, [GUEST_PERSONA]);
    assert.equal(localMap.get(STORAGE_KEY), undefined);

    clearExplicitLogout();
    assert.equal(isExplicitlyLoggedOut(), false);
  });

  it("never auto-migrates legacy v5 accounts and always deletes LEGACY_STORAGE_KEY_V5", () => {
    const { localMap } = installMemoryStorages();
    localMap.set(
      LEGACY_STORAGE_KEY_V5,
      JSON.stringify({
        personaId: "google-old",
        allPersonas: [{ id: "google-old", role: "coach", authProvider: "google" }],
      })
    );

    let setPersonaCalled = false;
    const targets = new Proxy(
      {
        setCurrentPersona: () => {
          setPersonaCalled = true;
        },
      },
      {
        get: (obj, prop) => (prop in obj ? (obj as Record<string | symbol, unknown>)[prop] : () => {}),
      }
    ) as unknown as HydrationTargets;

    const didHydrate = hydrateCaptenlyFromLocalStorage(targets);
    assert.equal(didHydrate, false);
    assert.equal(setPersonaCalled, false);
    assert.equal(localMap.get(LEGACY_STORAGE_KEY_V5), undefined);
  });
});
