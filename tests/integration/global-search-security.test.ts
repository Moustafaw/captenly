import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { partitionFacilities3Tier } from "@/lib/hybridDiscovery";
import type { Facility } from "@/types/captenly";

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({
      allowed: true,
      remaining: 50,
      retryAfterSec: 60,
      backend: "supabase_rpc",
    }),
    getClientIp: () => "198.51.100.90",
    rateLimitExceededResponse: () => new Response("rate_limited", { status: 429 }),
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    withPgClient: async () => ({ ok: false, errorCode: "disabled_in_mock_test" }),
  },
});

const sampleFacilities = [
  {
    id: "fac-cairo",
    slug: "gezirah-club",
    name_ar: "نادي الجزيرة الرياضي",
    city: "القاهرة",
    governorate: "القاهرة",
    supply_status: "verified_claimed",
    payload: { supplyStatus: "verified_active", heroImage: "/images/fac1.jpg" },
  },
  {
    id: "fac-pending",
    slug: "pending-club",
    name_ar: "نادي معلق اختبار",
    city: "القاهرة",
    governorate: "القاهرة",
    supply_status: "self_listed_pending",
    payload: { supplyStatus: "self_listed_pending" },
  },
];

const sampleCoaches = [
  {
    id: "coach-alex",
    slug: "coach-karim-alex",
    full_name_ar: "كابتن كريم الإسكندرية",
    city: "الإسكندرية",
    trust_tier: "verified_coach",
    payload: { titleAr: "مدرب سباحة", isVerifiedCoach: true },
  },
];

const sampleProfiles = [
  {
    member_code: "CAP-M-USER1",
    full_name_ar: "أحمد علي السبّاح",
    role: "adult_athlete",
    city: "القاهرة",
    avatar_url: "",
    needs_onboarding: false,
    social_links: {},
    // Secret columns that MUST NEVER leak even if mocked row had them
    email: "secret-user@example.com",
    phone: "01012345678",
    password_hash: "secret-hash",
  },
  {
    member_code: "CAP-M-ADMIN",
    full_name_ar: "أحمد أدمن",
    role: "super_admin",
    city: "القاهرة",
    avatar_url: "",
    needs_onboarding: false,
    social_links: {},
  },
  {
    member_code: "CAP-M-ONB",
    full_name_ar: "أحمد غير مكتمل",
    role: "parent",
    city: "القاهرة",
    avatar_url: "",
    needs_onboarding: true,
    social_links: {},
  },
];

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        let excludePending = false;
        let excludeAdmin = false;
        let onlyCompleted = false;
        const rowsMap: Record<string, Array<Record<string, unknown>>> = {
          captenly_facilities: sampleFacilities,
          captenly_coaches: sampleCoaches,
          captenly_profiles: sampleProfiles,
        };
        const chain: Record<string, unknown> = {
          select() {
            return chain;
          },
          neq(col: string, val: unknown) {
            if (col === "supply_status" && val === "self_listed_pending") excludePending = true;
            if (col === "role" && val === "super_admin") excludeAdmin = true;
            return chain;
          },
          eq(col: string, val: unknown) {
            if (col === "needs_onboarding" && val === false) onlyCompleted = true;
            return chain;
          },
          or() {
            return chain;
          },
          async limit() {
            let rows = rowsMap[table] || [];
            if (excludePending) rows = rows.filter((r) => r.supply_status !== "self_listed_pending");
            if (excludeAdmin) rows = rows.filter((r) => r.role !== "super_admin");
            if (onlyCompleted) rows = rows.filter((r) => r.needs_onboarding === false);
            return { data: rows, error: null };
          },
        };
        return chain;
      },
    }),
  },
});

const globalSearchRoute = await import("@/app/api/supabase/global-search/route");

