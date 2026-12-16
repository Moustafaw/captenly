import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller } from "@/lib/memberSession";

export const dynamic = "force-dynamic";
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const jobId = String(body.jobId || "").trim();
    if (!jobId) {
      return NextResponse.json({ ok: false, error: "missing_job_id" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const admin = getSupabaseAdminClient();
    if (admin) {
      await admin
        .from("captenly_saved_jobs")
        .upsert({ member_code: memberCode, job_id: jobId }, { onConflict: "member_code,job_id" });
    } else {
      await withPgClient(async (client) => {
        await client.query(
          `insert into public.captenly_saved_jobs (member_code, job_id) values ($1, $2) on conflict do nothing`,
          [memberCode, jobId]
        );
        return true;
      });
    }
    return NextResponse.json({ ok: true, saved: true }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_payload" }, { status: 400, headers: NO_STORE_HEADERS });
  }
}

export async function DELETE(request: NextRequest) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  const jobId = (request.nextUrl.searchParams.get("jobId") || "").trim();
  if (!jobId) {
    return NextResponse.json({ ok: false, error: "missing_job_id" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const admin = getSupabaseAdminClient();
  if (admin) {
    await admin
      .from("captenly_saved_jobs")
      .delete()
      .eq("member_code", memberCode)
      .eq("job_id", jobId);
  } else {
    await withPgClient(async (client) => {
      await client.query(
        `delete from public.captenly_saved_jobs where upper(member_code) = upper($1) and job_id = $2`,
        [memberCode, jobId]
      );
      return true;
    });
  }
  return NextResponse.json({ ok: true, saved: false }, { headers: NO_STORE_HEADERS });
}
