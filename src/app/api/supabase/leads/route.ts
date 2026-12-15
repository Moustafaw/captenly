import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller, hasFacilityStaffAccess } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { countHttpUrls, parseJsonBodyBounded, readBoundedNumber, readEnum, readTrimmedString } from "@/lib/server/apiValidation";

export const runtime = "nodejs";

function mapLeadRow(row: Record<string, unknown>) {
  return {
    id: String(row.id || `lead-${Date.now()}`),
    facilityId: String(row.facility_id || ""),
    facilityNameAr: String(row.facility_name_ar || ""),
    memberCode: typeof row.member_code === "string" ? row.member_code : undefined,
    memberNameAr: String(row.member_name_ar || "متدرب"),
    phone: typeof row.phone === "string" ? row.phone : "",
    packageNameAr: String(row.package_name_ar || ""),
    estimatedTotalEgp: row.estimated_total_egp ? Number(row.estimated_total_egp) : undefined,
    status: String(row.status || "whatsapp_initiated"),
    notes: typeof row.notes === "string" ? row.notes : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : new Date().toISOString(),
  };
}

export async function GET(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ ok: false, error: "unauthorized", leads: [] }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const targetId = (searchParams.get("targetId") || "").trim();
  const memberCode = (searchParams.get("memberCode") || "").trim().toUpperCase();

  if (!caller.isAdmin) {
    if (targetId) {
      const canReadTarget =
        caller.linkedCoachId === targetId ||
        caller.linkedFacilityId === targetId ||
        (await hasFacilityStaffAccess(targetId, caller));
      if (!canReadTarget) {
        return NextResponse.json({ ok: false, error: "forbidden", leads: [] }, { status: 403 });
      }
    } else if (memberCode) {
      if (!caller.memberCode || caller.memberCode.toUpperCase() !== memberCode) {
        return NextResponse.json({ ok: false, error: "forbidden", leads: [] }, { status: 403 });
      }
    } else {
      return NextResponse.json({ ok: false, error: "forbidden", leads: [] }, { status: 403 });
    }
  }

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      let query = admin
        .from("captenly_leads")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(80);
      if (targetId) {
        query = query.eq("facility_id", targetId);
      } else if (memberCode) {
        query = query.eq("member_code", memberCode);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        return NextResponse.json({
          ok: true,
          leads: data.map((r) => mapLeadRow(r as Record<string, unknown>)),
        });
      }
    } catch {
      // fall through to pg
    }
  }

  const pgRes = await withPgClient(async (client) => {
    if (targetId) {
      const { rows } = await client.query(
        `select * from public.captenly_leads where facility_id = $1 order by created_at desc limit 80`,
        [targetId]
      );
      return rows;
    }
    if (memberCode) {
      const { rows } = await client.query(
        `select * from public.captenly_leads where upper(coalesce(member_code, '')) = $1 order by created_at desc limit 80`,
        [memberCode]
      );
      return rows;
    }
    const { rows } = await client.query(
      `select * from public.captenly_leads order by created_at desc limit 80`
    );
    return rows;
  });

  if (pgRes.ok) {
    return NextResponse.json({
      ok: true,
      leads: pgRes.value.map((r) => mapLeadRow(r as Record<string, unknown>)),
    });
  }

  return NextResponse.json({ ok: false, leads: [] });
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = await enforceRateLimit({
    bucket: "supabase:leads",
    identifier: ip,
    limit: 20,
    windowSec: 60,
    failClosed: true,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSec);
  }

  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ persisted: false, reason: "unauthorized" }, { status: 401 });
  }

  if (caller.memberCode) {
    const memberRl = await enforceRateLimit({
      bucket: "supabase:leads:member",
      identifier: caller.memberCode.toUpperCase(),
      limit: 10,
      windowSec: 300,
      failClosed: true,
    });
    if (!memberRl.allowed) {
      return rateLimitExceededResponse(memberRl.retryAfterSec);
    }
  }

  try {
    const parsedBody = await parseJsonBodyBounded(request, 64 * 1024);
    if (!parsedBody.ok) {
      return NextResponse.json({ persisted: false, reason: parsedBody.error }, { status: parsedBody.status });
    }
    const body = parsedBody.data;
    const facilityId = readTrimmedString(body.facilityId, { maxLength: 120 });
    if (!facilityId) {
      return NextResponse.json({ persisted: false, reason: "missing_facility_id" }, { status: 400 });
    }

    const rawNotes = readTrimmedString(body.notes, { maxLength: 1000 }) || null;
    if (rawNotes && countHttpUrls(rawNotes) > 2) {
      return NextResponse.json(
        { persisted: false, reason: "too_many_links", messageAr: "يُمنع تضمين أكثر من رابطين في الملاحظات." },
        { status: 400 }
      );
    }

    const boundedEstimate = readBoundedNumber(body.estimatedTotalEgp, {
      min: 0,
      max: 1_000_000,
      round: true,
    });

    const resolvedMemberCode =
      caller.isAdmin && body.memberCode
        ? readTrimmedString(body.memberCode, { maxLength: 64, toUpperCase: true })
        : caller.memberCode || null;
    const allowedStatuses = new Set(["pending", "whatsapp_initiated"]);
    const rawStatus = readTrimmedString(body.status) || "whatsapp_initiated";
    const status = caller.isAdmin ? rawStatus : readEnum(rawStatus, allowedStatuses, "whatsapp_initiated");
    const row = {
      facility_id: facilityId,
      facility_name_ar: readTrimmedString(body.facilityNameAr, { maxLength: 160 }) || null,
      member_code: resolvedMemberCode,
      member_name_ar: readTrimmedString(body.memberNameAr, { maxLength: 120 }) || null,
      phone: readTrimmedString(body.phone, { maxLength: 30 }) || null,
      package_name_ar: readTrimmedString(body.packageNameAr, { maxLength: 160 }) || null,
      estimated_total_egp: boundedEstimate,
      status,
      notes: rawNotes,
    };

    const admin = getSupabaseAdminClient();
    if (admin) {
      const { error } = await admin.from("captenly_leads").insert(row);
      if (!error) return NextResponse.json({ persisted: true });
    }

    const pgRes = await withPgClient(async (client) => {
      await client.query(
        `insert into public.captenly_leads
          (facility_id, facility_name_ar, member_code, member_name_ar, phone, package_name_ar, estimated_total_egp, status, notes)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          row.facility_id,
          row.facility_name_ar,
          row.member_code,
          row.member_name_ar,
          row.phone,
          row.package_name_ar,
          row.estimated_total_egp,
          row.status,
          row.notes,
        ]
      );
      return true;
    });

    return NextResponse.json({ persisted: pgRes.ok });
  } catch {
    return NextResponse.json({ persisted: false, reason: "invalid_payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const rl = await enforceRateLimit({
    bucket: "supabase:leads:patch",
    identifier: getClientIp(request),
    limit: 30,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSec);
  }

  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const facilityId = typeof body?.facilityId === "string" ? body.facilityId.trim() : "";
    const status = typeof body?.status === "string" ? body.status.trim() : "";
    const notes = typeof body?.notes === "string" ? body.notes.trim() : undefined;

    const allowedStatuses = new Set([
      "pending",
      "whatsapp_initiated",
      "contacted",
      "accepted",
      "declined",
      "converted",
    ]);

    if (!id || !facilityId || !allowedStatuses.has(status)) {
      return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400 });
    }

    const canUpdateTarget =
      caller.isAdmin ||
      caller.linkedCoachId === facilityId ||
      caller.linkedFacilityId === facilityId ||
      (await hasFacilityStaffAccess(facilityId, caller));

    if (!canUpdateTarget) {
      return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    }

    const patchPayload: { status: string; notes?: string } = { status };
    if (notes !== undefined) {
      patchPayload.notes = notes;
    }

    const admin = getSupabaseAdminClient();
    if (admin) {
      try {
        const { data, error } = await admin
          .from("captenly_leads")
          .update(patchPayload)
          .eq("id", id)
          .eq("facility_id", facilityId)
          .select("*")
          .maybeSingle();

        if (!error && data) {
          return NextResponse.json({
            ok: true,
            lead: mapLeadRow(data as Record<string, unknown>),
          });
        }
      } catch {
        // fall through to pg
      }
    }

    const pgRes = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `update public.captenly_leads
         set status = $1,
             notes = case when $2::text is not null then $2::text else notes end
         where id::text = $3 and facility_id = $4
         returning *`,
        [status, notes ?? null, id, facilityId]
      );
      return rows;
    });

    if (pgRes.ok && pgRes.value[0]) {
      return NextResponse.json({
        ok: true,
        lead: mapLeadRow(pgRes.value[0] as Record<string, unknown>),
      });
    }

    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400 });
  }
}
