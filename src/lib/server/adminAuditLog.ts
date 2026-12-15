import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";

export interface AdminAuditEventInput {
  actorEmail?: string;
  actorMemberCode?: string;
  actorIp?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
}

/**
 * Append-only admin audit recorder (M-6).
 * Persists privileged actions to public.captenly_admin_audit_log and falls back to
 * a structured server log line if the DB or migration table is not yet available.
 */
export async function recordAdminAuditEvent(event: AdminAuditEventInput): Promise<void> {
  const payload = {
    actor_email: event.actorEmail ? event.actorEmail.trim().toLowerCase().slice(0, 180) : null,
    actor_member_code: event.actorMemberCode
      ? event.actorMemberCode.trim().toUpperCase().slice(0, 64)
      : null,
    actor_ip: event.actorIp ? event.actorIp.trim().slice(0, 80) : null,
    action: String(event.action || "unknown").trim().slice(0, 120),
    target_type: event.targetType ? event.targetType.trim().slice(0, 80) : null,
    target_id: event.targetId ? event.targetId.trim().slice(0, 160) : null,
    details: event.details && typeof event.details === "object" ? event.details : {},
  };

  try {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const { error } = await admin.from("captenly_admin_audit_log").insert(payload);
      if (!error) return;
    }

    const pg = await withPgClient(async (client) => {
      await client.query(
        `insert into public.captenly_admin_audit_log
         (actor_email, actor_member_code, actor_ip, action, target_type, target_id, details)
         values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [
          payload.actor_email,
          payload.actor_member_code,
          payload.actor_ip,
          payload.action,
          payload.target_type,
          payload.target_id,
          JSON.stringify(payload.details),
        ]
      );
      return true;
    });
    if (pg.ok) return;
  } catch {
    // Do not break callers if audit DB is unavailable; log structured entry below.
  }

  console.info(
    `[captenly:admin-audit] ${JSON.stringify({
      ts: new Date().toISOString(),
      ...payload,
    })}`
  );
}
