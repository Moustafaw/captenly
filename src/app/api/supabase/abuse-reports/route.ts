import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller, hasFacilityStaffAccess } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
const ALLOWED_TARGET_TYPES = new Set(["facility", "coach", "ledger", "swimmer", "other"]);
const ALLOWED_STATUSES = new Set(["open", "investigating", "resolved", "dismissed"]);

export interface AbuseReportRecord {
  id: string;
  reporterMemberCode: string | null;
  targetEntityType: string;
  targetEntityId: string;
  reasonAr: string;
  status: string;
  slaDueAt: string | null;
  createdAt: string | null;
  resolvedAt: string | null;
}

function mapAbuseReportRow(row: Record<string, unknown>): AbuseReportRecord {
  return {
    id: String(row.id || ""),
    reporterMemberCode:
      typeof row.reporter_member_code === "string" ? row.reporter_member_code : null,
    targetEntityType: String(row.target_entity_type || "other"),
    targetEntityId: String(row.target_entity_id || ""),
    reasonAr: String(row.reason_ar || ""),
    status: String(row.status || "open"),
    slaDueAt: row.sla_due_at ? String(row.sla_due_at) : null,
    createdAt: row.created_at ? String(row.created_at) : null,
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
  };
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
  const statusFilter = (searchParams.get("status") || "").trim();
  const targetEntityId = (searchParams.get("targetEntityId") || "").trim();

  if (!caller.isAdmin && facilityId) {
    const allowed = await hasFacilityStaffAccess(facilityId, caller);
    if (!allowed) {
      return NextResponse.json(
        { ok: false, items: [], error: "forbidden" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
  }

  const callerIdentity = caller.memberCode || caller.email || "";
  const admin = getSupabaseAdminClient();

  if (admin) {
    try {
      let query = admin
        .from("captenly_abuse_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);

      if (statusFilter && ALLOWED_STATUSES.has(statusFilter)) {
        query = query.eq("status", statusFilter);
      }
      if (targetEntityId) {
        query = query.eq("target_entity_id", targetEntityId);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        let items = data.map((r) => mapAbuseReportRow(r as Record<string, unknown>));
        if (!caller.isAdmin) {
          if (facilityId) {
            items = items.filter(
              (r) =>
                r.targetEntityId === facilityId ||
                (callerIdentity && r.reporterMemberCode === callerIdentity)
            );
          } else {
            items = items.filter(
              (r) => Boolean(callerIdentity) && r.reporterMemberCode === callerIdentity
            );
          }
        }
        return NextResponse.json(
          { ok: true, items, totalCount: items.length, source: "supabase" },
          { headers: NO_STORE_HEADERS }
        );
      }
    } catch {
      // fall through to PG fallback
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select id, reporter_member_code, target_entity_type, target_entity_id, reason_ar, status, sla_due_at, created_at, resolved_at
       from public.captenly_abuse_reports
       order by created_at desc
       limit 200`
    );
    let items = rows.map((r) => mapAbuseReportRow(r as Record<string, unknown>));
    if (statusFilter && ALLOWED_STATUSES.has(statusFilter)) {
      items = items.filter((r) => r.status === statusFilter);
    }
    if (targetEntityId) {
      items = items.filter((r) => r.targetEntityId === targetEntityId);
    }
    if (!caller.isAdmin) {
      if (facilityId) {
        items = items.filter(
          (r) =>
            r.targetEntityId === facilityId ||
            (callerIdentity && r.reporterMemberCode === callerIdentity)
        );
      } else {
        items = items.filter(
          (r) => Boolean(callerIdentity) && r.reporterMemberCode === callerIdentity
        );
      }
    }
    return items;
  });

  if (pgRes.ok) {
    return NextResponse.json(
      { ok: true, items: pgRes.value, totalCount: pgRes.value.length, source: "pg" },
      { headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: false, items: [], error: pgRes.errorCode || "db_unavailable" },
    { status: 503, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", messageAr: "يرجى تسجيل الدخول لإرسال البلاغ." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await enforceRateLimit({
    bucket: "abuse_reports_post",
    identifier: caller.memberCode || caller.email || getClientIp(request),
    limit: 10,
    windowSec: 3600,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSec);
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const rawType = typeof body?.targetEntityType === "string" ? body.targetEntityType.trim() : "facility";
    const targetEntityType = ALLOWED_TARGET_TYPES.has(rawType) ? rawType : "other";
    const targetEntityId =
      typeof body?.targetEntityId === "string" ? body.targetEntityId.trim().slice(0, 120) : "";
    const reasonAr =
      typeof body?.reasonAr === "string" ? body.reasonAr.trim().slice(0, 1000) : "";

    if (!targetEntityId || reasonAr.length < 5) {
      return NextResponse.json(
        {
          ok: false,
          error: "invalid_payload",
          messageAr: "يرجى تحديد الجهة المعنية وكتابة تفاصيل واضحة لا تقل عن 5 أحرف.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const reporterMemberCode = caller.memberCode || caller.email || "AUTH_USER";
    const slaDueIso = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const admin = getSupabaseAdminClient();

    if (admin) {
      try {
        const { data, error } = await admin
          .from("captenly_abuse_reports")
          .insert({
            reporter_member_code: reporterMemberCode,
            target_entity_type: targetEntityType,
            target_entity_id: targetEntityId,
            reason_ar: reasonAr,
            status: "open",
            sla_due_at: slaDueIso,
          })
          .select("*")
          .single();

        if (!error && data) {
          return NextResponse.json(
            { ok: true, report: mapAbuseReportRow(data as Record<string, unknown>) },
            { status: 201, headers: NO_STORE_HEADERS }
          );
        }
      } catch {
        // fall through to PG fallback
      }
    }

    const pgRes = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `insert into public.captenly_abuse_reports
          (reporter_member_code, target_entity_type, target_entity_id, reason_ar, status, sla_due_at)
         values ($1, $2, $3, $4, 'open', $5::timestamptz)
         returning id, reporter_member_code, target_entity_type, target_entity_id, reason_ar, status, sla_due_at, created_at, resolved_at`,
        [reporterMemberCode, targetEntityType, targetEntityId, reasonAr, slaDueIso]
      );
      return rows[0] ? mapAbuseReportRow(rows[0] as Record<string, unknown>) : null;
    });

    if (pgRes.ok && pgRes.value) {
      return NextResponse.json(
        { ok: true, report: pgRes.value },
        { status: 201, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: false, error: !pgRes.ok ? pgRes.errorCode : "db_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS }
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

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status = typeof body?.status === "string" ? body.status.trim() : "";

    if (!id || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { ok: false, error: "invalid_payload", messageAr: "حالة البلاغ أو معرّفه غير صالح." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const admin = getSupabaseAdminClient();
    let existingRow: Record<string, unknown> | null = null;

    if (admin) {
      try {
        const { data, error } = await admin
          .from("captenly_abuse_reports")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (!error) existingRow = (data as Record<string, unknown> | null) || null;
      } catch {
        // fall through to PG
      }
    }

    if (!existingRow) {
      const pgFind = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select * from public.captenly_abuse_reports where id = $1 limit 1`,
          [id]
        );
        return (rows[0] as Record<string, unknown> | undefined) || null;
      });
      if (pgFind.ok) existingRow = pgFind.value;
    }

    if (!existingRow) {
      return NextResponse.json(
        { ok: false, error: "not_found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (!caller.isAdmin) {
      const targetFacId = String(existingRow.target_entity_id || "");
      const hasFacAccess = targetFacId ? await hasFacilityStaffAccess(targetFacId, caller) : false;
      const facilityAllowedStatus = status === "investigating" || status === "resolved";
      if (!hasFacAccess || !facilityAllowedStatus) {
        return NextResponse.json(
          { ok: false, error: "forbidden" },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const resolvedAt =
      status === "resolved" || status === "dismissed" ? new Date().toISOString() : null;

    if (admin) {
      try {
        const { data, error } = await admin
          .from("captenly_abuse_reports")
          .update({ status, resolved_at: resolvedAt })
          .eq("id", id)
          .select("*")
          .single();
        if (!error && data) {
          return NextResponse.json(
            { ok: true, report: mapAbuseReportRow(data as Record<string, unknown>) },
            { headers: NO_STORE_HEADERS }
          );
        }
      } catch {
        // fall through to PG
      }
    }

    const pgUpdate = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `update public.captenly_abuse_reports
         set status = $2, resolved_at = $3::timestamptz
         where id = $1
         returning id, reporter_member_code, target_entity_type, target_entity_id, reason_ar, status, sla_due_at, created_at, resolved_at`,
        [id, status, resolvedAt]
      );
      return rows[0] ? mapAbuseReportRow(rows[0] as Record<string, unknown>) : null;
    });

    if (pgUpdate.ok && pgUpdate.value) {
      return NextResponse.json(
        { ok: true, report: pgUpdate.value },
        { headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: false, error: !pgUpdate.ok ? pgUpdate.errorCode : "db_unavailable" },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_payload" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}
