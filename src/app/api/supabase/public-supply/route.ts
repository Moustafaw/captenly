import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import {
  getCallerAuthorizedFacilityIds,
  getCallerFacilityAccessRole,
  getServerCaller,
  hasFacilityStaffAccess,
  syncFacilityStaffMemberships,
  type ServerCallerContext,
} from "@/lib/memberSession";
import { findExistingCoachById } from "@/lib/server/coachDb";
import { getDeterministicCoachId } from "@/lib/coachProvisioning";
import { cleanPublicAddressAr } from "@/lib/maps";
import { findProhibitedMedicalKeyword } from "@/lib/medicalCompliance";
import { validateImageInput } from "@/lib/server/imageValidation";
import { recordAdminAuditEvent } from "@/lib/server/adminAuditLog";
import { getClientIp } from "@/lib/server/rateLimit";
import type { Coach, Facility } from "@/types/captenly";

export const dynamic = "force-dynamic";
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0", Vary: "Cookie" };
const PUBLIC_CATALOG_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300",
  Vary: "Cookie",
};

function externalizeLargeDataUrl(
  rawUrl: unknown,
  kind: "facility" | "coach" | "article",
  entityId: string,
  slot: "hero" | "avatar" | "image" | "gallery",
  index?: number
): string | undefined {
  if (typeof rawUrl !== "string") return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("data:image/") && trimmed.length > 256 && entityId) {
    const idxPart = typeof index === "number" ? `&index=${index}` : "";
    return `/api/supabase/media?kind=${kind}&id=${encodeURIComponent(entityId)}&slot=${slot}${idxPart}`;
  }
  return trimmed;
}

function sanitizeArticlePayload(raw: Record<string, unknown>): Record<string, unknown> {
  const id = typeof raw.id === "string" ? raw.id : "";
  const safeImageUrl = externalizeLargeDataUrl(raw.imageUrl, "article", id, "image");
  return safeImageUrl ? { ...raw, imageUrl: safeImageUrl } : raw;
}

function isArticleVisibleToCaller(
  raw: Record<string, unknown>,
  caller?: ServerCallerContext
): boolean {
  if (caller?.isAdmin) return true;
  const authorEntityId =
    typeof raw.authorEntityId === "string" ? raw.authorEntityId.trim() : "";
  if (
    authorEntityId &&
    caller?.authenticated &&
    ((caller.linkedCoachId && caller.linkedCoachId === authorEntityId) ||
      (caller.linkedFacilityId && caller.linkedFacilityId === authorEntityId))
  ) {
    return true;
  }
  if (raw.isPublished === false) return false;
  const st = typeof raw.status === "string" ? raw.status.trim().toLowerCase() : "published";
  return st === "published" || st === "active";
}

function sanitizePublicSocialLinks(raw: unknown): Coach["socialLinks"] {
  if (!raw || typeof raw !== "object") return undefined;
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k.startsWith("_") && typeof v === "string" && v.trim()) {
      clean[k] = v.trim();
    }
  }
  return Object.keys(clean).length > 0 ? (clean as Coach["socialLinks"]) : undefined;
}

function sanitizeFacilityAccessFields(
  facilityId: string,
  payload: Partial<Facility> & Record<string, unknown>,
  caller?: ServerCallerContext
): {
  staffMembers?: Facility["staffMembers"];
  ownerMemberCode?: string;
  coachRoster?: Facility["coachRoster"];
} {
  const rawStaff = Array.isArray(payload.staffMembers) ? payload.staffMembers : undefined;
  const rawOwnerCode =
    typeof payload.ownerMemberCode === "string" ? payload.ownerMemberCode : undefined;
  const rawCoachRoster = Array.isArray(payload.coachRoster)
    ? (payload.coachRoster as Facility["coachRoster"])
    : undefined;

  if (!caller || !caller.authenticated) {
    return { staffMembers: undefined, ownerMemberCode: undefined, coachRoster: undefined };
  }

  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  const callerEmail = (caller.email || "").trim().toLowerCase();
  const isOwner =
    caller.isAdmin ||
    (caller.linkedFacilityId && caller.linkedFacilityId === facilityId) ||
    Boolean(callerCode && rawOwnerCode && rawOwnerCode.trim().toUpperCase() === callerCode);

  const isGeneralManager = Boolean(
    callerCode &&
      rawStaff?.some(
        (st) =>
          (!st.invitationStatus || st.invitationStatus === "accepted") &&
          st.linkedMemberCode?.trim().toUpperCase() === callerCode &&
          st.role === "general_staff"
      )
  );

  if (isOwner || isGeneralManager) {
    return {
      staffMembers: rawStaff,
      ownerMemberCode: rawOwnerCode,
      coachRoster: rawCoachRoster,
    };
  }

  // Invited / accepted staff members receive ONLY their own staff record (for workspace switching),
  // never other staff members' PII (emails/phones/memberCodes).
  if (rawStaff && (callerCode || callerEmail)) {
    const selfStaffOnly = rawStaff.filter((st) => {
      const codeMatch = Boolean(
        callerCode && st.linkedMemberCode && st.linkedMemberCode.trim().toUpperCase() === callerCode
      );
      const emailMatch = Boolean(
        callerEmail && st.email && st.email.trim().toLowerCase() === callerEmail
      );
      return codeMatch || emailMatch;
    });
    if (selfStaffOnly.length > 0) {
      const isAcceptedActiveStaff = selfStaffOnly.some(
        (st) =>
          st.isActive !== false &&
          (!st.invitationStatus || st.invitationStatus === "accepted")
      );
      return {
        staffMembers: selfStaffOnly,
        ownerMemberCode: undefined,
        coachRoster: isAcceptedActiveStaff ? rawCoachRoster : undefined,
      };
    }
  }

  return { staffMembers: undefined, ownerMemberCode: undefined, coachRoster: undefined };
}

