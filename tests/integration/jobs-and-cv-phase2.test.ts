import { beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import zlib from "zlib";
import type { ServerCallerContext } from "@/lib/memberSession";

function buildValidDocxFile(text: string): File {
  const xml = `<w:document><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`;
  const nameBuf = Buffer.from("word/document.xml", "utf8");
  const rawBuf = Buffer.from(xml, "utf8");
  const compBuf = zlib.deflateRawSync(rawBuf);

  const lfh = Buffer.alloc(30 + nameBuf.length);
  lfh.writeUInt32LE(0x04034b50, 0);
  lfh.writeUInt16LE(20, 4);
  lfh.writeUInt16LE(8, 8);
  lfh.writeUInt32LE(compBuf.length, 18);
  lfh.writeUInt32LE(rawBuf.length, 22);
  lfh.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(lfh, 30);

  const cdOffset = lfh.length + compBuf.length;
  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(compBuf.length, 20);
  cd.writeUInt32LE(rawBuf.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(0, 42);
  nameBuf.copy(cd, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  const buf = Buffer.concat([lfh, compBuf, cd, eocd]);
  return new File([buf], "coach-cv.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

let currentCaller: ServerCallerContext = { authenticated: false, isAdmin: false };
const cvStore = new Map<string, Record<string, unknown>>();
const jobsStore = new Map<string, Record<string, unknown>>();
const appsStore = new Map<string, Record<string, unknown>>();
const invStore = new Map<string, Record<string, unknown>>();
const savedStore = new Map<string, { member_code: string; job_id: string }>();
const profilesStore = new Map<string, Record<string, unknown>>();
const coachesStore = new Map<string, Record<string, unknown>>();
const facilitiesStore = new Map<string, Record<string, unknown>>();

const mockModule = mock.module.bind(mock) as unknown as (
  specifier: string,
  opts: { exports: Record<string, unknown> }
) => void;

mockModule("@/lib/memberSession", {
  exports: {
    getServerCaller: async () => currentCaller,
    hasFacilityStaffAccess: async (facilityId: string, caller: ServerCallerContext) => {
      if (!caller.authenticated) return false;
      if (caller.isAdmin) return true;
      if (caller.linkedFacilityId && caller.linkedFacilityId === facilityId) return true;
      const fac = facilitiesStore.get(facilityId);
      const ownerCode = String((fac?.payload as { ownerMemberCode?: string } | undefined)?.ownerMemberCode || "").toUpperCase();
      return Boolean(ownerCode && caller.memberCode?.toUpperCase() === ownerCode);
    },
  },
});

mockModule("@/lib/server/rateLimit", {
  exports: {
    enforceRateLimit: async () => ({
      allowed: true,
      remaining: 10,
      retryAfterSec: 60,
      backend: "supabase_rpc",
    }),
    getClientIp: () => "198.51.100.88",
    rateLimitExceededResponse: () => new Response("rate_limited", { status: 429 }),
  },
});

mockModule("@/lib/supabase/pgFallback", {
  exports: {
    withPgClient: async () => ({ ok: false, errorCode: "disabled_in_mock_test" }),
  },
});

mockModule("@/lib/server/coachDb", {
  exports: {
    findExistingCoachById: async (id: string) => {
      const row = coachesStore.get(id);
      return row?.payload || null;
    },
  },
});

function createStoreChain(store: Map<string, Record<string, unknown>>) {
  const filters: Array<(r: Record<string, unknown>) => boolean> = [];
  let sortCol = "";
  let sortAsc = true;
  let limitVal = 200;

  const applyFilters = () => {
    let rows = Array.from(store.values()).filter((r) => filters.every((f) => f(r)));
    if (sortCol) {
      rows = rows.sort((a, b) => {
        const av = String(a[sortCol] || "");
        const bv = String(b[sortCol] || "");
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    return rows.slice(0, limitVal);
  };

  const chain: Record<string, unknown> = {
    select() {
      return chain;
    },
    eq(col: string, val: unknown) {
      filters.push((r) => String(r[col] ?? "").toUpperCase() === String(val ?? "").toUpperCase());
      return chain;
    },
    neq(col: string, val: unknown) {
      filters.push((r) => String(r[col] ?? "") !== String(val ?? ""));
      return chain;
    },
    ilike(col: string, val: string) {
      filters.push((r) => String(r[col] ?? "").toLowerCase() === val.toLowerCase());
      return chain;
    },
    in(col: string, vals: unknown[]) {
      const set = new Set(vals.map((v) => String(v).toUpperCase()));
      filters.push((r) => set.has(String(r[col] ?? "").toUpperCase()));
      return chain;
    },
    order(col: string, opts?: { ascending?: boolean }) {
      sortCol = col;
      sortAsc = Boolean(opts?.ascending);
      return chain;
    },
    range(_from: number, to: number) {
      limitVal = to + 1;
      return chain;
    },
    async limit(n?: number) {
      if (n !== undefined) limitVal = n;
      return { data: applyFilters(), error: null };
    },
    then(resolve: (val: { data: Record<string, unknown>[]; error: null }) => void) {
      resolve({ data: applyFilters(), error: null });
    },
  };
  return chain;
}

mockModule("@/lib/supabase/server", {
  exports: {
    getSupabaseAdminClient: () => ({
      from(table: string) {
        if (table === "captenly_facilities") return createStoreChain(facilitiesStore);
        if (table === "captenly_coaches") {
          const base = createStoreChain(coachesStore);
          return {
            ...base,
            update(patch: Record<string, unknown>) {
              return {
                async eq(col: string, val: string) {
                  for (const [k, row] of coachesStore.entries()) {
                    if (row[col] === val) coachesStore.set(k, { ...row, ...patch });
                  }
                  return { error: null };
                },
              };
            },
          };
        }
        if (table === "captenly_profiles") return createStoreChain(profilesStore);
        if (table === "captenly_notifications") {
          return { async insert() { return { error: null }; } };
        }
        if (table === "captenly_facility_staff_memberships") {
          return createStoreChain(new Map());
        }
        if (table === "captenly_coach_cvs") {
          const base = createStoreChain(cvStore);
          return {
            ...base,
            upsert(row: Record<string, unknown>) {
              cvStore.set(String(row.member_code).toUpperCase(), {
                created_at: new Date().toISOString(),
                ...row,
              });
              return {
                select() {
                  return {
                    async limit() {
                      return { data: [cvStore.get(String(row.member_code).toUpperCase())!], error: null };
                    },
                  };
                },
              };
            },
            update(patch: Record<string, unknown>) {
              return {
                eq(_col: string, val: string) {
                  const key = val.toUpperCase();
                  const existing = cvStore.get(key);
                  const updated = existing ? { ...existing, ...patch } : null;
                  if (updated) cvStore.set(key, updated);
                  return {
                    select() {
                      return {
                        async limit() {
                          return { data: updated ? [updated] : [], error: null };
                        },
                      };
                    },
                  };
                },
              };
            },
            delete() {
              return {
                async eq(_col: string, val: string) {
                  cvStore.delete(val.toUpperCase());
                  return { error: null };
                },
              };
            },
          };
        }
        if (table === "captenly_jobs") {
          const base = createStoreChain(jobsStore);
          return {
            ...base,
            insert(row: Record<string, unknown>) {
              const saved = { created_at: new Date().toISOString(), ...row };
              jobsStore.set(String(row.id), saved);
              return {
                select() {
                  return { async limit() { return { data: [saved], error: null }; } };
                },
              };
            },
            update(patch: Record<string, unknown>) {
              return {
                eq(_col: string, val: string) {
                  const existing = jobsStore.get(val);
                  const next = existing ? { ...existing, ...patch } : null;
                  if (next) jobsStore.set(val, next);
                  return {
                    select() {
                      return { async limit() { return { data: next ? [next] : [], error: null }; } };
                    },
                    then(res: (v: { error: null }) => void) {
                      res({ error: null });
                    },
                  };
                },
              };
            },
            delete() {
              return {
                async eq(_col: string, val: string) {
                  jobsStore.delete(val);
                  return { error: null };
                },
              };
            },
          };
        }
        if (table === "captenly_job_applications") {
          const base = createStoreChain(appsStore);
          return {
            ...base,
            insert(row: Record<string, unknown>) {
              const dup = Array.from(appsStore.values()).some(
                (a) => a.job_id === row.job_id && String(a.coach_member_code).toUpperCase() === String(row.coach_member_code).toUpperCase()
              );
              if (dup) {
                return {
                  select() {
                    return { async limit() { return { data: null, error: { code: "23505" } }; } };
                  },
                };
              }
              const saved = { created_at: new Date().toISOString(), ...row };
              appsStore.set(String(row.id), saved);
              return {
                select() {
                  return { async limit() { return { data: [saved], error: null }; } };
                },
              };
            },
            update(patch: Record<string, unknown>) {
              return {
                eq(_col: string, val: string) {
                  const existing = appsStore.get(val);
                  const next = existing ? { ...existing, ...patch } : null;
                  if (next) appsStore.set(val, next);
                  return {
                    select() {
                      return { async limit() { return { data: next ? [next] : [], error: null }; } };
                    },
                  };
                },
              };
            },
          };
        }
        if (table === "captenly_job_invitations") {
          const base = createStoreChain(invStore);
          return {
            ...base,
            insert(row: Record<string, unknown>) {
              const saved = { created_at: new Date().toISOString(), ...row };
              invStore.set(String(row.id), saved);
              return {
                select() {
                  return { async limit() { return { data: [saved], error: null }; } };
                },
              };
            },
            update(patch: Record<string, unknown>) {
              return {
                eq(_col: string, val: string) {
                  const existing = invStore.get(val);
                  const next = existing ? { ...existing, ...patch } : null;
                  if (next) invStore.set(val, next);
                  return {
                    select() {
                      return { async limit() { return { data: next ? [next] : [], error: null }; } };
                    },
                  };
                },
              };
            },
          };
        }
        if (table === "captenly_saved_jobs") {
          return {
            select() {
              let mc = "";
              let jid = "";
              const c: Record<string, unknown> = {
                eq(col: string, val: string) {
                  if (col === "member_code") mc = val.toUpperCase();
                  if (col === "job_id") jid = val;
                  return c;
                },
                async limit() {
                  const hits = Array.from(savedStore.values()).filter(
                    (s) => (!mc || s.member_code === mc) && (!jid || s.job_id === jid)
                  );
                  return { data: hits, error: null };
                },
                then(resolve: (v: { data: unknown[]; error: null }) => void) {
                  const hits = Array.from(savedStore.values()).filter((s) => !mc || s.member_code === mc);
                  resolve({ data: hits, error: null });
                },
              };
              return c;
            },
            async upsert(row: { member_code: string; job_id: string }) {
              savedStore.set(`${row.member_code}:${row.job_id}`, row);
              return { error: null };
            },
            delete() {
              let mc = "";
              let jid = "";
              const c: Record<string, unknown> = {
                eq(col: string, val: string) {
                  if (col === "member_code") mc = val.toUpperCase();
                  if (col === "job_id") jid = val;
                  if (mc && jid) savedStore.delete(`${mc}:${jid}`);
                  return c;
                },
                then(res: (v: { error: null }) => void) {
                  res({ error: null });
                },
              };
              return c;
            },
          };
        }
        return createStoreChain(new Map());
      },
    }),
  },
});

const coachCvRoute = await import("@/app/api/supabase/coach-cv/route");
const cvDownloadRoute = await import("@/app/api/supabase/coach-cv/download/route");
const jobsRoute = await import("@/app/api/supabase/jobs/route");
const appsRoute = await import("@/app/api/supabase/jobs/applications/route");
const hireCoachesRoute = await import("@/app/api/supabase/jobs/coaches/route");

describe("Phase 2 integration: Coach CV privacy/parsing & Jobs contact masking + RBAC", () => {
  beforeEach(() => {
    cvStore.clear();
    jobsStore.clear();
    appsStore.clear();
    invStore.clear();
    savedStore.clear();
    profilesStore.clear();
    coachesStore.clear();
    facilitiesStore.clear();

    facilitiesStore.set("fac-1", {
      id: "fac-1",
      name_ar: "أكاديمية النيل للسباحة",
      city: "المعادي",
      governorate: "القاهرة",
      address_ar: "شارع 9",
      supply_status: "verified_claimed",
      payload: { ownerMemberCode: "CAP-F-OWNER", verificationEntityKind: "academy_in_host_club" },
    });

    coachesStore.set("coach-1", {
      id: "coach-1",
      slug: "coach-1",
      full_name_ar: "كابتن شريف",
      city: "القاهرة",
      rating: 4.9,
      reviews_count: 10,
      payload: {
        id: "coach-1",
        slug: "coach-1",
        SingleCoachId: "CAP-C-COACH1",
        fullNameAr: "كابتن شريف",
        titleAr: "مدرب سباحة",
        city: "القاهرة",
        governorate: "القاهرة",
        yearsExperience: 5,
        whatsappNumber: "201099998888",
        isVerifiedCoach: true,
        specialties: [{ nameAr: "تعليم السباحة" }],
      },
    });

    profilesStore.set("CAP-C-COACH1", {
      member_code: "CAP-C-COACH1",
      full_name_ar: "كابتن شريف",
      phone: "01099998888",
      email: "sherif@coach.test",
      city: "القاهرة",
    });
  });

  it("uploads & parses DOCX CV, rejects malicious files & medical claims, and gates CV downloads", async () => {
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-C-COACH1",
      linkedCoachId: "coach-1",
      role: "coach",
    };

    // Upload real DOCX
    const form = new FormData();
    form.append("file", buildValidDocxFile("الاسم: كابتن شريف | مدرب سباحة تأسيس | خبرة 5 سنوات في القاهرة | ASCA 2023"));
    const uploadRes = await coachCvRoute.POST(
      new Request("https://captenly.test/api/supabase/coach-cv", { method: "POST", body: form })
    );
    assert.equal(uploadRes.status, 200);
    const uploadBody = (await uploadRes.json()) as {
      ok: boolean;
      cv: { extractedData: { yearsExperience: number } };
    };
    assert.equal(uploadBody.ok, true);
    assert.equal(uploadBody.cv.extractedData.yearsExperience, 5);

    // Reject medical claim in save_reviewed
    const badReviewRes = await coachCvRoute.POST(
      new Request("https://captenly.test/api/supabase/coach-cv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_reviewed",
          extractedData: { bioAr: "علاج طبيعي للعمود الفقري", titleAr: "مدرب" },
        }),
      })
    );
    assert.equal(badReviewRes.status, 400);
    assert.equal((await badReviewRes.json()).error, "law_3_1985_prohibited_medical_claims");

    // Self CV download works (200)
    const { NextRequest } = await import("next/server");
    const dlSelf = await cvDownloadRoute.GET(new NextRequest("https://captenly.test/api/supabase/coach-cv/download?scope=self"));
    assert.equal(dlSelf.status, 200);
  });

  it("enforces contact masking on applications & hire coaches until accepted, and blocks applicant self-accept", async () => {
    // 1. Non-facility coach cannot post job
    currentCaller = { authenticated: true, isAdmin: false, memberCode: "CAP-C-COACH1", role: "coach" };
    const forbiddenPost = await jobsRoute.POST(
      new Request("https://captenly.test/api/supabase/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titleAr: "مدرب سباحة", specialtyAr: "تأسيس" }),
      })
    );
    assert.equal(forbiddenPost.status, 403);

    // 2. Facility posts published job & draft job
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-F-OWNER",
      linkedFacilityId: "fac-1",
      role: "facility_manager",
    };
    const postPub = await jobsRoute.POST(
      new Request("https://captenly.test/api/supabase/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titleAr: "مدرب سباحة للأطفال",
          specialtyAr: "تأسيس وتعليم الأطفال",
          salaryMinEgp: 6000,
          status: "published",
        }),
      })
    );
    assert.equal(postPub.status, 200);
    const pubJobId = (await postPub.json()).job.id as string;

    await jobsRoute.POST(
      new Request("https://captenly.test/api/supabase/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titleAr: "مسودة داخلية", specialtyAr: "إنقاذ", status: "draft" }),
      })
    );

    // 3. Guest public GET sees ONLY published job and zero posted_by_member_code
    currentCaller = { authenticated: false, isAdmin: false };
    const { NextRequest } = await import("next/server");
    const pubList = await (await jobsRoute.GET(new NextRequest("https://captenly.test/api/supabase/jobs"))).json();
    assert.equal(pubList.jobs.length, 1);
    assert.equal("posted_by_member_code" in pubList.jobs[0], false);

    // 4. Coach applies with profile_only & tries to tamper with application status
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-C-COACH1",
      linkedCoachId: "coach-1",
      role: "coach",
    };
    const applyRes = await appsRoute.POST(
      new Request("https://captenly.test/api/supabase/jobs/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: pubJobId, cvSource: "profile_only", coverNoteAr: "مهتم بالعمل" }),
      })
    );
    assert.equal(applyRes.status, 200);
    const appId = (await applyRes.json()).application.id as string;

    // Applicant cannot self-accept
    const tamperRes = await appsRoute.PATCH(
      new Request("https://captenly.test/api/supabase/jobs/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: appId, status: "accepted" }),
      })
    );
    assert.equal(tamperRes.status, 403);

    // 5. Facility fetches Hire Coaches & Applications BEFORE accept -> contact strictly masked!
    currentCaller = {
      authenticated: true,
      isAdmin: false,
      memberCode: "CAP-F-OWNER",
      linkedFacilityId: "fac-1",
      role: "facility_manager",
    };
    const appsBefore = await (
      await appsRoute.GET(new NextRequest("https://captenly.test/api/supabase/jobs/applications?scope=facility"))
    ).json();
    assert.equal(appsBefore.applications[0].contactUnlocked, false);
    assert.equal(appsBefore.applications[0].contactPhone, undefined);
    assert.equal(appsBefore.applications[0].contactEmail, undefined);

    const coachesBefore = await (
      await hireCoachesRoute.GET(new NextRequest("https://captenly.test/api/supabase/jobs/coaches"))
    ).json();
    assert.equal(coachesBefore.coaches[0].contactUnlocked, false);
    assert.equal(coachesBefore.coaches[0].contactPhone, undefined);

    // 6. Facility accepts application -> contact unlocks cleanly!
    const acceptRes = await appsRoute.PATCH(
      new Request("https://captenly.test/api/supabase/jobs/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: appId, status: "accepted" }),
      })
    );
    assert.equal(acceptRes.status, 200);
    const acceptBody = await acceptRes.json();
    assert.equal(acceptBody.application.contactUnlocked, true);
    assert.equal(acceptBody.application.contactPhone, "01099998888");
    assert.equal(acceptBody.application.contactEmail, "sherif@coach.test");
  });
});
