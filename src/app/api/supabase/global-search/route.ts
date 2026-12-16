import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { sanitizeFilterToken } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { isMissingRelationError } from "@/lib/server/dbHelpers";

export const dynamic = "force-dynamic";
const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" };

export interface GlobalSearchFacilityItem {
  id: string;
  slug: string;
  nameAr: string;
  city: string;
  governorate: string;
  isVerified: boolean;
  heroImage?: string;
  href: string;
}

export interface GlobalSearchCoachItem {
  id: string;
  slug: string;
  fullNameAr: string;
  titleAr: string;
  city: string;
  isVerified: boolean;
  avatarUrl?: string;
  href: string;
}

export interface GlobalSearchMemberItem {
  id: string;
  displayNameAr: string;
  role: string;
  roleLabelAr: string;
  city: string;
  avatarUrl?: string;
  href: string;
}

const ROLE_LABELS_AR: Record<string, string> = {
  adult_athlete: "سبّاح / عضو",
  parent: "ولي أمر",
  coach: "كابتن سباحة",
  facility_manager: "إدارة منشأة / نادي",
};

function obfuscatePublicMemberId(memberCode: string): string {
  return crypto.createHash("sha256").update(memberCode.toUpperCase()).digest("hex").slice(0, 12);
}

function sanitizeAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/") || trimmed.startsWith("https://")) return trimmed;
  return undefined;
}