describe("Global Search API & Nationwide Facility Filtering", () => {
  it("returns facilities, coaches, and members across Egypt while strictly stripping all PII", async () => {
    const req = new NextRequest("https://captenly.test/api/supabase/global-search?q=أحمد");
    const res = await globalSearchRoute.GET(req);
    assert.equal(res.status, 200);
    const bodyText = await res.text();
    const body = JSON.parse(bodyText) as {
      ok: boolean;
      facilities: Array<{ id: string }>;
      coaches: Array<{ id: string }>;
      members: Array<{ displayNameAr: string; roleLabelAr: string; id: string }>;
    };

    assert.equal(body.ok, true);
    assert.equal(body.facilities.some((f) => f.id === "fac-cairo"), true);
    assert.equal(body.facilities.some((f) => f.id === "fac-pending"), false);
    assert.equal(body.coaches.length, 1);
    assert.equal(body.members.length, 1);
    assert.equal(body.members[0].displayNameAr, "أحمد علي السبّاح");

    // Zero PII & zero internal admin/onboarding leakage
    assert.equal(bodyText.includes("secret-user@example.com"), false);
    assert.equal(bodyText.includes("01012345678"), false);
    assert.equal(bodyText.includes("secret-hash"), false);
    assert.equal(bodyText.includes("CAP-M-USER1"), false);
    assert.equal(bodyText.includes("super_admin"), false);
  });

  it("partitionFacilities3Tier unlocks nationwide search results when ignoreLocationFilter=true", () => {
    const facilities: Facility[] = [
      {
        id: "fac-mahalla",
        slug: "mahalla",
        nameAr: "مسبح المحلة",
        nameEn: "Mahalla",
        facilityType: "club_pool",
        sportSector: "swimming",
        governorate: "الغربية",
        city: "المحلة الكبرى",
        district: "المنتزه",
        addressAr: "المحلة الكبرى",
        coordinates: { lat: 30.97, lng: 31.16 },
        instapayHandle: "",
        vodafoneCashNumber: "",
        supplyStatus: "verified_active",
        subscriptionTier: "free_founding",
        isSponsored: false,
        priceLastVerifiedDaysAgo: 0,
        priceLastVerifiedDate: "اليوم",
        avgReplyMinutes: 10,
        completenessScore: 90,
        rating: 4.8,
        reviewsCount: 5,
        heroImage: "",
        badges: [],
        specialtiesAr: [],
        pricePackages: [],
        affiliatedCoachIds: [],
        monthlyMetrics: {
          profileViews: 1,
          comparisonAppearances: 0,
          verifiedWhatsappLeads: 0,
          activeSessionLedgers: 0,
        },
      },
      {
        id: "fac-cairo-far",
        slug: "cairo-club",
        nameAr: "نادي المعادي",
        nameEn: "Maadi Club",
        facilityType: "club_pool",
        sportSector: "swimming",
        governorate: "القاهرة",
        city: "المعادي",
        district: "المعادي",
        addressAr: "القاهرة",
        coordinates: { lat: 29.96, lng: 31.25 },
        instapayHandle: "",
        vodafoneCashNumber: "",
        supplyStatus: "verified_active",
        subscriptionTier: "free_founding",
        isSponsored: false,
        priceLastVerifiedDaysAgo: 0,
        priceLastVerifiedDate: "اليوم",
        avgReplyMinutes: 10,
        completenessScore: 90,
        rating: 4.9,
        reviewsCount: 12,
        heroImage: "",
        badges: [],
        specialtiesAr: [],
        pricePackages: [],
        affiliatedCoachIds: [],
        monthlyMetrics: {
          profileViews: 1,
          comparisonAppearances: 0,
          verifiedWhatsappLeads: 0,
          activeSessionLedgers: 0,
        },
      },
    ];

    // User location locked to المحلة الكبرى
    const localOnly = partitionFacilities3Tier(facilities, 0, {
      lat: 30.97,
      lng: 31.16,
      city: "المحلة الكبرى",
      isSpecified: true,
      maxDistanceKm: 25,
    });
    assert.equal(localOnly.allSorted.some((f) => f.id === "fac-cairo-far"), false);

    // Typed query -> ignoreLocationFilter: true -> Cairo club IS returned!
    const nationwide = partitionFacilities3Tier(facilities, 0, {
      lat: 30.97,
      lng: 31.16,
      city: "المحلة الكبرى",
      isSpecified: true,
      ignoreLocationFilter: true,
    });
    assert.equal(nationwide.allSorted.some((f) => f.id === "fac-cairo-far"), true);
  });
});