function sanitizeFacilityPoolDeskConfig(
  facilityId: string,
  payload: Partial<Facility> & Record<string, unknown>,
  caller?: ServerCallerContext
): Facility["poolDeskConfig"] | undefined {
  const rawCfg = payload.poolDeskConfig;
  if (!rawCfg) return undefined;
  if (!caller || !caller.authenticated) return undefined;

  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  const rawOwnerCode =
    typeof payload.ownerMemberCode === "string" ? payload.ownerMemberCode.trim().toUpperCase() : "";
  const rawStaff = Array.isArray(payload.staffMembers) ? payload.staffMembers : [];
  const isFacilityStaff = Boolean(
    callerCode &&
      rawStaff.some(
        (st) =>
          st.isActive !== false &&
          (!st.invitationStatus || st.invitationStatus === "accepted") &&
          st.linkedMemberCode?.trim().toUpperCase() === callerCode
      )
  );
  const hasFullAccess =
    caller.isAdmin ||
    (caller.linkedFacilityId && caller.linkedFacilityId === facilityId) ||
    Boolean(callerCode && rawOwnerCode && rawOwnerCode === callerCode) ||
    isFacilityStaff;

  if (hasFullAccess) {
    return rawCfg;
  }

  if (caller.role === "coach") {
    const ownLinks = Array.isArray(rawCfg.linkedEntities)
      ? rawCfg.linkedEntities.filter((e) => {
          const idMatch = Boolean(caller.linkedCoachId && e.linkedCoachId === caller.linkedCoachId);
          const codeMatch = Boolean(callerCode && e.linkedMemberCode?.toUpperCase() === callerCode);
          return idMatch || codeMatch;
        })
      : [];
    return {
      waterFeePerSessionEgp: rawCfg.waterFeePerSessionEgp ?? 0,
      allowOpenManualDiscount: false,
      promoCodes: [],
      linkedEntities: ownLinks,
    };
  }

  return undefined;
}

function mapFacilityRow(row: Record<string, unknown>, caller?: ServerCallerContext): Facility | null {
  const payload = (row.payload || {}) as Partial<Facility> & Record<string, unknown>;
  const sector = (payload.sportSector || row.sport_sector || "swimming") as Facility["sportSector"];
  if (sector === "fitness") return null;
  const facilityId = String(row.id || payload.id || "");
  const scopedAccess = sanitizeFacilityAccessFields(facilityId, payload, caller);
  const scopedPoolDesk = sanitizeFacilityPoolDeskConfig(facilityId, payload, caller);
  const isPrivilegedViewer = Boolean(
    caller?.isAdmin ||
      scopedAccess.ownerMemberCode ||
      (scopedAccess.staffMembers && scopedAccess.staffMembers.length > 0)
  );
  const resolvedSupplyStatus: Facility["supplyStatus"] =
    row.supply_status === "self_listed_pending"
      ? "self_listed_pending"
      : payload.supplyStatus && payload.supplyStatus !== "seeded_unclaimed"
        ? payload.supplyStatus
        : row.supply_status === "verified_claimed"
          ? "verified_active"
          : (payload.supplyStatus || "self_listed_pending");

  // H-6 / H-8: Pending facilities are never exposed in public directory until reviewed & approved.
  if (resolvedSupplyStatus === "self_listed_pending" && !isPrivilegedViewer) {
    return null;
  }

  const isVerifiedPublic =
    resolvedSupplyStatus === "verified_active" || row.supply_status === "verified_claimed";

  const cleanCity = String(row.city || payload.city || "مصر");
  const cleanDistrict = cleanPublicAddressAr(String(row.district || payload.district || "")) || "";
  const cleanAddress = cleanPublicAddressAr(String(row.address_ar || payload.addressAr || "")) || cleanCity;
  const cleanLocations = Array.isArray(payload.locations)
    ? payload.locations.map((loc) => ({
        ...loc,
        district: cleanPublicAddressAr(loc.district) || loc.district,
        addressAr: cleanPublicAddressAr(loc.addressAr) || loc.city || cleanCity,
      }))
    : undefined;
  const gallery = Array.isArray(payload.gallery)
    ? payload.gallery
        .map((g, idx) => externalizeLargeDataUrl(g, "facility", facilityId, "gallery", idx))
        .filter((g): g is string => Boolean(g))
    : undefined;

  return {
    id: facilityId,
    slug: String(row.slug || payload.slug || row.id || ""),
    nameAr: String(row.name_ar || payload.nameAr || "أكاديمية سباحة"),
    nameEn: String(row.name_en || payload.nameEn || row.name_ar || "Swimming Academy"),
    facilityType: payload.facilityType || "swimming_academy",
    ...(typeof payload.isAcademyInHostClubs === "boolean"
      ? { isAcademyInHostClubs: payload.isAcademyInHostClubs }
      : {}),
    sportSector: sector,
    governorate: String(row.governorate || payload.governorate || "مصر"),
    city: cleanCity,
    district: cleanDistrict,
    addressAr: cleanAddress,
    coordinates: {
      lat: Number(row.lat ?? payload.coordinates?.lat ?? 30.9706),
      lng: Number(row.lng ?? payload.coordinates?.lng ?? 31.1656),
    },
    ...(cleanLocations ? { locations: cleanLocations } : {}),
    whatsappNumber:
      isVerifiedPublic || isPrivilegedViewer
        ? (row.whatsapp_phone as string) || payload.whatsappNumber
        : undefined,
    facebookUrl: (row.facebook_url as string) || payload.facebookUrl,
    instagramUrl: (row.instagram_url as string) || payload.instagramUrl,
    googlePlaceId: (row.google_place_id as string) || payload.googlePlaceId,
    ...(typeof payload.publicDescriptionAr === "string"
      ? { publicDescriptionAr: cleanPublicAddressAr(payload.publicDescriptionAr) }
      : {}),
    ...(typeof payload.sourcePublicNoteAr === "string"
      ? { sourcePublicNoteAr: cleanPublicAddressAr(payload.sourcePublicNoteAr) }
      : {}),
    ...(typeof payload.scheduleSummaryAr === "string"
      ? { scheduleSummaryAr: payload.scheduleSummaryAr }
      : {}),
    ...(typeof payload.verifiedClaimDateAr === "string"
      ? { verifiedClaimDateAr: payload.verifiedClaimDateAr }
      : {}),
    isFeaturedTier: Boolean(row.is_featured_tier ?? payload.isFeaturedTier),
    instapayHandle: caller?.authenticated ? payload.instapayHandle || "" : "",
    vodafoneCashNumber: caller?.authenticated ? payload.vodafoneCashNumber || "" : "",
    supplyStatus: resolvedSupplyStatus,
    subscriptionTier: payload.subscriptionTier || "free_founding",
    isSponsored: Boolean(payload.isSponsored),
    ...(typeof payload.isSuspended === "boolean" ? { isSuspended: payload.isSuspended } : {}),
    ...(typeof payload.suspendedReasonAr === "string"
      ? { suspendedReasonAr: payload.suspendedReasonAr }
      : {}),
    priceLastVerifiedDaysAgo: payload.priceLastVerifiedDaysAgo ?? 0,
    priceLastVerifiedDate: payload.priceLastVerifiedDate || "موثق عبر كابتنلي",
    avgReplyMinutes: payload.avgReplyMinutes ?? 0,
    completenessScore: payload.completenessScore ?? 85,
    rating: Number(row.rating ?? payload.rating ?? 0),
    reviewsCount: Number(row.reviews_count ?? payload.reviewsCount ?? 0),
    heroImage:
      externalizeLargeDataUrl(payload.heroImage, "facility", facilityId, "hero") ||
      "/screens/20b781f698f9.jpg",
    ...(gallery && gallery.length > 0 ? { gallery } : {}),
    badges: Array.isArray(payload.badges) ? payload.badges : [],
    ...(payload.poolSpecs ? { poolSpecs: payload.poolSpecs } : {}),
    ...(payload.gymSpecs ? { gymSpecs: payload.gymSpecs } : {}),
    specialtiesAr: Array.isArray(payload.specialtiesAr) ? payload.specialtiesAr : ["تعليم السباحة"],
    pricePackages: Array.isArray(payload.pricePackages) ? payload.pricePackages : [],
    ...(Array.isArray(payload.schoolPrograms) ? { schoolPrograms: payload.schoolPrograms } : {}),
    ...(scopedAccess.staffMembers ? { staffMembers: scopedAccess.staffMembers } : {}),
    ...(scopedAccess.ownerMemberCode ? { ownerMemberCode: scopedAccess.ownerMemberCode } : {}),
    ...(scopedAccess.coachRoster ? { coachRoster: scopedAccess.coachRoster } : {}),
    ...(scopedPoolDesk ? { poolDeskConfig: scopedPoolDesk } : {}),
    affiliatedCoachIds: Array.isArray(payload.affiliatedCoachIds) ? payload.affiliatedCoachIds : [],
    monthlyMetrics: payload.monthlyMetrics || {
      profileViews: 0,
      comparisonAppearances: 0,
      verifiedWhatsappLeads: 0,
      activeSessionLedgers: 0,
    },
  } as Facility;
}

