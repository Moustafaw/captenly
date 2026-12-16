import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { withPgClient } from "@/lib/supabase/pgFallback";
import { getServerCaller } from "@/lib/memberSession";
import { enforceRateLimit, getClientIp, rateLimitExceededResponse } from "@/lib/server/rateLimit";
import { isMissingRelationError } from "@/lib/server/dbHelpers";
import { extractRawTextFromCv, parseCoachCvText, validateCvFile } from "@/lib/server/cvParser";
import { COACH_CV_META_SELECT, mapCvRow, normalizeExtractedData } from "@/lib/server/phase2DbHelpers";
import { findProhibitedMedicalKeyword } from "@/lib/medicalCompliance";
import { findExistingCoachById } from "@/lib/server/coachDb";

export const dynamic = "force-dynamic";
const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("captenly_coach_cvs")
        .select(COACH_CV_META_SELECT)
        .eq("member_code", memberCode)
        .limit(1);
      if (!error) {
        const cv = Array.isArray(data) && data[0] ? mapCvRow(data[0] as unknown as Record<string, unknown>) : null;
        return NextResponse.json({ ok: true, cv }, { headers: NO_STORE_HEADERS });
      }
      if (isMissingRelationError(error)) {
        return NextResponse.json({ ok: true, cv: null, schemaPending: true }, { headers: NO_STORE_HEADERS });
      }
    } catch {
      // fallback to pg
    }
  }

  const pg = await withPgClient(async (client) => {
    const { rows } = await client.query(
      `select ${COACH_CV_META_SELECT} from public.captenly_coach_cvs where upper(member_code) = upper($1) limit 1`,
      [memberCode]
    );
    return rows[0] ? mapCvRow(rows[0] as Record<string, unknown>) : null;
  });

  if (pg.ok) {
    return NextResponse.json({ ok: true, cv: pg.value }, { headers: NO_STORE_HEADERS });
  }

  return NextResponse.json({ ok: true, cv: null }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", messageAr: "يرجى تسجيل الدخول أولاً لإدارة السيرة الذاتية." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rl = await enforceRateLimit({
    bucket: "supabase:coach-cv",
    identifier: `${memberCode}:${getClientIp(request)}`,
    limit: 15,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return rateLimitExceededResponse(rl.retryAfterSec);
  }

  const contentType = request.headers.get("content-type") || "";
  const admin = getSupabaseAdminClient();
  const coachId = caller.linkedCoachId || null;

  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { ok: false, error: "missing_cv_file", messageAr: "يرجى اختيار ملف السيرة الذاتية أولاً." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const rawBytes = Buffer.from(await file.arrayBuffer());
      const validation = validateCvFile(rawBytes, file.name || "coach-cv.pdf");
      if (!validation.ok) {
        return NextResponse.json(
          { ok: false, error: "invalid_cv_file", messageAr: validation.messageAr },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const rawText = extractRawTextFromCv(validation.value.bytes, validation.value.kind);
      const extractedData = parseCoachCvText(rawText, "");
      const fileBase64 = validation.value.bytes.toString("base64");
      const nowIso = new Date().toISOString();

      let savedCv = null;
      if (admin) {
        const { data, error } = await admin
          .from("captenly_coach_cvs")
          .upsert(
            {
              member_code: memberCode,
              coach_id: coachId,
              file_name: validation.value.safeFileName,
              file_mime: validation.value.mime,
              file_size_bytes: validation.value.sizeBytes,
              file_base64: fileBase64,
              extracted_data: extractedData,
              review_confirmed: false,
              updated_at: nowIso,
            },
            { onConflict: "member_code" }
          )
          .select(COACH_CV_META_SELECT)
          .limit(1);
        if (!error && Array.isArray(data) && data[0]) {
          savedCv = mapCvRow(data[0] as unknown as Record<string, unknown>);
        } else if (isMissingRelationError(error)) {
          return NextResponse.json(
            { ok: false, error: "schema_not_migrated", messageAr: "جدول السير الذاتية غير مهيأ بعد على قاعدة البيانات." },
            { status: 503, headers: NO_STORE_HEADERS }
          );
        }
      }

      if (!savedCv) {
        const pg = await withPgClient(async (client) => {
          const { rows } = await client.query(
            `insert into public.captenly_coach_cvs
              (member_code, coach_id, file_name, file_mime, file_size_bytes, file_base64, extracted_data, review_confirmed, updated_at)
             values ($1,$2,$3,$4,$5,$6,$7::jsonb,false,now())
             on conflict (member_code) do update set
              coach_id = excluded.coach_id,
              file_name = excluded.file_name,
              file_mime = excluded.file_mime,
              file_size_bytes = excluded.file_size_bytes,
              file_base64 = excluded.file_base64,
              extracted_data = excluded.extracted_data,
              review_confirmed = false,
              updated_at = now()
             returning ${COACH_CV_META_SELECT}`,
            [
              memberCode,
              coachId,
              validation.value.safeFileName,
              validation.value.mime,
              validation.value.sizeBytes,
              fileBase64,
              JSON.stringify(extractedData),
            ]
          );
          return rows[0] ? mapCvRow(rows[0] as Record<string, unknown>) : null;
        });
        if (pg.ok && pg.value) {
          savedCv = pg.value;
        }
      }

      if (!savedCv) {
        return NextResponse.json(
          { ok: false, error: "save_failed", messageAr: "تعذر حفظ ملف السيرة الذاتية حالياً." },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          cv: savedCv,
          messageAr: "تم رفع السيرة الذاتية واستخراج البيانات بنجاح — راجع الحقول ثم أكّد الحفظ.",
        },
        { headers: NO_STORE_HEADERS }
      );
    } catch {
      return NextResponse.json(
        { ok: false, error: "invalid_upload", messageAr: "حدث خطأ أثناء قراءة الملف المرفوع." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
  }

  // JSON branch: save_reviewed extracted CV fields (or manual bio/cv profile update)
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const normalized = normalizeExtractedData(body.extractedData ?? body);

    const medicalCheckStr = [
      normalized.fullNameAr,
      normalized.titleAr,
      normalized.bioAr,
      normalized.skillsAr.join(" "),
      normalized.certifications.map((c) => c.titleAr).join(" "),
    ].join(" ");
    const detected = findProhibitedMedicalKeyword(medicalCheckStr);
    if (detected) {
      return NextResponse.json(
        {
          ok: false,
          error: "law_3_1985_prohibited_medical_claims",
          messageAr: `يُمنع إدراج مصطلح «${detected}» الخاص بالعلاج الطبي في بيانات السيرة المهنية لغير المرخصين طبياً.`,
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const nowIso = new Date().toISOString();
    let updatedCv = null;
    if (admin) {
      const { data, error } = await admin
        .from("captenly_coach_cvs")
        .update({
          extracted_data: normalized,
          review_confirmed: true,
          updated_at: nowIso,
        })
        .eq("member_code", memberCode)
        .select(COACH_CV_META_SELECT)
        .limit(1);

      if (!error && Array.isArray(data) && data[0]) {
        updatedCv = mapCvRow(data[0] as unknown as Record<string, unknown>);
      } else if (!error && (!data || data.length === 0)) {
        // Create metadata-only CV profile if user filled profile without uploading file yet
        const ins = await admin
          .from("captenly_coach_cvs")
          .upsert(
            {
              member_code: memberCode,
              coach_id: coachId,
              file_name: "",
              file_mime: "application/pdf",
              file_size_bytes: 0,
              file_base64: "",
              extracted_data: normalized,
              review_confirmed: true,
              updated_at: nowIso,
            },
            { onConflict: "member_code" }
          )
          .select(COACH_CV_META_SELECT)
          .limit(1);
        if (!ins.error && Array.isArray(ins.data) && ins.data[0]) {
          updatedCv = mapCvRow(ins.data[0] as unknown as Record<string, unknown>);
        }
      }
    }

    if (!updatedCv) {
      const pg = await withPgClient(async (client) => {
        const { rows } = await client.query(
          `insert into public.captenly_coach_cvs
            (member_code, coach_id, file_name, file_mime, file_size_bytes, file_base64, extracted_data, review_confirmed, updated_at)
           values ($1,$2,'','application/pdf',0,'',$3::jsonb,true,now())
           on conflict (member_code) do update set
            extracted_data = excluded.extracted_data,
            review_confirmed = true,
            updated_at = now()
           returning ${COACH_CV_META_SELECT}`,
          [memberCode, coachId, JSON.stringify(normalized)]
        );
        return rows[0] ? mapCvRow(rows[0] as Record<string, unknown>) : null;
      });
      if (pg.ok) updatedCv = pg.value;
    }

    // Mirror safe non-badge fields to linked coach profile if present
    if (coachId) {
      const existingCoach = await findExistingCoachById(coachId);
      if (existingCoach) {
        const nextCoach = {
          ...existingCoach,
          ...(normalized.bioAr ? { bioAr: normalized.bioAr } : {}),
          ...(normalized.titleAr ? { titleAr: normalized.titleAr } : {}),
          ...(normalized.yearsExperience > 0 ? { yearsExperience: normalized.yearsExperience } : {}),
        };
        if (admin) {
          await admin
            .from("captenly_coaches")
            .update({ payload: nextCoach, updated_at: nowIso })
            .eq("id", coachId);
        } else {
          await withPgClient(async (client) => {
            await client.query(
              `update public.captenly_coaches set payload = $2::jsonb, updated_at = now() where id = $1`,
              [coachId, JSON.stringify(nextCoach)]
            );
            return true;
          });
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        cv: updatedCv,
        messageAr: "تم اعتماد وحفظ بيانات السيرة الذاتية في ملفك بنجاح ✓",
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_payload", messageAr: "تعذر حفظ البيانات." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE() {
  const caller = await getServerCaller();
  const memberCode = (caller.memberCode || "").trim().toUpperCase();
  if (!caller.authenticated || !memberCode) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const admin = getSupabaseAdminClient();
  if (admin) {
    const { error } = await admin.from("captenly_coach_cvs").delete().eq("member_code", memberCode);
    if (!error) {
      return NextResponse.json({ ok: true, messageAr: "تم حذف السيرة الذاتية من حسابك." }, { headers: NO_STORE_HEADERS });
    }
  }
  await withPgClient(async (client) => {
    await client.query(`delete from public.captenly_coach_cvs where upper(member_code) = upper($1)`, [memberCode]);
    return true;
  });

  return NextResponse.json({ ok: true, messageAr: "تم حذف السيرة الذاتية من حسابك." }, { headers: NO_STORE_HEADERS });
}