export async function GET(request: NextRequest) {
  const rl = await enforceRateLimit({
    bucket: "supabase:global-search",
    identifier: getClientIp(request),
    limit: 60,
    windowSec: 60,
  });
  if (!rl.allowed) return rateLimitExceededResponse(rl.retryAfterSec);

  const rawQ = (request.nextUrl.searchParams.get("q") || "").trim();
  const safeQ = sanitizeFilterToken(rawQ).slice(0, 80);
  if (safeQ.length < 2) {
    return NextResponse.json(
      { ok: true, facilities: [], coaches: [], members: [] },
      { headers: CACHE_HEADERS }
    );
  }

  const qLower = safeQ.toLowerCase();
  const admin = getSupabaseAdminClient();

  let facilities: GlobalSearchFacilityItem[] = [];
  let coaches: GlobalSearchCoachItem[] = [];
  let members: GlobalSearchMemberItem[] = [];

  if (admin) {
    try {
      const pattern = `%${safeQ}%`;
      const [facRes, coachRes, profRes] = await Promise.all([
        admin
          .from("captenly_facilities")
          .select("id, slug, name_ar, city, governorate, supply_status, payload")
          .neq("supply_status", "self_listed_pending")
          .or(`name_ar.ilike.${pattern},name_en.ilike.${pattern},city.ilike.${pattern},governorate.ilike.${pattern}`)
          .limit(12),
        admin
          .from("captenly_coaches")
          .select("id, slug, full_name_ar, city, trust_tier, payload")
          .or(`full_name_ar.ilike.${pattern},city.ilike.${pattern}`)
          .limit(12),
        admin
          .from("captenly_profiles")
          .select("member_code, full_name_ar, role, city, avatar_url, needs_onboarding, social_links")
          .neq("role", "super_admin")
          .eq("needs_onboarding", false)
          .or(`full_name_ar.ilike.${pattern},city.ilike.${pattern}`)
          .limit(12),
      ]);

      if (!facRes.error && Array.isArray(facRes.data)) {
        facilities = facRes.data
          .filter((r) => {
            const p = (r.payload || {}) as { isSuspended?: boolean };
            return !p.isSuspended;
          })
          .map((r) => {
            const p = (r.payload || {}) as { heroImage?: string; supplyStatus?: string };
            const slug = String(r.slug || r.id || "");
            return {
              id: String(r.id || ""),
              slug,
              nameAr: String(r.name_ar || ""),
              city: String(r.city || ""),
              governorate: String(r.governorate || ""),
              isVerified:
                r.supply_status === "verified_claimed" || p.supplyStatus === "verified_active",
              heroImage: sanitizeAvatarUrl(p.heroImage),
              href: `/academy/${slug}`,
            };
          })
          .slice(0, 6);
      }

      const seenCoachIds = new Set<string>();
      if (!coachRes.error && Array.isArray(coachRes.data)) {
        coaches = coachRes.data
          .map((r) => {
            const p = (r.payload || {}) as {
              titleAr?: string;
              avatarUrl?: string;
              isVerifiedCoach?: boolean;
            };
            const id = String(r.id || "");
            const slug = String(r.slug || id);
            seenCoachIds.add(id);
            return {
              id,
              slug,
              fullNameAr: String(r.full_name_ar || ""),
              titleAr: String(p.titleAr || "مدرب سباحة"),
              city: String(r.city || ""),
              isVerified: Boolean(p.isVerifiedCoach || r.trust_tier === "verified_coach"),
              avatarUrl: sanitizeAvatarUrl(p.avatarUrl),
              href: `/c/${slug}`,
            };
          })
          .slice(0, 6);
      }

      if (!profRes.error && Array.isArray(profRes.data)) {
        const coachSlugById = new Map(coaches.map((c) => [c.id, c.href]));
        members = profRes.data
          .filter((r) => {
            const name = String(r.full_name_ar || "").trim();
            if (!name || name === "زائر كابتنلي" || name === "عضو كابتنلي") return false;
            const mc = String(r.member_code || "");
            return name.toLowerCase().includes(qLower) || String(r.city || "").toLowerCase().includes(qLower) || mc.toUpperCase() === safeQ.toUpperCase();
          })
          .map((r) => {
            const mc = String(r.member_code || "");
            const role = String(r.role || "adult_athlete");
            const links = (r.social_links && typeof r.social_links === "object"
              ? r.social_links
              : {}) as { _linkedCoachId?: string };
            const linkedCoachId = typeof links._linkedCoachId === "string" ? links._linkedCoachId : "";
            const href =
              linkedCoachId && coachSlugById.has(linkedCoachId)
                ? (coachSlugById.get(linkedCoachId) as string)
                : role === "coach"
                ? `/coaches`
                : role === "facility_manager"
                ? `/explore?q=${encodeURIComponent(String(r.full_name_ar || ""))}`
                : `/explore?q=${encodeURIComponent(String(r.city || r.full_name_ar || ""))}`;

            return {
              id: `mem-${obfuscatePublicMemberId(mc)}`,
              displayNameAr: String(r.full_name_ar || ""),
              role,
              roleLabelAr: ROLE_LABELS_AR[role] || "عضو كابتنلي",
              city: String(r.city || "مصر"),
              avatarUrl: sanitizeAvatarUrl(r.avatar_url),
              href,
            };
          })
          .slice(0, 6);
      }

      if (isMissingRelationError(facRes.error) && isMissingRelationError(profRes.error)) {
        return NextResponse.json({ ok: true, facilities: [], coaches: [], members: [] }, { headers: CACHE_HEADERS });
      }
    } catch {
      // fallback to pg cleanly
    }
  } else {
    const pg = await withPgClient(async (client) => {
      const likePattern = `%${safeQ}%`;
      const [facQ, coachQ, profQ] = await Promise.all([
        client.query(
          `select id, slug, name_ar, city, governorate, supply_status, payload
           from public.captenly_facilities
           where supply_status <> 'self_listed_pending'
             and (name_ar ilike $1 or name_en ilike $1 or city ilike $1 or governorate ilike $1)
           limit 6`,
          [likePattern]
        ),
        client.query(
          `select id, slug, full_name_ar, city, trust_tier, payload
           from public.captenly_coaches
           where full_name_ar ilike $1 or city ilike $1
           limit 6`,
          [likePattern]
        ),
        client.query(
          `select member_code, full_name_ar, role, city, avatar_url
           from public.captenly_profiles
           where role <> 'super_admin' and coalesce(needs_onboarding, false) = false
             and (full_name_ar ilike $1 or city ilike $1 or upper(member_code) = upper($2))
           limit 6`,
          [likePattern, safeQ]
        ),
      ]);
      return {
        facRows: facQ.rows as Record<string, unknown>[],
        coachRows: coachQ.rows as Record<string, unknown>[],
        profRows: profQ.rows as Record<string, unknown>[],
      };
    });

    if (pg.ok) {
      facilities = pg.value.facRows.map((r) => {
        const slug = String(r.slug || r.id || "");
        return {
          id: String(r.id || ""),
          slug,
          nameAr: String(r.name_ar || ""),
          city: String(r.city || ""),
          governorate: String(r.governorate || ""),
          isVerified: r.supply_status === "verified_claimed",
          href: `/academy/${slug}`,
        };
      });
      coaches = pg.value.coachRows.map((r) => {
        const p = (r.payload || {}) as { titleAr?: string; isVerifiedCoach?: boolean };
        const id = String(r.id || "");
        const slug = String(r.slug || id);
        return {
          id,
          slug,
          fullNameAr: String(r.full_name_ar || ""),
          titleAr: String(p.titleAr || "مدرب سباحة"),
          city: String(r.city || ""),
          isVerified: Boolean(p.isVerifiedCoach || r.trust_tier === "verified_coach"),
          href: `/c/${slug}`,
        };
      });
      members = pg.value.profRows
        .filter((r) => String(r.full_name_ar || "").trim() && String(r.full_name_ar || "") !== "زائر كابتنلي")
        .map((r) => {
          const role = String(r.role || "adult_athlete");
          return {
            id: `mem-${obfuscatePublicMemberId(String(r.member_code || ""))}`,
            displayNameAr: String(r.full_name_ar || ""),
            role,
            roleLabelAr: ROLE_LABELS_AR[role] || "عضو كابتنلي",
            city: String(r.city || "مصر"),
            avatarUrl: sanitizeAvatarUrl(r.avatar_url),
            href: role === "coach" ? "/coaches" : `/explore?q=${encodeURIComponent(String(r.full_name_ar || ""))}`,
          };
        });
    }
  }

  return NextResponse.json(
    { ok: true, facilities, coaches, members },
    { headers: CACHE_HEADERS }
  );
}
