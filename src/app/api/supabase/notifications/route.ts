import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import {
  getCallerAuthorizedFacilityIds,
  getServerCaller,
  type ServerCallerContext,
} from "@/lib/memberSession";
import { getDeterministicCoachId } from "@/lib/coachProvisioning";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

async function hasNotificationRelationship(
  caller: ServerCallerContext,
  targetMemberCode: string,
  admin: ReturnType<typeof getSupabaseAdminClient>
): Promise<boolean> {
  const targetUpper = targetMemberCode.trim().toUpperCase();
  if (!targetUpper) return false;

  const callerCode = (caller.memberCode || "").trim().toUpperCase();
  const callerCoachId =
    caller.linkedCoachId ||
    (caller.role === "coach" && callerCode ? getDeterministicCoachId(callerCode) : undefined);
  const authorizedFacilityIds = await getCallerAuthorizedFacilityIds(caller, [
    "general_staff",
    "subscriptions_manager",
  ]);
  const facList = Array.from(authorizedFacilityIds);

  if (facList.length === 0 && !callerCoachId) {
    return false;
  }

  if (admin) {
    try {
      // 1. Swimmer/parent enrolled in caller's facility or coach ledger
      const { data: ledgerRows } = await admin
        .from("captenly_session_ledgers")
        .select("facility_id, coach_id, member_code")
        .eq("member_code", targetUpper)
        .limit(50);
      if (
        Array.isArray(ledgerRows) &&
        ledgerRows.some((r) => {
          const fId = typeof r.facility_id === "string" ? r.facility_id : "";
          const cId = typeof r.coach_id === "string" ? r.coach_id : "";
          return Boolean((fId && authorizedFacilityIds.has(fId)) || (callerCoachId && cId === callerCoachId));
        })
      ) {
        return true;
      }

      // 2. Swimmer who submitted a join lead to caller's facility
      if (facList.length > 0) {
        const { data: leadRows } = await admin
          .from("captenly_leads")
          .select("facility_id")
          .eq("member_code", targetUpper)
          .in("facility_id", facList)
          .limit(1);
        if (Array.isArray(leadRows) && leadRows.length > 0) {
          return true;
        }

        // 3. Target is a staff member inside caller's facility
        const { data: facRows } = await admin
          .from("captenly_facilities")
          .select("id, payload")
          .in("id", facList);
        if (
          Array.isArray(facRows) &&
          facRows.some((f) => {
            const p = (f.payload || {}) as {
              ownerMemberCode?: string;
              staffMembers?: Array<{ linkedMemberCode?: string }>;
            };
            if (p.ownerMemberCode && p.ownerMemberCode.trim().toUpperCase() === targetUpper) {
              return true;
            }
            return Array.isArray(p.staffMembers)
              ? p.staffMembers.some(
                  (st) => st.linkedMemberCode && st.linkedMemberCode.trim().toUpperCase() === targetUpper
                )
              : false;
          })
        ) {
          return true;
        }
      }

      // 4. Linked host/academy relationship via captenly_facility_links
      if (callerCoachId || facList.length > 0) {
        const { data: linkRows } = await admin
          .from("captenly_facility_links")
          .select("facility_id, linked_coach_id, linked_member_code")
          .limit(200);
        if (Array.isArray(linkRows)) {
          for (const l of linkRows) {
            const lFac = typeof l.facility_id === "string" ? l.facility_id : "";
            const lCoach = typeof l.linked_coach_id === "string" ? l.linked_coach_id : "";
            const lCode =
              typeof l.linked_member_code === "string" ? l.linked_member_code.toUpperCase() : "";
            if (lFac && authorizedFacilityIds.has(lFac) && lCode === targetUpper) {
              return true;
            }
            if (callerCoachId && lCoach === callerCoachId && lFac) {
              const { data: hostFac } = await admin
                .from("captenly_facilities")
                .select("payload")
                .eq("id", lFac)
                .limit(1);
              const hostOwner =
                Array.isArray(hostFac) && hostFac[0]
                  ? ((hostFac[0].payload || {}) as { ownerMemberCode?: string }).ownerMemberCode
                  : undefined;
              if (hostOwner && hostOwner.trim().toUpperCase() === targetUpper) {
                return true;
              }
            }
          }
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const led = await client.query(
      `select 1 from public.captenly_session_ledgers
        where upper(member_code) = upper($1)
          and (
            ($2::text[] is not null and facility_id = any($2::text[]))
            or ($3::text is not null and coach_id = $3)
          )
        limit 1`,
      [targetUpper, facList.length > 0 ? facList : null, callerCoachId || null]
    );
    if (led.rows.length > 0) return true;

    if (facList.length > 0) {
      const leads = await client.query(
        `select 1 from public.captenly_leads where upper(member_code) = upper($1) and facility_id = any($2::text[]) limit 1`,
        [targetUpper, facList]
      );
      if (leads.rows.length > 0) return true;
    }
    return false;
  });

  return pgRes.ok && Boolean(pgRes.value);
}

export async function GET(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ persisted: false, error: "unauthorized", items: [] }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const memberCode = (searchParams.get("memberCode") || "").trim();
  if (!memberCode) {
    return NextResponse.json({ persisted: false, items: [] });
  }

  if (
    !caller.isAdmin &&
    (!caller.memberCode || caller.memberCode.toUpperCase() !== memberCode.toUpperCase())
  ) {
    return NextResponse.json({ persisted: false, error: "forbidden", items: [] }, { status: 403 });
  }

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_notifications")
        .select("*")
        .eq("member_code", memberCode)
        .order("created_at", { ascending: false })
        .limit(40);
      if (!error) {
        return NextResponse.json({ persisted: true, items: data || [] });
      }
    } catch {
      // fall through to pg
    }
  }

  const pgRes = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select * from public.captenly_notifications where member_code = $1 order by created_at desc limit 40`,
      [memberCode]
    );
    return rows;
  });

  if (pgRes.ok) {
    return NextResponse.json({ persisted: true, items: pgRes.value });
  }

  return NextResponse.json({ persisted: false, items: [] });
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  if (!caller.authenticated) {
    return NextResponse.json({ persisted: false, reason: "unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const admin = getSupabaseAdminClient();

    if (body.markReadId) {
      const markReadId = String(body.markReadId);
      if (admin) {
        let updateQuery = admin
          .from("captenly_notifications")
          .update({ is_read: true })
          .eq("id", markReadId);
        if (!caller.isAdmin && caller.memberCode) {
          updateQuery = updateQuery.eq("member_code", caller.memberCode);
        }
        const { error } = await updateQuery;
        if (!error) return NextResponse.json({ persisted: true });
      }
      const pgRes = await withPgClient(async (client) => {
        if (!caller.isAdmin && caller.memberCode) {
          await client.query(
            `update public.captenly_notifications set is_read = true where id::text = $1 and upper(member_code) = upper($2)`,
            [markReadId, caller.memberCode]
          );
        } else {
          await client.query(
            `update public.captenly_notifications set is_read = true where id::text = $1`,
            [markReadId]
          );
        }
        return true;
      });
      return NextResponse.json({ persisted: pgRes.ok });
    }

    const rl = await enforceRateLimit({
      bucket: "notifications:send",
      identifier: caller.memberCode || getClientIp(request),
      limit: 30,
      windowSec: 300,
      failClosed: true,
    });
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl.retryAfterSec);
    }

    const rawHref = typeof body.actionHref === "string" ? body.actionHref.trim() : "";
    const safeActionHref =
      rawHref && rawHref.startsWith("/") && !rawHref.startsWith("//") && !/[\r\n\0]/.test(rawHref)
        ? rawHref.slice(0, 240)
        : null;

    const targetCode = String(body.memberCode || "").trim().toUpperCase();
    const row = {
      member_code: targetCode,
      title_ar: String(body.titleAr || "").trim().slice(0, 200),
      message_ar: String(body.messageAr || "").trim().slice(0, 1000),
      notif_type: String(body.type || "system").trim().slice(0, 64),
      action_label_ar: body.actionLabelAr ? String(body.actionLabelAr).trim().slice(0, 120) : null,
      action_href: safeActionHref,
      is_read: false,
    };

    const isSelfTarget =
      Boolean(caller.memberCode) && caller.memberCode!.trim().toUpperCase() === targetCode;

    if (!row.member_code || !row.title_ar) {
      return NextResponse.json({ persisted: false, reason: "missing_fields" }, { status: 400 });
    }

    if (!isSelfTarget && !caller.isAdmin) {
      const hasRel = await hasNotificationRelationship(caller, targetCode, admin);
      if (!hasRel) {
        return NextResponse.json(
          { persisted: false, reason: "forbidden_no_relationship" },
          { status: 403 }
        );
      }
    }

    if (admin) {
      const { error } = await admin.from("captenly_notifications").insert(row);
      if (!error) return NextResponse.json({ persisted: true });
    }

    const pgRes = await withPgClient(async (client) => {
      await client.query(
        `insert into public.captenly_notifications
          (member_code, title_ar, message_ar, notif_type, action_label_ar, action_href, is_read)
         values ($1,$2,$3,$4,$5,$6,false)`,
        [
          row.member_code,
          row.title_ar,
          row.message_ar,
          row.notif_type,
          row.action_label_ar,
          row.action_href,
        ]
      );
      return true;
    });

    return NextResponse.json({ persisted: pgRes.ok });
  } catch {
    return NextResponse.json({ persisted: false, reason: "invalid_payload" }, { status: 400 });
  }
}
