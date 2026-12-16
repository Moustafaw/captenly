import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { hasFacilityStaffAccess, type ServerCallerContext } from "@/lib/memberSession";
import type { Facility } from "@/types/captenly";
import type { JobEntityType } from "@/types/jobsAndCv";

export interface AuthorizedFacilityContext {
  facilityId: string;
  nameAr: string;
  cityAr: string;
  governorateAr: string;
  addressAr: string;
  entityType: JobEntityType;
  isVerifiedEntity: boolean;
}

export function deriveJobEntityType(fac: Partial<Facility>): JobEntityType {
  if (fac.verificationEntityKind === "educational_school" || fac.facilityType === "educational_school") {
    return "school";
  }
  if (fac.verificationEntityKind === "sports_club" || fac.facilityType === "club_pool") {
    return "club";
  }
  if (fac.verificationEntityKind === "private_facility") {
    return "pool";
  }
  return "academy";
}

async function fetchFacilityRow(id: string): Promise<Record<string, unknown> | null> {
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_facilities")
        .select("id, name_ar, city, governorate, address_ar, supply_status, payload")
        .eq("id", id)
        .limit(1);
      if (!error && Array.isArray(data) && data[0]) {
        return data[0] as Record<string, unknown>;
      }
    } catch {
      // fall through
    }
  }
  const pg = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select id, name_ar, city, governorate, address_ar, supply_status, payload
       from public.captenly_facilities where id = $1 limit 1`,
      [id]
    );
    return (rows[0] as Record<string, unknown> | undefined) || null;
  });
  return pg.ok ? pg.value : null;
}

async function resolveFacilityIdForCaller(caller: ServerCallerContext): Promise<string | null> {
  if (caller.linkedFacilityId) return caller.linkedFacilityId;
  const code = (caller.memberCode || "").trim().toUpperCase();
  if (!code) return null;

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_facility_staff_memberships")
        .select("facility_id, role")
        .ilike("member_code", code)
        .eq("is_active", true)
        .eq("invitation_status", "accepted")
        .in("role", ["owner", "general_staff"])
        .limit(1);
      if (!error && Array.isArray(data) && data[0]?.facility_id) {
        return String(data[0].facility_id);
      }
    } catch {
      // fall through
    }
  }

  const pg = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select facility_id from public.captenly_facility_staff_memberships
       where upper(member_code) = upper($1)
         and is_active = true
         and invitation_status = 'accepted'
         and role in ('owner', 'general_staff')
       limit 1`,
      [code]
    );
    return rows[0]?.facility_id ? String(rows[0].facility_id) : null;
  });
  return pg.ok ? pg.value : null;
}

/**
 * Resolves and verifies that the caller owns or is accepted `general_staff`
 * of `requestedFacilityId` (or caller's active facility). Never trusts client metadata.
 */
export async function resolveAuthorizedFacilityContext(
  caller: ServerCallerContext,
  requestedFacilityId?: string | null
): Promise<AuthorizedFacilityContext | null> {
  if (!caller.authenticated) return null;

  const targetFacilityId =
    (typeof requestedFacilityId === "string" && requestedFacilityId.trim()) ||
    (await resolveFacilityIdForCaller(caller));

  if (!targetFacilityId) return null;

  const allowed = await hasFacilityStaffAccess(targetFacilityId, caller, ["general_staff"]);
  if (!allowed) return null;

  const row = await fetchFacilityRow(targetFacilityId);
  if (!row) return null;

  const payload =
    row.payload && typeof row.payload === "object"
      ? (row.payload as Partial<Facility>)
      : ({} as Partial<Facility>);

  const supplyStatus = String(row.supply_status || payload.supplyStatus || "");
  const isVerifiedEntity =
    supplyStatus === "verified_claimed" || supplyStatus === "verified_active";

  return {
    facilityId: String(row.id || targetFacilityId),
    nameAr: String(row.name_ar || payload.nameAr || "منشأة سباحة"),
    cityAr: String(row.city || payload.city || ""),
    governorateAr: String(row.governorate || payload.governorate || "القاهرة"),
    addressAr: String(row.address_ar || payload.addressAr || ""),
    entityType: deriveJobEntityType(payload),
    isVerifiedEntity,
  };
}
