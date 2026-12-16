import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller, hasFacilityStaffAccess } from "@/lib/memberSession";

export const dynamic = "force-dynamic";

function buildContentDisposition(fileName: string): string {
  const asciiFallback =
    fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "coach-cv.pdf";
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(request: NextRequest) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const scope = sp.get("scope") || "self";
  const applicationId = (sp.get("applicationId") || "").trim();
  const admin = getSupabaseAdminClient();

  if (applicationId) {
    // Load application first to authorize either applicant or facility staff/owner/admin
    let appRow: Record<string, unknown> | null = null;
    if (admin) {
      const { data } = await admin
        .from("captenly_job_applications")
        .select("id, facility_id, coach_member_code, cv_source, cv_file_name, cv_file_mime, cv_file_base64")
        .eq("id", applicationId)
        .limit(1);
      appRow = (data?.[0] as Record<string, unknown> | undefined) || null;
    } else {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `select id, facility_id, coach_member_code, cv_source, cv_file_name, cv_file_mime, cv_file_base64
           from public.captenly_job_applications where id = $1 limit 1`,
          [applicationId]
        );
        return (rows[0] as Record<string, unknown> | undefined) || null;
      });
      if (pg.ok) appRow = pg.value;
    }

    if (!appRow) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }

    const appCoachCode = String(appRow.coach_member_code || "").trim().toUpperCase();
    const isApplicant = appCoachCode === memberCode;
    const isFacilityAuthorized =
      caller.isAdmin ||
      (await hasFacilityStaffAccess(String(appRow.facility_id || ""), caller, ["general_staff"]));

    if (!isApplicant && !isFacilityAuthorized) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    let base64 = typeof appRow.cv_file_base64 === "string" ? appRow.cv_file_base64 : "";
    let fileName = typeof appRow.cv_file_name === "string" ? appRow.cv_file_name : "coach-cv.pdf";
    let fileMime = typeof appRow.cv_file_mime === "string" ? appRow.cv_file_mime : "application/pdf";

    // If application uses caller's saved_cv and has no inline copy, load from captenly_coach_cvs
    if (!base64 && appRow.cv_source === "saved_cv" && appCoachCode) {
      if (admin) {
        const { data } = await admin
          .from("captenly_coach_cvs")
          .select("file_name, file_mime, file_base64")
          .eq("member_code", appCoachCode)
          .limit(1);
        const cvRow = data?.[0] as Record<string, unknown> | undefined;
        if (cvRow?.file_base64) {
          base64 = String(cvRow.file_base64);
          fileName = String(cvRow.file_name || fileName);
          fileMime = String(cvRow.file_mime || fileMime);
        }
      } else {
        const pg = await withPgClient(async (client) => {
          const { rows } = await client.query(
            `select file_name, file_mime, file_base64 from public.captenly_coach_cvs where upper(member_code) = upper($1) limit 1`,
            [appCoachCode]
          );
          return (rows[0] as Record<string, unknown> | undefined) || null;
        });
        if (pg.ok && pg.value?.file_base64) {
          base64 = String(pg.value.file_base64);
          fileName = String(pg.value.file_name || fileName);
          fileMime = String(pg.value.file_mime || fileMime);
        }
      }
    }

    if (!base64) {
      return NextResponse.json({ error: "cv_file_not_found" }, { status: 404 });
    }

    const bytes = Buffer.from(base64, "base64");
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": fileMime,
        "Content-Disposition": buildContentDisposition(fileName),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  }

  if (scope !== "self") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let selfRow: Record<string, unknown> | null = null;
  if (admin) {
    const { data } = await admin
      .from("captenly_coach_cvs")
      .select("file_name, file_mime, file_base64")
      .eq("member_code", memberCode)
      .limit(1);
    selfRow = (data?.[0] as Record<string, unknown> | undefined) || null;
  } else {
    const pg = await withPgClient(async (client) => {
      const { rows } = await client.query(
        `select file_name, file_mime, file_base64 from public.captenly_coach_cvs where upper(member_code) = upper($1) limit 1`,
        [memberCode]
      );
      return (rows[0] as Record<string, unknown> | undefined) || null;
    });
    if (pg.ok) selfRow = pg.value;
  }

  if (!selfRow?.file_base64) {
    return NextResponse.json({ error: "cv_file_not_found" }, { status: 404 });
  }

  const bytes = Buffer.from(String(selfRow.file_base64), "base64");
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": String(selfRow.file_mime || "application/pdf"),
      "Content-Disposition": buildContentDisposition(String(selfRow.file_name || "coach-cv.pdf")),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
