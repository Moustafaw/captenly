import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { attachMemberSessionCookie, getServerCaller } from "@/lib/memberSession";
import { resolveGovernorateFromCity } from "@/lib/facilityPricing";
import { cleanPublicAddressAr } from "@/lib/maps";
import { findProhibitedMedicalKeyword } from "@/lib/medicalCompliance";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { validateImageInput } from "@/lib/server/imageValidation";
import type { AccountRole, Facility, FacilityLocation, MemberRoleClaim, VerificationEntityKind } from "@/types/captenly";

export const dynamic = "force-dynamic";

const ALLOWED_ENTITY_KINDS = new Set<VerificationEntityKind>([
  "sports_club",
  "private_facility",
  "academy_in_host_club",
  "educational_school",
]);

function normalizeEntityKind(raw: unknown): VerificationEntityKind | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim() as VerificationEntityKind;
  return ALLOWED_ENTITY_KINDS.has(trimmed) ? trimmed : undefined;
}

function slugifyAscii(input: string, fallback = "facility"): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${ascii || fallback}-${Date.now().toString(36)}-${suffix}`;
}

function normalizePhoneWa(raw?: string): string | undefined {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return undefined;
  if (digits.startsWith("20")) return digits;
  if (digits.startsWith("0")) return `2${digits}`;
  return `20${digits}`;
}

function sanitizeLocations(raw: unknown): FacilityLocation[] {
  if (!Array.isArray(raw)) return [];
  const out: FacilityLocation[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;
    const coords = item.coordinates as { lat?: unknown; lng?: unknown } | undefined;
    const lat = Number(coords?.lat);
    const lng = Number(coords?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const city = String(item.city || "").trim() || "القاهرة";
    const governorate =
      String(item.governorate || "").trim() || resolveGovernorateFromCity(city, "مصر");
    const district = String(item.district || "").trim();
    const streetAr = String(item.streetAr || "").trim();
    const addressAr =
      cleanPublicAddressAr(String(item.addressAr || "").trim()) ||
      [streetAr, district, city, governorate].filter(Boolean).join("، ");
    const labelAr = String(item.labelAr || "").trim();
    out.push({
      id:
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `loc-${Date.now()}-${i + 1}`,
      labelAr: labelAr || undefined,
      governorate,
      city,
      district,
      streetAr: streetAr || undefined,
      addressAr,
      coordinates: { lat, lng },
      googlePlaceId:
        typeof item.googlePlaceId === "string" && item.googlePlaceId.trim()
          ? item.googlePlaceId.trim()
          : undefined,
    });
  }
  return out;
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  const callerMemberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !callerMemberCode) {
    return NextResponse.json(
      { ok: false, messageAr: "يجب تسجيل الدخول أولاً لإضافة منشأتك أو أكاديميتك." },
      { status: 401 }
    );
  }

  try {
    const rl = await enforceRateLimit({
      bucket: "facility:register",
      identifier: `${callerMemberCode}:${getClientIp(request)}`,
      limit: 3,
      windowSec: 3600,
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSec);
    }

    const body = (await request.json()) as Record<string, unknown>;
    const nameAr = String(body.nameAr || "").trim();
    const verificationEntityKind = normalizeEntityKind(body.verificationEntityKind);
    const isAcademyInHostClubs =
      verificationEntityKind === "academy_in_host_club" || Boolean(body.isAcademyInHostClubs);
    const locations = sanitizeLocations(body.locations);

    if (nameAr.length < 2) {
      return NextResponse.json(
        { ok: false, messageAr: "يرجى إدخال اسم المنشأة أو الأكاديمية بشكل واضح." },
        { status: 400 }
      );
    }

    if (locations.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          messageAr:
            "تحديد الموقع الجغرافي إجباري (لتفريق الفروع والأسماء المتشابهة حسب الشارع والمدينة). حدد الموقع على الخريطة أو عبر البحث ثم أعد المحاولة.",
        },
        { status: 400 }
      );
    }

    const phone = String(body.phone || caller.phone || "").trim();
    const whatsappNumber = normalizePhoneWa(String(body.whatsappNumber || ""));
    const facebookUrl = String(body.facebookUrl || "").trim() || undefined;
    const instagramUrl = String(body.instagramUrl || "").trim() || undefined;

    if (!phone && !whatsappNumber && !facebookUrl && !instagramUrl) {
      return NextResponse.json(
        {
          ok: false,
          messageAr:
            "يرجى إدخال وسيلة تواصل واحدة على الأقل (رقم موبايل أو واتساب أو فيسبوك أو إنستاجرام).",
        },
        { status: 400 }
      );
    }

    const managerName = String(body.managerName || "").trim() || "مسؤول المنشأة";
    const roleTitleAr = String(body.roleTitleAr || "").trim() || "إدارة المنشأة";
    const publicDescriptionAr = String(body.publicDescriptionAr || "").trim() || undefined;

    const medicalCheckText = `${nameAr} ${publicDescriptionAr || ""} ${roleTitleAr}`;
    if (findProhibitedMedicalKeyword(medicalCheckText) !== null) {
      return NextResponse.json(
        {
          ok: false,
          error: "law_3_1985_prohibited_medical_claims",
          messageAr:
            "يُمنع إدراج مصطلحات العلاج الطبي أو التأهيل الطبي في بيانات التدريب الرياضي بدون ترخيص طبي موثق.",
        },
        { status: 400 }
      );
    }
    const instapayHandle = String(body.instapayHandle || "").trim();
    const rawHeroImageInput = String(body.heroImage || "").trim();
    const heroImageCheck = validateImageInput(rawHeroImageInput, { maxBytes: 1_500_000 });
    if (!heroImageCheck.ok) {
      return NextResponse.json(
        { ok: false, error: "invalid_hero_image", messageAr: "صيغة أو حجم صورة المنشأة غير صالحة." },
        { status: 400 }
      );
    }
    const heroImageInput = heroImageCheck.value;
    const updatedBasePriceEgp = Number(body.updatedBasePriceEgp) || 0;
    const commercialRegRef = String(body.commercialRegRef || "").trim() || undefined;
    const rawProofDocUrl = String(body.proofDocumentUrl || "").trim() || undefined;
    const rawProofBackDocUrl = String(body.proofBackDocumentUrl || "").trim() || undefined;
    let proofDocumentUrl: string | undefined;
    let proofBackDocumentUrl: string | undefined;
    if (rawProofDocUrl) {
      const proofCheck = validateImageInput(rawProofDocUrl, { maxBytes: 1_500_000 });
      if (!proofCheck.ok) {
        return NextResponse.json(
          { ok: false, error: "invalid_proof_document", messageAr: "صيغة أو حجم مستند التوثيق غير صالحة." },
          { status: 400 }
        );
      }
      proofDocumentUrl = proofCheck.value || undefined;
    }
    if (rawProofBackDocUrl) {
      const proofBackCheck = validateImageInput(rawProofBackDocUrl, { maxBytes: 1_500_000 });
      if (!proofBackCheck.ok) {
        return NextResponse.json(
          { ok: false, error: "invalid_proof_document", messageAr: "صيغة أو حجم مستند التوثيق الخلفي غير صالحة." },
          { status: 400 }
        );
      }
      proofBackDocumentUrl = proofBackCheck.value || undefined;
    }
    const proofNotesAr = String(body.proofNotesAr || "").trim() || undefined;

    const admin = getSupabaseAdminClient();
    const facilityId =
      caller.linkedFacilityId && caller.linkedFacilityId.trim()
        ? caller.linkedFacilityId.trim()
        : `fac-${crypto.randomUUID()}`;

    let existingFacPayload: Partial<Facility> | null = null;
    let existingFacSlug = "";
    if (caller.linkedFacilityId) {
      if (admin) {
        const { data } = await admin
          .from("captenly_facilities")
          .select("slug, payload")
          .eq("id", facilityId)
          .limit(1);
        const row = Array.isArray(data) ? (data[0] as { slug?: string; payload?: Partial<Facility> } | undefined) : undefined;
        if (row) {
          existingFacSlug = row.slug || "";
          existingFacPayload = row.payload || null;
        }
      }
      if (!existingFacPayload) {
        const pg = await withPgClient(async (client) => {
          const { rows } = await client.query(
            `select slug, payload from public.captenly_facilities where id = $1 limit 1`,
            [facilityId]
          );
          return rows[0] as { slug?: string; payload?: Partial<Facility> } | undefined;
        });
        if (pg.ok && pg.value) {
          existingFacSlug = pg.value.slug || "";
          existingFacPayload = pg.value.payload || null;
        }
      }
    }

    const primaryLoc = locations[0];

    // H-6: Duplicate check for brand-new facility submissions
    if (!existingFacPayload) {
      let duplicateFound = false;
      if (admin) {
        if (primaryLoc.googlePlaceId) {
          const { data: placeHits } = await admin
            .from("captenly_facilities")
            .select("id")
            .eq("google_place_id", primaryLoc.googlePlaceId)
            .limit(1);
          if (Array.isArray(placeHits) && placeHits.length > 0) duplicateFound = true;
        }
        if (!duplicateFound) {
          const { data: nameHits } = await admin
            .from("captenly_facilities")
            .select("id, name_ar, city")
            .eq("city", primaryLoc.city)
            .limit(50);
          if (
            Array.isArray(nameHits) &&
            nameHits.some(
              (r) =>
                String((r as { name_ar?: unknown }).name_ar || "")
                  .trim()
                  .toLowerCase() === nameAr.toLowerCase()
            )
          ) {
            duplicateFound = true;
          }
        }
      } else {
        const pgDup = await withPgClient(async (client) => {
          if (primaryLoc.googlePlaceId) {
            const res = await client.query(
              `select id from public.captenly_facilities where google_place_id = $1 limit 1`,
              [primaryLoc.googlePlaceId]
            );
            if (res.rows.length > 0) return true;
          }
          const res2 = await client.query(
            `select id from public.captenly_facilities where lower(trim(name_ar)) = lower($1) and lower(trim(city)) = lower($2) limit 1`,
            [nameAr, primaryLoc.city]
          );
          return res2.rows.length > 0;
        });
        duplicateFound = pgDup.ok && Boolean(pgDup.value);
      }
      if (duplicateFound) {
        return NextResponse.json(
          {
            ok: false,
            error: "duplicate_facility",
            messageAr: "توجد منشأة مسجلة بنفس الاسم والمدينة أو الموقع بالفعل. يمكنك تقديم طلب توثيق ملكية لها.",
          },
          { status: 409 }
        );
      }
    }
    const slug = existingFacSlug || existingFacPayload?.slug || slugifyAscii("swimming-academy", "fac");
    const existingPricePackages = Array.isArray(existingFacPayload?.pricePackages)
      ? existingFacPayload.pricePackages
      : [];
    const pricePackages =
      updatedBasePriceEgp > 0
        ? existingPricePackages.length > 0
          ? [
              { ...existingPricePackages[0], baseMonthlyEgp: updatedBasePriceEgp },
              ...existingPricePackages.slice(1),
            ]
          : [
              {
                id: `pkg-${Date.now()}`,
                nameAr: "الباقة الشهرية الأساسية (8 حصص)",
                sessionsPerWeek: 2,
                sessionsCount: 8,
                durationMinutes: 60,
                baseMonthlyEgp: updatedBasePriceEgp,
                assessmentFeeEgp: 0,
                membershipCardFeeEgp: 0,
                mandatoryKitFeeEgp: 0,
                companionFeeEgp: 0,
              },
            ]
        : existingPricePackages;

    const existingStaff = Array.isArray(existingFacPayload?.staffMembers)
      ? existingFacPayload.staffMembers
      : [];
    const hasOwnerStaff = existingStaff.some(
      (st) => st.linkedMemberCode?.toUpperCase() === callerMemberCode
    );
    const mergedStaff = hasOwnerStaff
      ? existingStaff
      : [
          {
            id: `staff-owner-${Date.now()}`,
            facilityId,
            facilityNameAr: nameAr,
            fullNameAr: managerName,
            role: "general_staff" as const,
            roleTitleAr,
            hasAccount: true,
            linkedMemberCode: callerMemberCode,
            phone: phone || caller.phone || "",
            assignedDateAr: new Date().toLocaleDateString("ar-EG"),
            isActive: true,
            invitationStatus: "accepted" as const,
          },
          ...existingStaff,
        ];

    const derivedFacilityType: Facility["facilityType"] =
      verificationEntityKind === "sports_club"
        ? "club_pool"
        : verificationEntityKind === "educational_school"
        ? "educational_school"
        : verificationEntityKind === "academy_in_host_club"
        ? "swimming_academy"
        : isAcademyInHostClubs
        ? "swimming_academy"
        : existingFacPayload?.facilityType || "club_pool";

    const isAlreadyVerified = existingFacPayload?.supplyStatus === "verified_active";
    const facility: Facility = {
      ...(existingFacPayload || {}),
      id: facilityId,
      slug,
      ownerMemberCode: existingFacPayload?.ownerMemberCode || callerMemberCode,
      nameAr,
      nameEn: existingFacPayload?.nameEn || nameAr,
      facilityType: derivedFacilityType,
      ...(verificationEntityKind
        ? { verificationEntityKind }
        : existingFacPayload?.verificationEntityKind
        ? { verificationEntityKind: existingFacPayload.verificationEntityKind }
        : {}),
      isAcademyInHostClubs,
      sportSector: "swimming",
      governorate: primaryLoc.governorate,
      city: primaryLoc.city,
      district: primaryLoc.district,
      addressAr: primaryLoc.addressAr,
      coordinates: primaryLoc.coordinates,
      locations,
      googlePlaceId: primaryLoc.googlePlaceId || existingFacPayload?.googlePlaceId,
      whatsappNumber: whatsappNumber || existingFacPayload?.whatsappNumber,
      facebookUrl: facebookUrl || existingFacPayload?.facebookUrl,
      instagramUrl: instagramUrl || existingFacPayload?.instagramUrl,
      publicDescriptionAr: publicDescriptionAr || existingFacPayload?.publicDescriptionAr,
      instapayHandle: instapayHandle || existingFacPayload?.instapayHandle || "",
      vodafoneCashNumber: existingFacPayload?.vodafoneCashNumber || "",
      supplyStatus: isAlreadyVerified ? "verified_active" : "self_listed_pending",
      subscriptionTier: existingFacPayload?.subscriptionTier || "free_founding",
      isSponsored: Boolean(existingFacPayload?.isSponsored),
      priceLastVerifiedDaysAgo: 0,
      priceLastVerifiedDate: isAlreadyVerified ? "موثقة رسمياً" : "مضافة مباشرة على كابتنلي",
      avgReplyMinutes: existingFacPayload?.avgReplyMinutes ?? 0,
      completenessScore: Math.max(85, existingFacPayload?.completenessScore ?? 85),
      rating: existingFacPayload?.rating ?? 0,
      reviewsCount: existingFacPayload?.reviewsCount ?? 0,
      heroImage: heroImageInput || existingFacPayload?.heroImage || "",
      badges: Array.isArray(existingFacPayload?.badges) ? existingFacPayload.badges : [],
      specialtiesAr:
        Array.isArray(existingFacPayload?.specialtiesAr) && existingFacPayload.specialtiesAr.length > 0
          ? existingFacPayload.specialtiesAr
          : ["تعليم السباحة للأطفال والبالغين"],
      pricePackages,
      schoolPrograms: existingFacPayload?.schoolPrograms || [],
      staffMembers: mergedStaff,
      coachRoster: existingFacPayload?.coachRoster || [],
      affiliatedCoachIds: Array.isArray(existingFacPayload?.affiliatedCoachIds)
        ? existingFacPayload.affiliatedCoachIds
        : [],
      monthlyMetrics: existingFacPayload?.monthlyMetrics || {
        profileViews: 1,
        comparisonAppearances: 0,
        verifiedWhatsappLeads: 0,
        activeSessionLedgers: 0,
      },
    };

    // 1. Persist Facility in captenly_facilities (pending review unless already verified)
    const dbRow = {
      id: facility.id,
      slug: facility.slug,
      name_ar: facility.nameAr,
      name_en: facility.nameEn,
      sport_sector: "swimming",
      supply_status: isAlreadyVerified ? "verified_claimed" : "self_listed_pending",
      city: facility.city,
      district: facility.district || "عام",
      governorate: facility.governorate,
      address_ar: facility.addressAr,
      lat: facility.coordinates.lat,
      lng: facility.coordinates.lng,
      rating: Number(facility.rating ?? 0),
      reviews_count: Number(facility.reviewsCount ?? 0),
      whatsapp_phone: facility.whatsappNumber || null,
      payload: facility,
      updated_at: new Date().toISOString(),
    };

    let facilityPersisted = false;
    if (admin) {
      const { error } = await admin.from("captenly_facilities").upsert(dbRow, { onConflict: "id" });
      if (!error) facilityPersisted = true;
    }

    if (!facilityPersisted) {
      const pg = await withPgClient(async (client) => {
        await client.query(
          `insert into public.captenly_facilities
            (id, slug, name_ar, name_en, sport_sector, supply_status, city, district, governorate, address_ar, lat, lng, rating, reviews_count, whatsapp_phone, payload, updated_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,now())
           on conflict (id) do update set
            slug = excluded.slug,
            name_ar = excluded.name_ar,
            name_en = excluded.name_en,
            city = excluded.city,
            district = excluded.district,
            governorate = excluded.governorate,
            address_ar = excluded.address_ar,
            lat = excluded.lat,
            lng = excluded.lng,
            whatsapp_phone = excluded.whatsapp_phone,
            payload = excluded.payload,
            updated_at = now()`,
          [
            dbRow.id,
            dbRow.slug,
            dbRow.name_ar,
            dbRow.name_en,
            dbRow.sport_sector,
            dbRow.supply_status,
            dbRow.city,
            dbRow.district,
            dbRow.governorate,
            dbRow.address_ar,
            dbRow.lat,
            dbRow.lng,
            dbRow.rating,
            dbRow.reviews_count,
            dbRow.whatsapp_phone,
            JSON.stringify(facility),
          ]
        );
        return true;
      });
      facilityPersisted = pg.ok;
    }

    // 2. H-6: Never auto-promote or link unverified facilities! Only link/elevate if already verified.
    const nextRole: AccountRole = isAlreadyVerified
      ? caller.role === "super_admin"
        ? "super_admin"
        : "facility_manager"
      : caller.role || "adult_athlete";

    if (isAlreadyVerified) {
      if (admin) {
        let { data: profRows } = await admin
          .from("captenly_profiles")
          .select("member_code, role, social_links")
          .eq("member_code", callerMemberCode)
          .limit(1);
        if ((!Array.isArray(profRows) || profRows.length === 0) && caller.email) {
          const emailLookup = await admin
            .from("captenly_profiles")
            .select("member_code, role, social_links")
            .eq("email", caller.email.toLowerCase())
            .limit(1);
          if (Array.isArray(emailLookup.data) && emailLookup.data.length > 0) {
            profRows = emailLookup.data;
          }
        }
        const existingProf = Array.isArray(profRows)
          ? (profRows[0] as Record<string, unknown> | undefined)
          : undefined;
        const targetCode =
          typeof existingProf?.member_code === "string" && existingProf.member_code.trim()
            ? existingProf.member_code.trim().toUpperCase()
            : callerMemberCode;
        const existingLinks =
          existingProf?.social_links && typeof existingProf.social_links === "object"
            ? (existingProf.social_links as Record<string, unknown>)
            : {};
        await admin
          .from("captenly_profiles")
          .update({
            role: nextRole,
            needs_onboarding: false,
            social_links: { ...existingLinks, _linkedFacilityId: facility.id },
            updated_at: new Date().toISOString(),
          })
          .eq("member_code", targetCode);
      } else {
        await withPgClient(async (client) => {
          await client.query(
            `update public.captenly_profiles set
               role = case when role = 'super_admin' then 'super_admin' else 'facility_manager' end,
               needs_onboarding = false,
               social_links = coalesce(social_links, '{}'::jsonb) || jsonb_build_object('_linkedFacilityId', $2::text),
               updated_at = now()
             where upper(member_code) = upper($1)`,
            [callerMemberCode, facility.id]
          );
          return true;
        });
      }
    }

    // 3. H-6: Always create a pending admin review claim for new/unverified facilities
    let optionalClaim: MemberRoleClaim | null = null;
    if (!isAlreadyVerified) {
      const claimId = `claim-${crypto.randomUUID()}`;
      const claimRow = {
        id: claimId,
        applicant_member_code: callerMemberCode,
        applicant_name_ar: managerName,
        applicant_phone: phone || caller.phone || "",
        applicant_email: caller.email || null,
        claim_type: "facility" as const,
        target_facility_id: facility.id,
        target_facility_name_ar: facility.nameAr,
        city_ar: facility.city,
        governorate_ar: facility.governorate,
        proof_document_url: proofDocumentUrl || null,
        proof_notes_ar:
          proofNotesAr ||
          `طلب شارة التوثيق الخضراء للمنشأة المسجّلة: ${facility.nameAr}${commercialRegRef ? ` | سجل/ترخيص: ${commercialRegRef}` : ""}`,
        proposed_payload: {
          facilityId: facility.id,
          slug: facility.slug,
          nameAr: facility.nameAr,
          nameEn: facility.nameEn,
          facilityType: facility.facilityType,
          ...(verificationEntityKind ? { verificationEntityKind } : {}),
          isAcademyInHostClubs,
          governorate: facility.governorate,
          city: facility.city,
          district: facility.district,
          addressAr: facility.addressAr,
          coordinates: facility.coordinates,
          locations,
          whatsappNumber: facility.whatsappNumber,
          facebookUrl: facility.facebookUrl,
          instagramUrl: facility.instagramUrl,
          instapayHandle: facility.instapayHandle,
          heroImage: facility.heroImage,
          commercialRegRef,
          ...(proofDocumentUrl ? { proofFrontUrl: proofDocumentUrl } : {}),
          ...(proofBackDocumentUrl ? { proofBackUrl: proofBackDocumentUrl } : {}),
        },
        status: "pending_review" as const,
        updated_at: new Date().toISOString(),
      };

      if (admin) {
        const { data } = await admin
          .from("captenly_role_claims")
          .upsert(claimRow, { onConflict: "id" })
          .select("*")
          .limit(1);
        if (Array.isArray(data) && data[0]) {
          optionalClaim = {
            id: String(data[0].id),
            applicantMemberCode: String(data[0].applicant_member_code),
            applicantNameAr: String(data[0].applicant_name_ar),
            applicantPhone: String(data[0].applicant_phone || ""),
            claimType: "facility",
            targetFacilityId: facility.id,
            targetFacilityNameAr: facility.nameAr,
            cityAr: facility.city,
            governorateAr: facility.governorate,
            proofDocumentUrl,
            proofNotesAr: claimRow.proof_notes_ar,
            status: "pending_review",
            createdAt: String(data[0].created_at || new Date().toISOString()),
          };
        }
      } else {
        await withPgClient(async (client) => {
          await client.query(
            `insert into public.captenly_role_claims (
              id, applicant_member_code, applicant_name_ar, applicant_phone, applicant_email,
              claim_type, target_facility_id, target_facility_name_ar, city_ar, governorate_ar,
              proof_document_url, proof_notes_ar, proposed_payload, status, updated_at
            ) values ($1,$2,$3,$4,$5,'facility',$6,$7,$8,$9,$10,$11,$12::jsonb,'pending_review',now())`,
            [
              claimRow.id,
              claimRow.applicant_member_code,
              claimRow.applicant_name_ar,
              claimRow.applicant_phone,
              claimRow.applicant_email,
              claimRow.target_facility_id,
              claimRow.target_facility_name_ar,
              claimRow.city_ar,
              claimRow.governorate_ar,
              claimRow.proof_document_url,
              claimRow.proof_notes_ar,
              JSON.stringify(claimRow.proposed_payload),
            ]
          );
          return true;
        });
      }
    }

    if (!facilityPersisted) {
      return NextResponse.json(
        {
          ok: false,
          persisted: false,
          messageAr: "تعذر حفظ بيانات المنشأة في قاعدة البيانات حالياً، يرجى المحاولة مجدداً.",
        },
        { status: 500 }
      );
    }

    if (!isAlreadyVerified) {
      return NextResponse.json({
        ok: true,
        persisted: facilityPersisted,
        pendingApproval: true,
        facility,
        role: caller.role || "adult_athlete",
        optionalClaim,
        messageAr: `تم استلام طلب تسجيل «${facility.nameAr}» بنجاح وهو قيد المراجعة من فريق كابتنلي قبل النشر وتفعيل لوحة الإدارة.`,
      });
    }

    const response = NextResponse.json({
      ok: true,
      persisted: facilityPersisted,
      pendingApproval: false,
      facility,
      linkedFacilityId: facility.id,
      role: nextRole,
      optionalClaim,
      messageAr: `تم تحديث بيانات «${facility.nameAr}» بنجاح.`,
    });

    await attachMemberSessionCookie(response, {
      memberCode: callerMemberCode,
      role: nextRole,
      email: caller.email,
      phone: phone || caller.phone,
      linkedFacilityId: facility.id,
      linkedCoachId: caller.linkedCoachId,
    });

    return response;
  } catch {
    return NextResponse.json(
      { ok: false, messageAr: "تعذر حفظ بيانات المنشأة حالياً، يرجى المحاولة مرة أخرى." },
      { status: 500 }
    );
  }
}
