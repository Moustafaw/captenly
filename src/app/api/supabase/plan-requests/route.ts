import { NextResponse } from "next/server";
import type { Facility, FacilityPlanRequest } from "@/types/captenly";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller, hasFacilityStaffAccess } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
const ALLOWED_REQUESTED_TIERS = new Set(["facility_pro", "prepaid_leads"]);
const ALLOWED_PAYMENT_METHODS = new Set(["instapay", "vodafone_cash", "bank_transfer"]);

interface FacilityRowShape {
  id: string;
  name_ar?: string;
  subscription_tier?: string;
  payload?: Partial<Facility>;
}

async function fetchFacilityById(
  facilityId: string,
  admin: ReturnType<typeof getSupabaseAdminClient>
): Promise<{ ok: boolean; row: FacilityRowShape | null; errorCode?: string }> {
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_facilities")
        .select("id, name_ar, subscription_tier, payload")
        .eq("id", facilityId)
        .maybeSingle();
      if (!error) {
        return { ok: true, row: (data as FacilityRowShape | null) || null };
      }
    } catch {
      // fall through
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select id, name_ar, subscription_tier, payload from public.captenly_facilities where id = $1 limit 1`,
      [facilityId]
    );
    return (rows[0] as FacilityRowShape | undefined) || null;
  });

  return pgRes.ok
    ? { ok: true, row: pgRes.value }
    : { ok: false, row: null, errorCode: pgRes.errorCode };
}

async function fetchAllFacilitiesForPlanRequests(
  admin: ReturnType<typeof getSupabaseAdminClient>
): Promise<{ ok: boolean; rows: FacilityRowShape[]; errorCode?: string }> {
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_facilities")
        .select("id, name_ar, subscription_tier, payload")
        .limit(500);
      if (!error && Array.isArray(data)) {
        return { ok: true, rows: data as FacilityRowShape[] };
      }
    } catch {
      // fall through
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select id, name_ar, subscription_tier, payload from public.captenly_facilities limit 500`
    );
    return rows as FacilityRowShape[];
  });

  return pgRes.ok
    ? { ok: true, rows: pgRes.value }
    : { ok: false, rows: [], errorCode: pgRes.errorCode };
}

async function updateFacilityPlanData(
  params: {
    facilityId: string;
    nextPayload: Partial<Facility>;
    nextSubscriptionTier?: string;
  },
  admin: ReturnType<typeof getSupabaseAdminClient>
): Promise<{ ok: boolean; reason?: string }> {
  const nowIso = new Date().toISOString();
  if (admin) {
    try {
      const patch: Record<string, unknown> = {
        payload: params.nextPayload,
        updated_at: nowIso,
      };
      if (params.nextSubscriptionTier) {
        patch.subscription_tier = params.nextSubscriptionTier;
      }
      const { error } = await admin
        .from("captenly_facilities")
        .update(patch)
        .eq("id", params.facilityId);
      if (!error) return { ok: true };
    } catch {
      // fall through
    }
  }

  const pgRes = await withPgClient(async (client) => {
    if (params.nextSubscriptionTier) {
      await client.query(
        `update public.captenly_facilities
         set payload = $2::jsonb, subscription_tier = $3, updated_at = now()
         where id = $1`,
        [params.facilityId, JSON.stringify(params.nextPayload), params.nextSubscriptionTier]
      );
    } else {
      await client.query(
        `update public.captenly_facilities
         set payload = $2::jsonb, updated_at = now()
         where id = $1`,
        [params.facilityId, JSON.stringify(params.nextPayload)]
      );
    }
    return true;
  });

  return pgRes.ok ? { ok: true } : { ok: false, reason: pgRes.errorCode };
}