function mapCoachRow(row: Record<string, unknown>, caller?: ServerCallerContext): Coach | null {
  const payload = (row.payload || {}) as Partial<Coach>;
  if ((payload.sportSector || row.sport_sector) === "fitness") return null;
  if (!payload.fullNameAr && !row.full_name_ar) return null;
  const coachId = String(row.id || payload.id || "");
  const avatarUrl =
    externalizeLargeDataUrl(payload.avatarUrl, "coach", coachId, "avatar") || "";
  const isVerified = Boolean(payload.isVerifiedCoach);
  const callerCode = (caller?.memberCode || "").trim().toUpperCase();
  const storedOwnerCode = (payload.SingleCoachId || "").trim().toUpperCase();
  const isOwnerOrAdmin = Boolean(
    caller?.isAdmin ||
      (caller?.linkedCoachId && caller.linkedCoachId === coachId) ||
      (callerCode && storedOwnerCode && callerCode === storedOwnerCode)
  );

  return {
    id: coachId,
    slug: String(row.slug || payload.slug || row.id || ""),
    SingleCoachId: isOwnerOrAdmin ? payload.SingleCoachId || "" : "",
    fullNameAr: String(row.full_name_ar || payload.fullNameAr || ""),
    titleAr: String(payload.titleAr || "مدرب سباحة"),
    sportSector: (payload.sportSector || row.sport_sector || "swimming") as Coach["sportSector"],
    governorate: String(payload.governorate || "مصر"),
    city: String(row.city || payload.city || "كل مصر"),
    district: String(payload.district || ""),
    yearsExperience: Number(payload.yearsExperience ?? 0),
    bioAr: String(payload.bioAr || ""),
    avatarUrl,
    whatsappNumber: isVerified || isOwnerOrAdmin ? payload.whatsappNumber : undefined,
    facebookUrl: payload.facebookUrl,
    instagramUrl: payload.instagramUrl,
    socialLinks: sanitizePublicSocialLinks(payload.socialLinks),
    ...(Array.isArray(payload.sessionOffers) ? { sessionOffers: payload.sessionOffers } : {}),
    instapayHandle: caller?.authenticated ? payload.instapayHandle || "" : "",
    privatePackage8Egp: Number(payload.privatePackage8Egp ?? 0),
    privatePackage12Egp: Number(payload.privatePackage12Egp ?? 0),
    subscriptionTier: payload.subscriptionTier || "free_founding",
    commissionRate: 0,
    qrCodeToken: caller?.authenticated ? payload.qrCodeToken || "" : "",
    priceLastVerifiedDaysAgo: Number(payload.priceLastVerifiedDaysAgo ?? 0),
    priceLastVerifiedDate: String(payload.priceLastVerifiedDate || ""),
    rating: Number(row.rating ?? payload.rating ?? 0),
    verifiedReviewsCount: Number(row.reviews_count ?? payload.verifiedReviewsCount ?? 0),
    activeAthletesCount: Number(payload.activeAthletesCount ?? 0),
    isVerifiedCoach: isVerified,
    ...(typeof payload.isSuspended === "boolean" ? { isSuspended: payload.isSuspended } : {}),
    ...(typeof payload.suspendedReasonAr === "string"
      ? { suspendedReasonAr: payload.suspendedReasonAr }
      : {}),
    badges: Array.isArray(payload.badges) ? payload.badges : [],
    specialties: Array.isArray(payload.specialties) ? payload.specialties : [],
    affiliations: Array.isArray(payload.affiliations) ? payload.affiliations : [],
  };
}

