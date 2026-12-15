import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isPrivateIpAddress, validatePublicHttpsUrl } from "@/lib/server/ssrfGuard";
import { detectImageMagicBytes, parseAndValidateDataUrlImage, validateImageInput } from "@/lib/server/imageValidation";
import { validateProductionEnv } from "@/lib/server/envValidation";
import {
  clearPersistedLocalState,
  DEFAULT_EGYPT_LOCATION,
  DEFAULT_SMART_FILTERS,
  DEFAULT_USER_SETTINGS,
  STORAGE_KEY,
  STORAGE_TTL_MS,
  writePersistedStateToStorage,
  type PersistedPayload,
} from "@/context/modules/storageHelpers";
import { hydrateCaptenlyFromLocalStorage, type HydrationTargets } from "@/context/modules/hydrateLocalState";

function installMemoryStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, "localStorage", { value: mockStorage, configurable: true });
  Object.defineProperty(globalThis, "window", {
    value: { sessionStorage: mockStorage },
    configurable: true,
  });
  return store;
}

describe("Phase 3 unit helpers: SSRF guard, image magic bytes, env validation, localStorage H-9", () => {
  it("ssrfGuard blocks HTTP, credentials, non-443 ports, private IPs, and DNS rebinding to private IPs (H-7)", async () => {
    assert.equal(isPrivateIpAddress("127.0.0.1"), true);
    assert.equal(isPrivateIpAddress("169.254.169.254"), true);
    assert.equal(isPrivateIpAddress("10.0.0.1"), true);
    assert.equal(isPrivateIpAddress("::ffff:192.168.1.5"), true);
    assert.equal(isPrivateIpAddress("::ffff:7f00:1"), true);
    assert.equal(isPrivateIpAddress("fc00::1"), true);
    assert.equal(isPrivateIpAddress("142.250.180.46"), false);

    const httpRes = await validatePublicHttpsUrl("http://upload.wikimedia.org/a.png", { resolveDns: false });
    assert.equal(httpRes.ok, false);

    const credRes = await validatePublicHttpsUrl("https://user:pass@upload.wikimedia.org/a.png", { resolveDns: false });
    assert.equal(credRes.ok, false);

    const portRes = await validatePublicHttpsUrl("https://upload.wikimedia.org:8443/a.png", { resolveDns: false });
    assert.equal(portRes.ok, false);

    const rebindRes = await validatePublicHttpsUrl("https://rebind.evil.test/img.png", {
      lookupFn: async () => [{ address: "127.0.0.1", family: 4 }],
    });
    assert.equal(rebindRes.ok, false);
    if (!rebindRes.ok) assert.equal(rebindRes.reason, "dns_resolved_private_ip");

    const okRes = await validatePublicHttpsUrl("https://upload.wikimedia.org/wiki.png", {
      allowedHostCheck: (h) => h === "upload.wikimedia.org",
      lookupFn: async () => [{ address: "198.35.26.96", family: 4 }],
    });
    assert.equal(okRes.ok, true);
  });

  it("imageValidation validates real PNG/JPEG magic bytes and rejects SVG/HTML polyglots (M-2)", () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    assert.equal(detectImageMagicBytes(pngBytes), "image/png");

    const svgPayload = Buffer.from('<svg onload="alert(1)"></svg>', "utf8");
    assert.equal(detectImageMagicBytes(svgPayload), null);

    const validPngDataUrl = `data:image/png;base64,${pngBytes.toString("base64")}`;
    assert.ok(parseAndValidateDataUrlImage(validPngDataUrl));
    assert.equal(validateImageInput(validPngDataUrl).ok, true);

    const spoofedPngDataUrl = `data:image/png;base64,${svgPayload.toString("base64")}`;
    assert.equal(parseAndValidateDataUrlImage(spoofedPngDataUrl), null);
    assert.equal(validateImageInput(spoofedPngDataUrl).ok, false);

    const svgDataUrl = `data:image/svg+xml;base64,${svgPayload.toString("base64")}`;
    assert.equal(validateImageInput(svgDataUrl).ok, false);
  });

  it("envValidation fails closed in production runtime when AUTH_SECRET or DB is missing (M-7)", () => {
    const missing = validateProductionEnv({ NODE_ENV: "production" });
    assert.equal(missing.ok, false);
    assert.equal(missing.errors.length, 2);

    const duringBuild = validateProductionEnv({
      NODE_ENV: "production",
      NEXT_PHASE: "phase-production-build",
    });
    assert.equal(duringBuild.ok, true);

    const configured = validateProductionEnv({
      NODE_ENV: "production",
      AUTH_SECRET: "a-very-strong-production-secret-32chars!",
      POSTGRES_URL: "postgres://user:pass@host:5432/db",
    });
    assert.equal(configured.ok, true);
  });

  it("storageHelpers strips PII/PINs/leads, expires after 24h TTL, and clears on logout (H-9)", () => {
    const store = installMemoryStorage();
    const payload: PersistedPayload = {
      personaId: "p-1",
      allPersonas: [
        {
          id: "p-1",
          role: "parent",
          memberCode: "CAP-M-1001",
          email: "secret@example.com",
          phone: "01012345678",
          fullNameAr: "ولي أمر",
          shortLabelAr: "ولي",
          personaTitleAr: "ولي أمر",
          city: "القاهرة",
          descriptionAr: "",
          hasParentSupervision: false,
        },
      ],
      memberRegistry: [{ memberCode: "CAP-M-1001", athleteId: "a1", fullNameAr: "x", phone: "010", city: "Cairo", role: "parent", isMinor: false }],
      facilities: [],
      coaches: [],
      minorAthletes: [
        {
          id: "m1",
          parentMemberCode: "CAP-M-1001",
          fullNameAr: "Child",
          age: 8,
          birthYear: 2018,
          gender: "male",
          primarySport: "swimming",
          currentStarLevel: 3,
          starTitleAr: "نجمة 3",
          isPrivateByDefault: true,
          parentConsentVerified: true,
          activeCoachNameAr: "Coach",
          activeFacilityNameAr: "Fac",
        },
      ],
      pbRecords: [],
      skillEvaluationsByAthlete: {},
      sessionLedgers: [
        {
          id: "led-1",
          ledgerCode: "SUB-1",
          athleteId: "m1",
          athleteNameAr: "Child",
          isMinor: true,
          coachId: "c1",
          coachNameAr: "Coach",
          facilityId: "f1",
          facilityNameAr: "Fac",
          sportSector: "swimming",
          packageTitleAr: "8",
          totalSessions: 8,
          completedSessions: 1,
          pinCode: "9876",
          status: "active",
          isCodeExpired: false,
          startedDateAr: "today",
          checkins: [],
          receipts: [],
        },
      ],
      verifiedLeads: [
        {
          id: "ld1",
          referralCode: "#CAP-1001",
          targetType: "facility",
          targetId: "f1",
          targetNameAr: "F",
          inquirerNameAr: "X",
          inquirerPhone: "010999",
          athleteAge: 10,
          requestedSpecialtyAr: "سباحة",
          preferredScheduleAr: "مساءً",
          createdAtAr: "اليوم",
          repliedWithin2h: true,
          convertedToLedger: false,
        },
      ],
      demandRadar: [],
      demandSubmissions: [],
      offlineQueue: [],
      facilityLinks: [],
      savedFavoriteIds: ["f1"],
      compareFacilityIds: [],
      notifications: [
        {
          id: "n1",
          titleAr: "T",
          messageAr: "M",
          timeAr: "الآن",
          type: "system",
          isRead: false,
        },
      ],
      articles: [],
      activeStaffAssignmentId: null,
      activeWorkspaceContext: "member",
      accountSnapshots: {
        "CAP-M-1001": {
          savedFavoriteIds: [],
          compareFacilityIds: [],
          minorAthletes: [],
          pbRecords: [],
          skillEvaluationsByAthlete: {},
          notifications: [],
          userSettings: DEFAULT_USER_SETTINGS,
        },
      },
      userSettings: DEFAULT_USER_SETTINGS,
      newsletterEmails: ["news@example.com"],
      userLocation: DEFAULT_EGYPT_LOCATION,
      smartFilters: DEFAULT_SMART_FILTERS,
    };

    writePersistedStateToStorage(payload);
    const saved = JSON.parse(store.get(STORAGE_KEY)!) as Record<string, unknown>;
    assert.equal(saved.sessionLedgers, undefined);
    assert.equal(saved.minorAthletes, undefined);
    assert.equal(saved.verifiedLeads, undefined);
    assert.equal(saved.notifications, undefined);
    assert.equal(saved.accountSnapshots, undefined);
    assert.equal(saved.newsletterEmails, undefined);
    assert.equal(saved.memberRegistry, undefined);
    const savedPersona = (saved.allPersonas as Array<{ email?: string; phone?: string }>)[0];
    assert.equal(savedPersona.email, undefined);
    assert.equal(savedPersona.phone, "");

    // Expired state > 24h TTL is rejected and cleared
    store.set(STORAGE_KEY, JSON.stringify({ ...saved, savedAt: Date.now() - STORAGE_TTL_MS - 10_000 }));
    const dummyTarget = new Proxy({}, { get: () => () => {} }) as unknown as HydrationTargets;
    assert.equal(hydrateCaptenlyFromLocalStorage(dummyTarget), false);
    assert.equal(store.get(STORAGE_KEY), undefined);

    writePersistedStateToStorage(payload);
    assert.ok(store.get(STORAGE_KEY));
    clearPersistedLocalState();
    assert.equal(store.get(STORAGE_KEY), undefined);
  });

  it("next.config.mjs CSP img-src allows Leaflet OpenStreetMap tiles for LocationPinPicker", () => {
    const nextConfigSrc = fs.readFileSync(path.join(process.cwd(), "next.config.mjs"), "utf8");
    assert.match(nextConfigSrc, /https:\/\/\*\.tile\.openstreetmap\.org/);
    assert.match(nextConfigSrc, /https:\/\/tile\.openstreetmap\.org/);
  });
});