export async function GET(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json(
      { ok: false, items: [], error: "unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { searchParams } = new URL(request.url);
  const facilityId = (searchParams.get("facilityId") || "").trim();
  const admin = getSupabaseAdminClient();

  if (caller.isAdmin && !facilityId) {
    const allRes = await fetchAllFacilitiesForPlanRequests(admin);
    if (!allRes.ok) {
      return NextResponse.json(
        { ok: false, items: [], error: allRes.errorCode || "db_unavailable" },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const items: FacilityPlanRequest[] = [];
    for (const row of allRes.rows) {
      const list = row.payload?.poolDeskConfig?.planRequests;
      if (Array.isArray(list)) {
        for (const req of list) {
          items.push({
            ...req,
            facilityId: req.facilityId || row.id,
            facilityNameAr: req.facilityNameAr || row.name_ar || row.payload?.nameAr || row.id,
          });
        }
      }
    }
    items.sort((a, b) => (b.createdAtIso || "").localeCompare(a.createdAtIso || ""));
    return NextResponse.json(
      { ok: true, items, totalCount: items.length },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (!facilityId) {
    return NextResponse.json(
      { ok: false, items: [], error: "missing_facility_id" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const allowed = caller.isAdmin || (await hasFacilityStaffAccess(facilityId, caller));
  if (!allowed) {
    return NextResponse.json(
      { ok: false, items: [], error: "forbidden" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const facRes = await fetchFacilityById(facilityId, admin);
  if (!facRes.ok) {
    return NextResponse.json(
      { ok: false, items: [], error: facRes.errorCode || "db_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
  if (!facRes.row) {
    return NextResponse.json(
      { ok: true, items: [], subscriptionTier: "free_founding" },
      { headers: NO_STORE_HEADERS }
    );
  }

  const items = Array.isArray(facRes.row.payload?.poolDeskConfig?.planRequests)
    ? [...facRes.row.payload.poolDeskConfig.planRequests].sort((a, b) =>
        (b.createdAtIso || "").localeCompare(a.createdAtIso || "")
      )
    : [];
  const subscriptionTier =
    facRes.row.payload?.subscriptionTier || facRes.row.subscription_tier || "free_founding";

  return NextResponse.json(
    { ok: true, items, subscriptionTier },
    { headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await enforceRateLimit({
    bucket: "plan_requests_post",
    identifier: caller.memberCode || caller.email || getClientIp(request),
    limit: 10,
    windowSec: 3600,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSec);
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const facilityId = typeof body?.facilityId === "string" ? body.facilityId.trim() : "";
    const requestedTier = typeof body?.requestedTier === "string" ? body.requestedTier.trim() : "";
    const paymentMethod = typeof body?.paymentMethod === "string" ? body.paymentMethod.trim() : "";
    const referenceNumber =
      typeof body?.referenceNumber === "string" ? body.referenceNumber.trim().slice(0, 80) : "";
    const amountEgp = Number(body?.amountEgp || 0);
    const noteAr = typeof body?.noteAr === "string" ? body.noteAr.trim().slice(0, 400) : "";

    if (
      !facilityId ||
      !ALLOWED_REQUESTED_TIERS.has(requestedTier) ||
      !ALLOWED_PAYMENT_METHODS.has(paymentMethod) ||
      referenceNumber.length < 3 ||
      !Number.isFinite(amountEgp) ||
      amountEgp <= 0
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "invalid_payload",
          messageAr: "يرجى استيفاء الباقة المطلوبة، وسيلة التحويل، رقم المرجع، والمبلغ بشكل صحيح.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const allowed =
      caller.isAdmin ||
      (await hasFacilityStaffAccess(facilityId, caller, ["general_staff", "accounts_manager"]));
    if (!allowed) {
      return NextResponse.json(
        { ok: false, error: "forbidden", messageAr: "غير مصرح بتقديم طلب ترقية لهذه المنشأة." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const admin = getSupabaseAdminClient();
    const facRes = await fetchFacilityById(facilityId, admin);
    if (!facRes.ok || !facRes.row) {
      return NextResponse.json(
        { ok: false, error: facRes.errorCode || "facility_not_found" },
        { status: facRes.ok ? 404 : 503, headers: NO_STORE_HEADERS }
      );
    }

    const existingPayload = facRes.row.payload || {};
    const existingCfg = existingPayload.poolDeskConfig || {
      waterFeePerSessionEgp: 0,
      allowOpenManualDiscount: false,
      promoCodes: [],
      linkedEntities: [],
    };
    const existingRequests = Array.isArray(existingCfg.planRequests)
      ? existingCfg.planRequests
      : [];

    const newReq: FacilityPlanRequest = {
      id: `plan-req-${Date.now()}`,
      facilityId,
      facilityNameAr: facRes.row.name_ar || existingPayload.nameAr || facilityId,
      requestedTier: requestedTier as FacilityPlanRequest["requestedTier"],
      amountEgp,
      paymentMethod: paymentMethod as FacilityPlanRequest["paymentMethod"],
      referenceNumber,
      ...(noteAr ? { noteAr } : {}),
      status: "pending_review",
      requestedByMemberCode: caller.memberCode || caller.email || "FACILITY_OWNER",
      createdAtIso: new Date().toISOString(),
    };

    const nextPayload: Partial<Facility> = {
      ...existingPayload,
      poolDeskConfig: {
        ...existingCfg,
        planRequests: [newReq, ...existingRequests].slice(0, 50),
        lastUpdatedIso: new Date().toISOString(),
      },
    };

    const upd = await updateFacilityPlanData({ facilityId, nextPayload }, admin);
    if (!upd.ok) {
      return NextResponse.json(
        { ok: false, error: upd.reason || "db_error" },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, request: newReq },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  if (!caller.isAdmin) {
    return NextResponse.json(
      { ok: false, error: "forbidden", messageAr: "اعتماد ترقيات الباقات متاح لإدارة المنصة فقط." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const facilityId = typeof body?.facilityId === "string" ? body.facilityId.trim() : "";
    const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
    const decision = typeof body?.decision === "string" ? body.decision.trim() : "";
    const reviewNoteAr =
      typeof body?.reviewNoteAr === "string" ? body.reviewNoteAr.trim().slice(0, 400) : "";

    if (!facilityId || !requestId || (decision !== "approved" && decision !== "rejected")) {
      return NextResponse.json(
        { ok: false, error: "invalid_payload" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const admin = getSupabaseAdminClient();
    const facRes = await fetchFacilityById(facilityId, admin);
    if (!facRes.ok || !facRes.row) {
      return NextResponse.json(
        { ok: false, error: facRes.errorCode || "facility_not_found" },
        { status: facRes.ok ? 404 : 503, headers: NO_STORE_HEADERS }
      );
    }

    const existingPayload = facRes.row.payload || {};
    const existingCfg = existingPayload.poolDeskConfig || {
      waterFeePerSessionEgp: 0,
      allowOpenManualDiscount: false,
      promoCodes: [],
      linkedEntities: [],
    };
    const existingRequests = Array.isArray(existingCfg.planRequests)
      ? existingCfg.planRequests
      : [];

    const target = existingRequests.find((r) => r.id === requestId);
    if (!target) {
      return NextResponse.json(
        { ok: false, error: "request_not_found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const reviewedAtIso = new Date().toISOString();
    const updatedTarget: FacilityPlanRequest = {
      ...target,
      status: decision,
      reviewedAtIso,
      ...(reviewNoteAr ? { reviewNoteAr } : {}),
    };

    const nextSubscriptionTier =
      decision === "approved"
        ? target.requestedTier
        : existingPayload.subscriptionTier ||
          (facRes.row.subscription_tier as Facility["subscriptionTier"]) ||
          "free_founding";

    const nextPayload: Partial<Facility> = {
      ...existingPayload,
      subscriptionTier: nextSubscriptionTier,
      poolDeskConfig: {
        ...existingCfg,
        planRequests: existingRequests.map((r) => (r.id === requestId ? updatedTarget : r)),
        lastUpdatedIso: reviewedAtIso,
      },
    };

    const upd = await updateFacilityPlanData(
      {
        facilityId,
        nextPayload,
        ...(decision === "approved" ? { nextSubscriptionTier } : {}),
      },
      admin
    );
    if (!upd.ok) {
      return NextResponse.json(
        { ok: false, error: upd.reason || "db_error" },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, request: updatedTarget, subscriptionTier: nextSubscriptionTier },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}