export async function GET(request: Request) {
  let limit = 80;
  let offset = 0;
  if (request?.url) {
    try {
      const sp = new URL(request.url).searchParams;
      const rawLimit = Number(sp.get("limit"));
      const rawOffset = Number(sp.get("offset"));
      if (Number.isFinite(rawLimit) && rawLimit > 0) {
        limit = Math.min(100, Math.max(1, Math.floor(rawLimit)));
      }
      if (Number.isFinite(rawOffset) && rawOffset >= 0) {
        offset = Math.min(5000, Math.floor(rawOffset));
      }
    } catch {
      // Ignore malformed request URL in unit tests
    }
  }

  const caller = await getServerCaller();
  const responseHeaders = caller.authenticated ? NO_STORE_HEADERS : PUBLIC_CATALOG_CACHE_HEADERS;
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const facCols = "id, slug, supply_status, rating, reviews_count, whatsapp_phone, payload";
      const coachCols = "id, slug, trust_tier, rating, reviews_count, payload";
      const facQuery = admin
        .from("captenly_facilities")
        .select(facCols)
        .neq("supply_status", "seeded_unclaimed")
        .order("updated_at", { ascending: false });
      const coachQuery = admin
        .from("captenly_coaches")
        .select(coachCols)
        .order("updated_at", { ascending: false });

      const pagedFac =
        typeof facQuery.range === "function"
          ? facQuery.range(offset, offset + limit - 1)
          : facQuery.limit(limit);
      const pagedCoach =
        typeof coachQuery.range === "function"
          ? coachQuery.range(offset, offset + limit - 1)
          : coachQuery.limit(limit);

      const [
        { data: facRows, error: facErr },
        { data: coachRows, error: coachErr },
        articleRes,
      ] = await Promise.all([
        pagedFac,
        pagedCoach,
        admin
          .from("captenly_articles")
          .select("payload")
          .order("updated_at", { ascending: false })
          .limit(60),
      ]);

      if (!facErr && !coachErr) {
        const facilities = (facRows || [])
          .map((r) => mapFacilityRow(r as Record<string, unknown>, caller))
          .filter((f): f is Facility => Boolean(f));
        const coaches = (coachRows || [])
          .map((r) => mapCoachRow(r as Record<string, unknown>, caller))
          .filter((c): c is Coach => Boolean(c));
        const articles = !articleRes.error && Array.isArray(articleRes.data)
          ? articleRes.data
              .map((r) => (r as { payload: Record<string, unknown> }).payload)
              .filter(Boolean)
              .filter((a) => isArticleVisibleToCaller(a, caller))
              .map(sanitizeArticlePayload)
          : [];
        return NextResponse.json(
          { ok: true, facilities, coaches, articles, pagination: { limit, offset } },
          { headers: responseHeaders }
        );
      }
    } catch {
      // Fall through to pg fallback
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const facRes = await client.query(
      `select id, slug, supply_status, rating, reviews_count, whatsapp_phone, payload
       from public.captenly_facilities
       where supply_status <> 'seeded_unclaimed'
       order by updated_at desc
       limit $1 offset $2`,
      [limit, offset]
    );
    const coachRes = await client.query(
      `select id, slug, trust_tier, rating, reviews_count, payload
       from public.captenly_coaches
       order by updated_at desc
       limit $1 offset $2`,
      [limit, offset]
    );
    let articleRows: Record<string, unknown>[] = [];
    try {
      const artRes = await client.query(`select payload from public.captenly_articles order by updated_at desc limit 60`);
      articleRows = artRes.rows;
    } catch (err) {
      if ((err as { code?: string })?.code !== "42P01") {
        throw err;
      }
    }
    return { facRows: facRes.rows, coachRows: coachRes.rows, articleRows };
  });

  if (pgRes.ok) {
    const facilities = pgRes.value.facRows
      .map((r) => mapFacilityRow(r as Record<string, unknown>, caller))
      .filter((f): f is Facility => Boolean(f));
    const coaches = pgRes.value.coachRows
      .map((r) => mapCoachRow(r as Record<string, unknown>, caller))
      .filter((c): c is Coach => Boolean(c));
    const articles = pgRes.value.articleRows
      .map((r) => r.payload as Record<string, unknown>)
      .filter(Boolean)
      .filter((a) => isArticleVisibleToCaller(a, caller))
      .map(sanitizeArticlePayload);
    return NextResponse.json(
      { ok: true, facilities, coaches, articles, pagination: { limit, offset } },
      { headers: responseHeaders }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      facilities: [],
      coaches: [],
      articles: [],
      pagination: { limit, offset },
      reason: pgRes.errorCode || (admin ? "db_query_failed" : "supabase_not_configured"),
    },
    { headers: NO_STORE_HEADERS }
  );
}

function hasProhibitedMedicalClaims(coach: Coach): boolean {
  const hasMedicalPtBadge = Array.isArray(coach.badges)
    ? coach.badges.some((b) => b.code === "BADGE_06_MEDICAL_PT" && b.status === "active")
    : false;
  if (hasMedicalPtBadge) return false;
  const hay = `${coach.bioAr || ""} ${coach.titleAr || ""} ${(coach.specialties || [])
    .map((s) => s.nameAr)
    .join(" ")}`;
  return findProhibitedMedicalKeyword(hay) !== null;
}

function hasFacilityMedicalRosterViolation(facility: Facility): boolean {
  const hasMedicalPtBadge = Array.isArray(facility.badges)
    ? facility.badges.some((b) => b.code === "BADGE_06_MEDICAL_PT" && b.status === "active")
    : false;
  if (hasMedicalPtBadge) return false;
  const rosterText = Array.isArray(facility.coachRoster)
    ? facility.coachRoster
        .map((r) => `${r.roleTitleAr || ""} ${r.specialtyAr || ""} ${(r.certificatesAr || []).join(" ")}`)
        .join(" ")
    : "";
  const hay = `${facility.publicDescriptionAr || ""} ${rosterText}`;
  return findProhibitedMedicalKeyword(hay) !== null;
}

async function fetchExistingFacilityPayload(facilityId: string): Promise<Partial<Facility> | null> {
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data } = await admin
        .from("captenly_facilities")
        .select("payload")
        .eq("id", facilityId)
        .limit(1);
      if (Array.isArray(data) && data[0] && (data[0] as { payload?: unknown }).payload) {
        return (data[0] as { payload: Partial<Facility> }).payload;
      }
    } catch {
      // fall through
    }
  }
  const pg = await withPgClient(async (client) => {
    const { rows } = await client.query(`select payload from public.captenly_facilities where id = $1 limit 1`, [
      facilityId,
    ]);
    return (rows[0] as { payload?: Partial<Facility> } | undefined)?.payload || null;
  });
  return pg.ok ? pg.value : null;
}

async function authorizePublicSupplyPost(params: {
  caller: Awaited<ReturnType<typeof getServerCaller>>;
  facility?: Facility;
  coach?: Coach;
  article?: Record<string, unknown>;
  deleteArticleId?: string;
}): Promise<{ allowed: boolean; facilityAccessRole?: string | null }> {
  const { caller, facility, coach, article, deleteArticleId } = params;
  if (!caller.authenticated) return { allowed: false };
  if (caller.isAdmin) return { allowed: true, facilityAccessRole: "admin" };

  const admin = getSupabaseAdminClient();

  if (facility?.id) {
    const accessRole = await getCallerFacilityAccessRole(facility.id, caller);
    if (
      accessRole === "owner" ||
      accessRole === "general_staff" ||
      accessRole === "accounts_manager"
    ) {
      return { allowed: true, facilityAccessRole: accessRole };
    }
    // Never allow hijacking unverified/seeded_unclaimed or creating unreviewed facilities directly;
    // ownership claims must be submitted to /api/supabase/role-claims and approved by admin.
    return { allowed: false };
  }

  if (coach?.id) {
    let existingPayload: Partial<Coach> | null = null;
    let dbChecked = false;
    if (admin) {
      try {
        const { data, error } = await admin
          .from("captenly_coaches")
          .select("payload")
          .eq("id", coach.id)
          .limit(1);
        if (!error) {
          dbChecked = true;
          if (Array.isArray(data) && data[0]) {
            existingPayload = (data[0] as { payload?: Partial<Coach> }).payload || null;
          }
        }
      } catch {
        // fall through
      }
    }
    if (!dbChecked) {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(`select payload from public.captenly_coaches where id = $1 limit 1`, [
          coach.id,
        ]);
        return (rows[0] as { payload?: Partial<Coach> } | undefined)?.payload || null;
      });
      if (pg.ok) {
        dbChecked = true;
        existingPayload = pg.value;
      }
    }
    if (!dbChecked) {
      return { allowed: false };
    }

    const callerCodeUpper = caller.memberCode?.trim().toUpperCase();
    if (existingPayload) {
      const storedOwnerCode = existingPayload.SingleCoachId?.trim().toUpperCase();
      if (storedOwnerCode) {
        if (callerCodeUpper && storedOwnerCode === callerCodeUpper) {
          return { allowed: true };
        }
        return { allowed: false };
      }
      if (caller.linkedCoachId && caller.linkedCoachId === coach.id) {
        return { allowed: true };
      }
      return { allowed: false };
    }

    if (caller.role !== "coach" || !callerCodeUpper) {
      return { allowed: false };
    }
    const expectedCoachId = caller.linkedCoachId || getDeterministicCoachId(callerCodeUpper);
    return { allowed: coach.id === expectedCoachId };
  }

  if (deleteArticleId) {
    let authorEntityId: string | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_articles")
        .select("author_entity_id")
        .eq("id", deleteArticleId)
        .limit(1);
      if (Array.isArray(data) && data[0]) {
        authorEntityId = (data[0] as { author_entity_id?: string | null }).author_entity_id || null;
      }
    }
    if (!authorEntityId) {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select author_entity_id from public.captenly_articles where id = $1 limit 1`,
          [deleteArticleId]
        );
        return rows[0] as { author_entity_id?: string | null } | undefined;
      });
      if (pg.ok && pg.value) authorEntityId = pg.value.author_entity_id || null;
    }
    if (!authorEntityId) {
      return { allowed: false };
    }
    if (
      authorEntityId === caller.linkedCoachId ||
      authorEntityId === caller.linkedFacilityId ||
      (await hasFacilityStaffAccess(authorEntityId, caller, ["general_staff"]))
    ) {
      return { allowed: true };
    }
    return { allowed: false };
  }

  if (article?.id) {
    const id = String(article.id);
    let existingArticleFound = false;
    let existingAuthorEntityId: string | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_articles")
        .select("author_entity_id")
        .eq("id", id)
        .limit(1);
      if (Array.isArray(data) && data[0]) {
        existingArticleFound = true;
        existingAuthorEntityId =
          (data[0] as { author_entity_id?: string | null }).author_entity_id || null;
      }
    }
    if (!existingArticleFound) {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select author_entity_id from public.captenly_articles where id = $1 limit 1`,
          [id]
        );
        return rows[0] as { author_entity_id?: string | null } | undefined;
      });
      if (pg.ok && pg.value) {
        existingArticleFound = true;
        existingAuthorEntityId = pg.value.author_entity_id || null;
      }
    }

    if (existingArticleFound) {
      const ownsExisting = Boolean(
        existingAuthorEntityId &&
          (existingAuthorEntityId === caller.linkedCoachId ||
            existingAuthorEntityId === caller.linkedFacilityId ||
            (await hasFacilityStaffAccess(existingAuthorEntityId, caller, ["general_staff"])))
      );
      if (!ownsExisting) {
        return { allowed: false };
      }
    }

    const isVerifiedAuthorEntity = async (entityId: string): Promise<boolean> => {
      if (entityId === caller.linkedCoachId) {
        const c = await findExistingCoachById(entityId);
        return Boolean(c?.isVerifiedCoach);
      }
      const fac = await fetchExistingFacilityPayload(entityId);
      return fac?.supplyStatus === "verified_active";
    };

    const requestedAuthorId =
      typeof article.authorEntityId === "string" && article.authorEntityId.trim()
        ? article.authorEntityId.trim()
        : undefined;
    if (requestedAuthorId) {
      const ownsTarget =
        requestedAuthorId === caller.linkedCoachId ||
        requestedAuthorId === caller.linkedFacilityId ||
        (await hasFacilityStaffAccess(requestedAuthorId, caller, ["general_staff"]));
      if (!ownsTarget) {
        return { allowed: false };
      }
      const verified = await isVerifiedAuthorEntity(requestedAuthorId);
      return { allowed: verified };
    }

    if (caller.linkedCoachId && (await isVerifiedAuthorEntity(caller.linkedCoachId))) {
      return { allowed: true };
    }
    if (caller.linkedFacilityId && (await isVerifiedAuthorEntity(caller.linkedFacilityId))) {
      return { allowed: true };
    }
    const staffFacIds = await getCallerAuthorizedFacilityIds(caller, ["general_staff"]);
    for (const facId of staffFacIds) {
      if (await isVerifiedAuthorEntity(facId)) {
        return { allowed: true };
      }
    }
    return { allowed: false };
  }

  return { allowed: false };
}

const MAX_PUBLIC_SUPPLY_BODY_BYTES = 2_500_000;

export async function POST(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ persisted: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_PUBLIC_SUPPLY_BODY_BYTES) {
      return NextResponse.json(
        { persisted: false, error: "payload_too_large", messageAr: "حجم البيانات المرسلة يتجاوز الحد المسموح (2.5MB)." },
        { status: 413 }
      );
    }
    const body = JSON.parse(rawText) as Record<string, unknown>;
    const facility = body?.facility as Facility | undefined;
    const coach = body?.coach as Coach | undefined;
    const article = body?.article as Record<string, unknown> | undefined;
    const deleteArticleId = typeof body?.deleteArticleId === "string" ? body.deleteArticleId : undefined;

    if (!facility?.id && !coach?.id && !article?.id && !deleteArticleId) {
      return NextResponse.json({ persisted: false, error: "missing_entity" }, { status: 400 });
    }

    if (facility?.id) {
      if (facility.heroImage) {
        const heroCheck = validateImageInput(facility.heroImage, { maxBytes: 1_500_000 });
        if (!heroCheck.ok) {
          return NextResponse.json({ persisted: false, error: "invalid_image" }, { status: 400 });
        }
      }
      const rawGallery = (facility as unknown as { gallery?: unknown }).gallery;
      if (Array.isArray(rawGallery)) {
        if (rawGallery.length > 20) {
          return NextResponse.json({ persisted: false, error: "gallery_limit_exceeded" }, { status: 400 });
        }
        for (const item of rawGallery) {
          if (item) {
            const gCheck = validateImageInput(item, { maxBytes: 1_500_000 });
            if (!gCheck.ok) {
              return NextResponse.json({ persisted: false, error: "invalid_gallery_image" }, { status: 400 });
            }
          }
        }
      }
      if (
        (Array.isArray(facility.pricePackages) && facility.pricePackages.length > 40) ||
        (Array.isArray(facility.schoolPrograms) && facility.schoolPrograms.length > 40) ||
        (Array.isArray(facility.staffMembers) && facility.staffMembers.length > 50) ||
        (Array.isArray(facility.poolDeskConfig?.promoCodes) && facility.poolDeskConfig.promoCodes.length > 50)
      ) {
        return NextResponse.json({ persisted: false, error: "array_limit_exceeded" }, { status: 400 });
      }
    }

    if (coach?.id && coach.avatarUrl) {
      const avatarCheck = validateImageInput(coach.avatarUrl, { maxBytes: 1_000_000 });
      if (!avatarCheck.ok) {
        return NextResponse.json({ persisted: false, error: "invalid_avatar_image" }, { status: 400 });
      }
    }

    if (article?.id && typeof article.imageUrl === "string" && article.imageUrl.trim()) {
      const articleImgCheck = validateImageInput(article.imageUrl, { maxBytes: 1_500_000 });
      if (!articleImgCheck.ok) {
        return NextResponse.json({ persisted: false, error: "invalid_article_image" }, { status: 400 });
      }
    }

    const authz = await authorizePublicSupplyPost({
      caller,
      facility,
      coach,
      article,
      deleteArticleId,
    });
    if (!authz.allowed) {
      return NextResponse.json({ persisted: false, error: "forbidden" }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();

    if (facility?.id) {
      if (hasFacilityMedicalRosterViolation(facility)) {
        return NextResponse.json(
          {
            persisted: false,
            error: "law_3_1985_prohibited_medical_claims",
            messageAr:
              "مخالف لقانون 3 لسنة 1985: لا يُسمح بعبارات العلاج أو التأهيل الطبي في بيانات المنشأة أو قائمة المدربين بدون ترخيص علاج طبيعي موثق.",
          },
          { status: 400 }
        );
      }

      let safeFacility: Facility = facility;
      let existingForMeta: Partial<Facility> | null = null;
      // H-1: Non-admins use strict per-role allowlists; never change ownerMemberCode, ratings, badges, or supplyStatus
      if (!caller.isAdmin) {
        const existing = await fetchExistingFacilityPayload(facility.id);
        if (!existing) {
          return NextResponse.json({ persisted: false, error: "forbidden" }, { status: 403 });
        }
        existingForMeta = existing;
        if (authz.facilityAccessRole === "accounts_manager") {
          safeFacility = {
            ...(existing as Facility),
            pricePackages: Array.isArray(facility.pricePackages)
              ? facility.pricePackages
              : existing.pricePackages || [],
            schoolPrograms: facility.schoolPrograms ?? existing.schoolPrograms,
            poolDeskConfig: facility.poolDeskConfig
              ? {
                  ...(existing.poolDeskConfig || { waterFeePerSessionEgp: 0, linkedEntities: [] }),
                  waterFeePerSessionEgp:
                    typeof facility.poolDeskConfig.waterFeePerSessionEgp === "number"
                      ? facility.poolDeskConfig.waterFeePerSessionEgp
                      : existing.poolDeskConfig?.waterFeePerSessionEgp ?? 0,
                  allowOpenManualDiscount:
                    typeof facility.poolDeskConfig.allowOpenManualDiscount === "boolean"
                      ? facility.poolDeskConfig.allowOpenManualDiscount
                      : Boolean(existing.poolDeskConfig?.allowOpenManualDiscount),
                  promoCodes: Array.isArray(facility.poolDeskConfig.promoCodes)
                    ? facility.poolDeskConfig.promoCodes
                    : existing.poolDeskConfig?.promoCodes || [],
                  linkedEntities: existing.poolDeskConfig?.linkedEntities || [],
                  planRequests: existing.poolDeskConfig?.planRequests || [],
                }
              : existing.poolDeskConfig,
            instapayHandle: facility.instapayHandle ?? existing.instapayHandle ?? "",
            vodafoneCashNumber: facility.vodafoneCashNumber ?? existing.vodafoneCashNumber ?? "",
            priceLastVerifiedDaysAgo: 0,
          };
        } else {
          const isOwnerRole = authz.facilityAccessRole === "owner";
          safeFacility = {
            ...(existing as Facility),
            nameAr: typeof facility.nameAr === "string" && facility.nameAr.trim() ? facility.nameAr.trim() : existing.nameAr || "منشأة سباحة",
            nameEn: typeof facility.nameEn === "string" && facility.nameEn.trim() ? facility.nameEn.trim() : existing.nameEn || "Swimming Facility",
            facilityType: facility.facilityType || existing.facilityType || "swimming_academy",
            ...(typeof facility.isAcademyInHostClubs === "boolean"
              ? { isAcademyInHostClubs: facility.isAcademyInHostClubs }
              : {}),
            governorate: typeof facility.governorate === "string" && facility.governorate.trim() ? facility.governorate.trim() : existing.governorate || "مصر",
            city: typeof facility.city === "string" && facility.city.trim() ? facility.city.trim() : existing.city || "مصر",
            district: typeof facility.district === "string" ? facility.district : existing.district || "",
            addressAr: typeof facility.addressAr === "string" ? facility.addressAr : existing.addressAr || "",
            coordinates:
              facility.coordinates &&
              Number.isFinite(facility.coordinates.lat) &&
              Number.isFinite(facility.coordinates.lng)
                ? facility.coordinates
                : existing.coordinates || { lat: 30.0444, lng: 31.2357 },
            ...(Array.isArray(facility.locations) ? { locations: facility.locations } : {}),
            whatsappNumber: facility.whatsappNumber !== undefined ? facility.whatsappNumber : existing.whatsappNumber,
            facebookUrl: facility.facebookUrl !== undefined ? facility.facebookUrl : existing.facebookUrl,
            instagramUrl: facility.instagramUrl !== undefined ? facility.instagramUrl : existing.instagramUrl,
            publicDescriptionAr:
              facility.publicDescriptionAr !== undefined
                ? facility.publicDescriptionAr
                : existing.publicDescriptionAr,
            scheduleSummaryAr:
              facility.scheduleSummaryAr !== undefined
                ? facility.scheduleSummaryAr
                : existing.scheduleSummaryAr,
            heroImage:
              typeof facility.heroImage === "string" && facility.heroImage.trim()
                ? facility.heroImage.trim()
                : existing.heroImage || "",
            ...(facility.poolSpecs ? { poolSpecs: facility.poolSpecs } : {}),
            ...(facility.gymSpecs ? { gymSpecs: facility.gymSpecs } : {}),
            specialtiesAr: Array.isArray(facility.specialtiesAr)
              ? facility.specialtiesAr
              : existing.specialtiesAr || [],
            pricePackages: Array.isArray(facility.pricePackages)
              ? facility.pricePackages
              : existing.pricePackages || [],
            schoolPrograms: facility.schoolPrograms ?? existing.schoolPrograms,
            coachRoster: Array.isArray(facility.coachRoster)
              ? facility.coachRoster
              : existing.coachRoster,
            affiliatedCoachIds: Array.isArray(facility.affiliatedCoachIds)
              ? facility.affiliatedCoachIds
              : existing.affiliatedCoachIds || [],
            poolDeskConfig: facility.poolDeskConfig
              ? {
                  ...facility.poolDeskConfig,
                  planRequests: existing.poolDeskConfig?.planRequests || [],
                }
              : existing.poolDeskConfig,
            // H-1: Only owner can update staffMembers or payment handles
            staffMembers: isOwnerRole ? (facility.staffMembers ?? existing.staffMembers) : existing.staffMembers,
            instapayHandle: isOwnerRole
              ? (facility.instapayHandle ?? existing.instapayHandle ?? "")
              : (existing.instapayHandle ?? ""),
            vodafoneCashNumber: isOwnerRole
              ? (facility.vodafoneCashNumber ?? existing.vodafoneCashNumber ?? "")
              : (existing.vodafoneCashNumber ?? ""),
            // Server-authoritative immutable fields for non-admins
            ownerMemberCode: existing.ownerMemberCode,
            badges: existing.badges || [],
            supplyStatus:
              existing.supplyStatus === "verified_active" ? "verified_active" : "self_listed_pending",
            subscriptionTier: existing.subscriptionTier || "free_founding",
            isSponsored: Boolean(existing.isSponsored),
            isFeaturedTier: Boolean(existing.isFeaturedTier),
            rating: Number(existing.rating ?? 0),
            reviewsCount: Number(existing.reviewsCount ?? 0),
            monthlyMetrics: existing.monthlyMetrics || {
              profileViews: 0,
              comparisonAppearances: 0,
              verifiedWhatsappLeads: 0,
              activeSessionLedgers: 0,
            },
          };
        }
      }

      let existingFacSlug = "";
      if (admin) {
        const { data: slugRows } = await admin
          .from("captenly_facilities")
          .select("slug")
          .eq("id", safeFacility.id)
          .limit(1);
        if (Array.isArray(slugRows) && slugRows[0] && typeof (slugRows[0] as { slug?: unknown }).slug === "string") {
          existingFacSlug = (slugRows[0] as { slug: string }).slug;
        }
      }

      const sportSector =
        safeFacility.sportSector === "fitness" || safeFacility.sportSector === "both"
          ? safeFacility.sportSector
          : "swimming";
      const supplyStatus =
        safeFacility.supplyStatus === "seeded_unclaimed"
          ? "seeded_unclaimed"
          : safeFacility.supplyStatus === "verified_active"
            ? "verified_claimed"
            : "self_listed_pending";
      const resolvedSlug = existingFacSlug || safeFacility.slug || safeFacility.id;
      const payloadWithStableSlug: Facility = { ...safeFacility, slug: resolvedSlug };
      const row = {
        id: safeFacility.id,
        slug: resolvedSlug,
        name_ar: safeFacility.nameAr || "منشأة سباحة",
        name_en: safeFacility.nameEn || safeFacility.nameAr || "Swimming Facility",
        sport_sector: sportSector,
        supply_status: supplyStatus,
        city: safeFacility.city || "مصر",
        district: safeFacility.district || "عام",
        governorate: safeFacility.governorate || "مصر",
        address_ar: safeFacility.addressAr || "",
        lat: Number(safeFacility.coordinates?.lat ?? 30.0444),
        lng: Number(safeFacility.coordinates?.lng ?? 31.2357),
        rating: Number(caller.isAdmin ? (safeFacility.rating ?? 4.8) : (existingForMeta?.rating ?? 0)),
        reviews_count: Number(
          caller.isAdmin ? (safeFacility.reviewsCount ?? 0) : (existingForMeta?.reviewsCount ?? 0)
        ),
        whatsapp_phone: safeFacility.whatsappNumber || null,
        payload: payloadWithStableSlug,
        updated_at: new Date().toISOString(),
      };

      let lastError: string | undefined;
      let facilityPersisted = false;
      if (admin) {
        const { error } = await admin.from("captenly_facilities").upsert(row, { onConflict: "id" });
        if (!error) facilityPersisted = true;
        else lastError = error.message || error.code || "supabase_error";
      }

      let pgFacErrorCode: string | undefined;
      if (!facilityPersisted) {
        const pgRes = await withPgClient(async (client) => {
          await client.query(
            `insert into public.captenly_facilities
              (id, slug, name_ar, name_en, sport_sector, supply_status, city, district, governorate, address_ar, lat, lng, rating, reviews_count, whatsapp_phone, payload, updated_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,now())
             on conflict (id) do update set
              slug = coalesce(nullif(public.captenly_facilities.slug, ''), excluded.slug),
              name_ar = excluded.name_ar,
              name_en = excluded.name_en,
              sport_sector = excluded.sport_sector,
              supply_status = excluded.supply_status,
              city = excluded.city,
              district = excluded.district,
              governorate = excluded.governorate,
              address_ar = excluded.address_ar,
              lat = excluded.lat,
              lng = excluded.lng,
              rating = excluded.rating,
              reviews_count = excluded.reviews_count,
              whatsapp_phone = excluded.whatsapp_phone,
              payload = excluded.payload,
              updated_at = now()`,
            [
              row.id,
              row.slug,
              row.name_ar,
              row.name_en,
              row.sport_sector,
              row.supply_status,
              row.city,
              row.district,
              row.governorate,
              row.address_ar,
              row.lat,
              row.lng,
              row.rating,
              row.reviews_count,
              row.whatsapp_phone,
              JSON.stringify(payloadWithStableSlug),
            ]
          );
          return true;
        });
        facilityPersisted = pgRes.ok;
        if (!pgRes.ok) pgFacErrorCode = pgRes.errorCode;
      }

      if (facilityPersisted) {
        await syncFacilityStaffMemberships(
          row.id,
          payloadWithStableSlug.ownerMemberCode,
          payloadWithStableSlug.staffMembers
        ).catch(() => {});
        if (caller.isAdmin) {
          await recordAdminAuditEvent({
            actorEmail: caller.email,
            actorMemberCode: caller.memberCode,
            actorIp: getClientIp(request),
            action: "admin_upsert_facility",
            targetType: "facility",
            targetId: row.id,
            details: { supplyStatus: row.supply_status },
          });
        }
        return NextResponse.json({ persisted: true, type: "facility" });
      }
      return NextResponse.json(
        {
          persisted: false,
          type: "facility",
          error: pgFacErrorCode || lastError || "db_error",
          messageAr: "تعذر حفظ بيانات أو صورة المنشأة على الخادم حالياً.",
        },
        { status: !admin && pgFacErrorCode === "db_not_configured" ? 503 : 500 }
      );
    }

    if (coach?.id) {
      if (hasProhibitedMedicalClaims(coach)) {
        return NextResponse.json(
          {
            persisted: false,
            error: "law_3_1985_prohibited_medical_claims",
            messageAr:
              "مخالف لقانون 3 لسنة 1985: لا يُسمح بعبارات العلاج أو التأهيل الطبي بدون شارة ترخيص علاج طبيعي موثقة.",
          },
          { status: 400 }
        );
      }
      let safeCoach: Coach = coach;
      const existingCoach = await findExistingCoachById(coach.id);
      if (!caller.isAdmin) {
        const callerCodeUpper = caller.memberCode?.trim().toUpperCase();
        const canonicalId = existingCoach
          ? coach.id
          : caller.linkedCoachId || (callerCodeUpper ? getDeterministicCoachId(callerCodeUpper) : coach.id);
        safeCoach = {
          ...coach,
          id: canonicalId,
          SingleCoachId: existingCoach?.SingleCoachId || callerCodeUpper || "",
          slug: existingCoach?.slug || coach.slug || canonicalId,
          isVerifiedCoach: Boolean(existingCoach?.isVerifiedCoach),
          badges: existingCoach?.badges || [],
          rating: existingCoach ? existingCoach.rating : 0,
          verifiedReviewsCount: existingCoach ? existingCoach.verifiedReviewsCount : 0,
          activeAthletesCount: existingCoach ? existingCoach.activeAthletesCount : 0,
        };
      } else if (existingCoach?.slug) {
        safeCoach = { ...coach, slug: existingCoach.slug };
      }
      const sportSector =
        safeCoach.sportSector === "fitness" || safeCoach.sportSector === "both"
          ? safeCoach.sportSector
          : "swimming";
      const trustTier = safeCoach.isVerifiedCoach ? "verified_6_badges" : "self_registered";
      const row = {
        id: safeCoach.id,
        slug: safeCoach.slug || safeCoach.id,
        full_name_ar: safeCoach.fullNameAr || "كابتن سباحة",
        city: safeCoach.city || "مصر",
        sport_sector: sportSector,
        trust_tier: trustTier,
        rating: Number(safeCoach.rating ?? 0),
        reviews_count: Number(safeCoach.verifiedReviewsCount ?? 0),
        payload: safeCoach,
        updated_at: new Date().toISOString(),
      };

      let lastCoachError: string | undefined;
      let coachPersisted = false;
      if (admin) {
        const { error } = await admin.from("captenly_coaches").upsert(row, { onConflict: "id" });
        if (!error) coachPersisted = true;
        else lastCoachError = error.message || error.code || "supabase_error";
      }

      let pgCoachErrorCode: string | undefined;
      if (!coachPersisted) {
        const pgRes = await withPgClient(async (client) => {
          await client.query(
            `insert into public.captenly_coaches
              (id, slug, full_name_ar, city, sport_sector, trust_tier, rating, reviews_count, payload, updated_at)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,now())
             on conflict (id) do update set
              slug = coalesce(nullif(public.captenly_coaches.slug, ''), excluded.slug),
              full_name_ar = excluded.full_name_ar,
              city = excluded.city,
              sport_sector = excluded.sport_sector,
              trust_tier = excluded.trust_tier,
              rating = excluded.rating,
              reviews_count = excluded.reviews_count,
              payload = excluded.payload,
              updated_at = now()`,
            [
              row.id,
              row.slug,
              row.full_name_ar,
              row.city,
              row.sport_sector,
              row.trust_tier,
              row.rating,
              row.reviews_count,
              JSON.stringify(safeCoach),
            ]
          );
          return true;
        });
        coachPersisted = pgRes.ok;
        if (!pgRes.ok) pgCoachErrorCode = pgRes.errorCode;
      }

      if (coachPersisted) {
        if (caller.isAdmin) {
          await recordAdminAuditEvent({
            actorEmail: caller.email,
            actorMemberCode: caller.memberCode,
            actorIp: getClientIp(request),
            action: "admin_upsert_coach",
            targetType: "coach",
            targetId: row.id,
            details: { isVerifiedCoach: safeCoach.isVerifiedCoach },
          });
        }
        return NextResponse.json({ persisted: true, type: "coach" });
      }
      return NextResponse.json(
        {
          persisted: false,
          type: "coach",
          error: pgCoachErrorCode || lastCoachError || "db_error",
          messageAr: "تعذر حفظ بيانات أو صورة الكابتن على الخادم حالياً.",
        },
        { status: !admin && pgCoachErrorCode === "db_not_configured" ? 503 : 500 }
      );
    }

    if (deleteArticleId) {
      let deleted = false;
      if (admin) {
        const { error } = await admin.from("captenly_articles").delete().eq("id", deleteArticleId);
        if (!error) deleted = true;
      }
      if (!deleted) {
        const pgRes = await withPgClient(async (client) => {
          await client.query(`delete from public.captenly_articles where id = $1`, [deleteArticleId]);
          return true;
        });
        deleted = pgRes.ok;
      }
      if (deleted && caller.isAdmin) {
        await recordAdminAuditEvent({
          actorEmail: caller.email,
          actorMemberCode: caller.memberCode,
          actorIp: getClientIp(request),
          action: "admin_delete_article",
          targetType: "article",
          targetId: deleteArticleId,
        });
      }
      return NextResponse.json({ persisted: deleted, type: "article_delete" });
    }

    if (article?.id) {
      const id = String(article.id);
      const row = {
        id,
        slug: String(article.slug || id),
        title_ar: String(article.titleAr || "مقال تدريبي"),
        category_ar: String(article.categoryAr || "تعليم السباحة"),
        author_entity_id: typeof article.authorEntityId === "string" ? article.authorEntityId : null,
        payload: article,
        updated_at: new Date().toISOString(),
      };
      if (admin) {
        const { error } = await admin.from("captenly_articles").upsert(row, { onConflict: "id" });
        if (!error) return NextResponse.json({ persisted: true, type: "article" });
      }
      const pgRes = await withPgClient(async (client) => {
        await client.query(
          `insert into public.captenly_articles (id, slug, title_ar, category_ar, author_entity_id, payload, updated_at)
           values ($1,$2,$3,$4,$5,$6::jsonb,now())
           on conflict (id) do update set
             slug = excluded.slug,
             title_ar = excluded.title_ar,
             category_ar = excluded.category_ar,
             author_entity_id = excluded.author_entity_id,
             payload = excluded.payload,
             updated_at = now()`,
          [row.id, row.slug, row.title_ar, row.category_ar, row.author_entity_id, JSON.stringify(article)]
        );
        return true;
      });
      return NextResponse.json({ persisted: pgRes.ok, type: "article" });
    }

    return NextResponse.json({ persisted: false });
  } catch {
    return NextResponse.json({ persisted: false, reason: "invalid_payload" }, { status: 400 });
  }
}
