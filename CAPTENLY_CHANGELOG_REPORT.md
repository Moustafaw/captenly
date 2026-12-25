# تقرير التعديلات والتحديثات الشامل — منصة كابتنلي (CAPTENLY)

**تاريخ إعداد التقرير:** 25 ديسمبر 2026  
**النطاق الزمني:** 15 ديسمبر 2026 – 16 ديسمبر 2026  
**نطاق الكوميتات:** `252a73f` ← `c88b6a9` (13 كوميت مدمجة ومنشورة على `main`)  
**رابط الإنتاج الحي:** https://captenly.vercel.app  
**مستودع GitHub:** https://github.com/Moustafaw/captenly  
**قاعدة بيانات الإنتاج (Supabase):** `aobmijghzsmsnnikefkb`

---

## ملخص تنفيذي (Executive Summary)

تم تنفيذ ودمج ونشر حزمة كاملة من الإصلاحات الأمنية الحرجة والعالية والمتوسطة، وتحسينات الأداء وجودة الكود وCI، وتحسينات تجربة الاستخدام على الهاتف، بالإضافة إلى المرحلتين الأولى والثانية من الميزات الجديدة وتطوير البحث الشامل وإصلاحات تسجيل الخروج والنبذة التعريفية.

### إجمالي نتائج التحقق النهائية
| الفحص | النتيجة |
| --- | --- |
| فحص الأنواع `npx tsc --noEmit` | نجاح (0 أخطاء) |
| فحص الجودة `npm run lint` | نجاح (0 أخطاء) |
| اختبارات الوحدة `npm run test:unit` | **67 / 67** ناجح (17 مجموعة) |
| اختبارات التكامل `npm run test:integration` | **74 / 74** ناجح (24 مجموعة) |
| بناء الإنتاج `npm run build` | نجاح (`exit code 0`) |
| نشر الإنتاج على Vercel | حالة **`READY`** (`dpl_7KTG2p3w771MXdrm1nPoAu1AUD7y`) |
| تطبيق ملفات الترحيل (Migrations) على الإنتاج | `009`, `010`, `011`, `012` مفعّلة بالكامل مع RLS |

---

## أولًا: خطة الإصلاح الأمني والأداء (مراحل 1 إلى 4 + مراجعة الـ Diff)

### 1. المرحلة 1 — إغلاق الثغرات الأمنية الحرجة (`252a73f`)
- **نطاق المشاكل:** `C-1..C-4` و`H-10` (17 ملفًا — `+2056 / -603`).
- **أبرز التعديلات:**
  - **`sync-profile` (`C-1`):** منع الاستيلاء على الحسابات عبر مطابقة البريد الإلكتروني أو `ilike` العام، وفرض التحقق الصارم من ملكية الحساب ومنع حسابات الهاتف فقط من الاستحواذ على بريد مستخدم آخر.
  - **`delete_account` وحذف `purge_non_owner_accounts` (`C-2`, `H-10`):** إلغاء أداة المسح الجماعي `src/lib/server/accountPurge.ts` نهائيًا حتى للمديرين، وفرض تأكيد صريح وإعادة مصادقة (كلمة مرور أو جلسة Google موثّقة أو OTP) قبل حذف الحساب، وحذف سجلات صاحب الطلب فقط دون الاعتماد على `athleteId` المرسل من العميل.
  - **`public-supply` (`C-3`):** منع اختطاف أو تعديل ملفات الكباتن والمنشآت غير المملوكة لصاحب الطلب.
  - **`session-ledgers` ومعرّفات الدفاتر (`C-4`):** منع الكتابة فوق دفاتر حصص الغير، وإنشاء `src/lib/ledgerId.ts` لتوليد معرّفات وأكواد اشتراك وأرقام PIN بعشوائية تشفيرية آمنة.
  - **الاختبارات والواجهات:** تحديث `AthleteSettingsClient.tsx` و`AthleteSecuritySettingsClient.tsx` و`useAuthGoogleAndSession.ts` و`usePoolDeskCheckins.ts`، وإضافة:
    - `tests/integration/sync-profile-security.test.ts`
    - `tests/integration/delete-account-security.test.ts`
    - `tests/integration/public-supply-coach-security.test.ts`
    - `tests/integration/session-ledgers-overwrite-security.test.ts`
    - `tests/unit/ledgerId.test.ts`

### 2. المرحلة 2 — تحصين ما قبل الإطلاق (`b28c7cf`)
- **نطاق المشاكل:** `C-5`، `H-1..H-3`، `H-5`، `H-6`، `H-8` (25 ملفًا — `+3252 / -526`).
- **أبرز التعديلات:**
  - **`member-auth` والتسجيل والتحقق (`C-5`, `H-5`):** منع تعيين أدوار `coach` أو `facility_manager` تلقائيًا عند التسجيل وحصر التسجيل الذاتي في `adult_athlete` / `parent`، وإلزامية البريد الإلكتروني مع تحقق OTP (أو Google OAuth)، وقفل محاولات OTP (5 محاولات)، وربط الغرض، ومنع الاستيلاء المسبق على حسابات Google (`pre-hijack`)، ومنع كشف وجود الحسابات (`anti-enumeration`).
  - **حد المعدل (`rateLimit.ts`) والترحيل `009`:** إضافة `supabase/migrations/20261215000009_captenly_phase2_auth_otp_ratelimit.sql` مع تطبيق حد معدل ذري عبر قاعدة البيانات وإغلاق آمن عند الفشل (`failClosed`) في المسارات الحساسة.
  - **تأمين المسارات الخلفية (`H-1..H-3`, `H-6`, `H-8`):** تحصين `notifications/route.ts` و`public-supply/route.ts` و`register-facility/route.ts` و`staff-invitations/route.ts` و`pgFallback.ts` (تحسينات TLS وfallback الآمن).
  - **تحديث شاشات المصادقة:** `D10.tsx`, `D11.tsx`, `D2.tsx`, `Dotp.tsx`, `useAuthDomain.ts`, `useSupplyDomain.ts`.
  - **الاختبارات:** إضافة `auth-c5-h5-security.test.ts`, `notifications-h2-security.test.ts`, `public-supply-h1-h8-security.test.ts`, `register-facility-h6-security.test.ts`, `tests/unit/pgFallback.test.ts`, و`tests/unit/rateLimit.test.ts`.

### 3. المرحلة 3 — التحصين المتقدم للجلسات وSSRF وCSP والصور (`ad26739`)
- **نطاق المشاكل:** `H-4`، `H-7`، `H-9`، `M-1..M-7` (46 ملفًا — `+2846 / -740`).
- **أبرز التعديلات:**
  - **إبطال الجلسات وعزل أسرار التوقيع (`H-4`):** تحديث `src/lib/memberSession.ts` و`src/app/api/auth/admin-verify/route.ts` لفصل أسرار توقيع جلسات الأعضاء والمديرين ودعم إبطال الجلسات عبر `session_version`.
  - **حماية SSRF وفحص الصور (`H-7`):** إضافة `src/lib/server/ssrfGuard.ts` و`src/lib/server/imageValidation.ts` (فحص magic bytes)، وتأمين `api/places/photo`, `api/places/autocomplete`, `api/places/search`, و`api/supabase/media`.
  - **تخزين آمن وحماية CSRF (`H-9`, `M-3`):** تقليص البيانات الشخصية المخزنة في `localStorage` مع مدة صلاحية TTL (`storageHelpers.ts`, `hydrateLocalState.ts`)، وتشديد `src/middleware.ts` ضد CSRF، وإضافة ترويسات الأمان/CSP في `next.config.mjs`.
  - **سجل تدقيق الإدارة والتحقق من البيئة:** إضافة `src/lib/server/adminAuditLog.ts`، `src/lib/server/envValidation.ts`، `src/instrumentation.ts`، وتحديث `.env.example`.
  - **تشفير PIN دفاتر الحصص والترحيل `010`:** إضافة `supabase/migrations/20261215000010_captenly_phase3_sessions_rls_audit.sql` وأرشفة المخطط القديم كـ `LEGACY_SCHEMA_DO_NOT_APPLY.sql`، وحذف `src/lib/server/facilityLinksDb.ts` غير المستخدم.
  - **الاختبارات:** إضافة `middleware-m3-csrf.test.ts`, `places-photo-h7-ssrf.test.ts`, `session-h4-revocation.test.ts`, `session-ledgers-h9-pin-hash.test.ts`, و`tests/unit/phase3SecurityHelpers.test.ts`.

### 4. المرحلة 4 — الجودة والأداء وCI وإمكانية الوصول (`44d1a41`)
- **نطاق المشاكل:** `Q-1..Q-4` (21 ملفًا — `+911 / -171`).
- **أبرز التعديلات:**
  - **CI والاعتماديات:** تحديث `.github/workflows/security-qa.yml` و`package-lock.json`.
  - **تجميع اتصالات DB والأدوات المشتركة:** تطوير `src/lib/supabase/pgFallback.ts` وإضافة `src/lib/server/apiValidation.ts` و`src/lib/server/dbHelpers.ts` وتوحيد الاستخدام في `demand-radar`, `leads`, `newsletter`, `public-supply`, و`staff-invitations`.
  - **التصفح بصفحات والكاش (`Q-2`):** إضافة pagination وترويسات الكاش في `public-supply/route.ts`.
  - **الترحيل `011`:** إضافة `supabase/migrations/20261215000011_captenly_phase4_staff_memberships_and_indexes.sql` لعضويات الفريق والفهارس.
  - **إمكانية الوصول (a11y):** تحسينات أساسية في `src/app/layout.tsx` (رابط تخطي للمحتوى الرئيسي)، و`src/app/globals.css`، و`src/components/ResponsiveScreen.tsx`.
  - **الاختبارات:** إضافة `public-supply-q2-pagination-cache.test.ts` و`tests/unit/phase4QualityAndPerf.test.ts`.

### 5. إصلاحات مراجعة الـ Diff النهائية قبل Staging والإنتاج (`ce23e52`)
- **النطاق:** 15 ملفًا (`+116 / -22`).
- معالجة 6 نقاط مراجعة عبر `next.config.mjs`, `member-auth/route.ts`, `memberSession.ts`, `CaptenlyContext.tsx`, `useAuthGoogleAndSession.ts`, `useAuthProfileSync.ts`, `D8.tsx`, `Dotp.tsx`، والترحيلات `009`, `010`, `011`.
- توسيع اختبارات `auth-c5-h5-security.test.ts`, `session-h4-revocation.test.ts`, و`phase3SecurityHelpers.test.ts`.
- تم اختبار وتطبيق الترحيلات `009` ← `010` ← `011` بالترتيب على بيئة التجربة (`staging`) ثم الإنتاج (`aobmijghzsmsnnikefkb`)، وإيقاف مشروع التجربة المنفصل `filsvsfchfcfwcmyibct` مؤقتًا لتوفير الموارد.

---

## ثانيًا: تحسينات تجربة الاستخدام والهاتف وصلاحيات فريق العمل

### 1. إصلاح محول «صلاحيات ودعوات فريق العمل» (`09f879c`)
- **الملفات:** `useRoleClaimsAndStaff.ts`, `SiteHeader.tsx`, `MobileHeader.tsx` (3 ملفات — `+24 / -9`).
- إخفاء المنشأة التي يمتلكها المستخدم أصلًا من قائمة «صلاحيات ودعوات فريق العمل»، وحصر المحول في الوظائف الفعلية التي تم تعيين الحساب بها مع توضيح زر التبديل لوظيفة المنشأة.

### 2. دعم زر الرجوع على الهاتف لإغلاق القوائم والنوافذ (`3949610`)
- **الملفات:** 12 ملفًا (`+470 / -1`).
- إنشاء `src/lib/overlayHistory.ts` و`src/hooks/useBackButtonDismiss.ts` للتعامل مع زر الرجوع في الهاتف/المتصفح بطريقة آمنة تحفظ حالة Next.js App Router بدون تخزين أي بيانات شخصية أو كسر التنقل، وتطبيق ترتيب LIFO عند تكدس النوافذ.
- الربط بـ 9 مكونات:
  - `MobileHeader.tsx` (القائمة الجانبية ونافذة البحث)
  - `FilterModal.tsx`, `LocationModal.tsx`, `AuthGateModal.tsx`
  - `JoinRequestModal.tsx`, `ShareButton.tsx`
  - `FullScreenQrModal.tsx`, `PrintableSwimmerCardModal.tsx`, `QrCameraScannerModal.tsx`
- إضافة اختبار الوحدة `tests/unit/overlayHistory.test.ts`.

---

## ثالثًا: الميزات الجديدة وتحديثات الواجهة والبحث (المرحلتان 1 و2)

### 1. إعادة تصميم توثيق الحسابات وإزالة النصوص القانونية من الواجهة (`2aa6801`)
- **الملفات:** 24 ملفًا (`+788 / -177`).
- **إعادة هيكلة التوثيق (`ClaimAndVerifyClient.tsx`, `role-claims/route.ts`, `register-facility/route.ts`, `AdminDashboardClient.tsx`):**
  - **الكابتن:** استبدال حقول إدخال أرقام الكارنيه والشهادات النصية بخانات تصوير إلزامية (وجه وظهر) مع فحص magic bytes وحفظ الصور بشكل خاص داخل `captenly_role_claims` فقط دون كشفها في الجداول العامة.
  - **المنشآت:** اختيار نوع الجهة من 4 مسارات (`sports_club`, `private_facility`, `academy_in_host_club`, `educational_school`) وعرضها بشارة وتخطيط مراجعة واضح للمشرف.
  - **السبّاح وولي الأمر:** توضيح أن الحساب يعمل مباشرة دون الحاجة لطلب توثيق.
- **تنظيف النصوص القانونية:** إزالة أرقام ومسميات القوانين من حقول الإدخال والبطاقات ورسائل الواجهة والإبقاء عليها فقط في صفحتي `/privacy` و`/terms`.
- **الاختبارات:** إضافة `tests/integration/role-claims-verification-phase1.test.ts` وتحديث `tests/e2e/phase2-remediation.spec.ts`.

### 2. رفع السيرة الذاتية للكابتن + سوق الوظائف والتوظيف المباشر (`2627ce3`)
- **الملفات:** 29 ملفًا (`+7783 / -12`).
- **الترحيل `012`:** إضافة `supabase/migrations/20261216000012_captenly_phase2_cv_and_jobs.sql` (5 جداول مع RLS: `captenly_coach_cvs`, `captenly_jobs`, `captenly_job_applications`, `captenly_job_invitations`, `captenly_saved_jobs`).
- **محلل السيرة الذاتية المحلي المجاني:** إنشاء `src/lib/server/cvParser.ts` (Pure TS + `zlib` لقراءة PDF FlateDecode / DOCX ZIP / DOC، بحد 5MB وفحص magic bytes وتجريد بيانات التواصل من النص المستخرج).
- **6 مسارات API جديدة:**
  - `/api/supabase/coach-cv` و`/api/supabase/coach-cv/download`
  - `/api/supabase/jobs` و`/api/supabase/jobs/saved`
  - `/api/supabase/jobs/applications` (إخفاء بيانات التواصل حتى تصبح الحالة `accepted` ومنع قبول المتقدم لنفسه)
  - `/api/supabase/jobs/coaches` (للمنشآت فقط مع حجب التواصل حتى الموافقة)
- **الصفحات والمكونات الجديدة:**
  - صفحات `/jobs`, `/jobs/[id]`, `/jobs/coaches`
  - `src/components/coach/CoachCvManager.tsx`, `CoachJobsTab.tsx` (مدمجة في `D13.tsx` و`P12.tsx`)
  - `src/components/facility-desk/FacilityJobsTab.tsx` (مدمجة في `FacilityDashboardClient.tsx`)
  - `src/components/jobs/JobsMarketplaceClient.tsx`, `JobDetailClient.tsx`, `HireCoachesClient.tsx`
  - `src/types/jobsAndCv.ts`, `src/lib/jobsLabels.ts`, `src/lib/server/facilityAccess.ts`, `src/lib/server/phase2DbHelpers.ts`
- **التنقل:** إضافة تبويب **«الوظائف»** في الشريط العلوي (`SiteHeader.tsx`) وتبديله مكان «قارن» في الشريط السفلي للهاتف (`SiteDock.tsx`) للحفاظ على 5 تبويبات متوازنة، ورابط في `SiteFooter.tsx`.
- **الاختبارات:** إضافة `tests/unit/cvParser.test.ts` و`tests/integration/jobs-and-cv-phase2.test.ts`.

### 3. تطوير البحث الشامل على مستوى مصر وإعادة تصميم الكباتن الموثقون (`c4ab9af`)
- **الملفات:** 11 ملفًا (`+1233 / -135`).
- **إزالة إطار التركيز المستطيل:** تعديل `src/app/globals.css` لإزالة الإطار المستطيل المزعج من حقول البحث والنصوص مع الإبقاء على حلقة التركيز للوحة المفاتيح على الأزرار والروابط.
- **بحث مفتوح في كل مصر عند الكتابة:** إضافة `ignoreLocationFilter` في `src/lib/hybridDiscovery.ts` وتفعيله في `D23.tsx` و`P6.tsx` بحيث لا يحصر البحث النصي النتائج في مدينة المستخدم بينما تبقى الفلاتر اليدوية للمنطقة كما هي.
- **بحث متعدد الكيانات آمن:** إنشاء `/api/supabase/global-search` (مقيد بمعدل طلبات وبدون أي تسريب لبريد أو هاتف أو `memberCode`) للبحث عن الأندية/الأكاديميات والكباتن والأعضاء العامين (باستثناء `super_admin` و`needs_onboarding` و`self_listed_pending`)، مع مكوني `GlobalSearchBar.tsx` و`MatchedMembersGrid.tsx` في `SiteHeader.tsx` و`MobileHeader.tsx`.
- **إعادة تصميم `/coaches` بهوية `P04`:** تحديث `src/app/coaches/CoachesDirectoryClient.tsx` من التصميم الداكن القديم إلى الهوية الفاتحة الموحدة.
- **الاختبارات:** إضافة `tests/integration/global-search-security.test.ts`.

### 4. أيقونة الوظائف الناعمة واستكمال خريطة الأيقونات (`1856616`)
- **الملف:** `src/components/Icon.tsx` (`+18`).
- ربط `work_outline` و`work` بأيقونة حقيبة التوظيف الناعمة `BriefcaseBusiness` لتتناسق مع سُمك خط باقي أيقونات الشريط السفلي في `SiteDock.tsx`.
- استكمال ربط 9 أسماء أيقونات كانت مفقودة وتعرض الدائرة الافتراضية: `work_history`, `mark_email_unread`, `person_search`, `inbox`, `lan`, `report`, `cloud_done`, `admin_panel_settings`, `ac_unit`.

---

## رابعًا: إصلاحات تسجيل الخروج والنبذة التعريفية ومسار Google الأولي

### 1. تسجيل الخروج بضغطة واحدة بدون جليتش + نافذة النبذة المنبثقة (`7d6493a`)
- **الملفات:** 25 ملفًا (`+943 / -162`).
- **تسجيل الخروج ومنع الدخول التلقائي:**
  - إضافة `clearAllAuthSessionCookies` وتحديث `clearMemberSessionCookie` في `src/lib/memberSession.ts` لمسح `captenly_member_session` وجميع كوكيز NextAuth v4/v5.
  - إضافة `GET /api/auth/member-auth` (`Cache-Control: no-store`) للتحقق من الجلسة على الخادم، وتحديث `POST action="logout"` لمسح الكوكيز كافة.
  - إضافة `EXPLICIT_LOGOUT_KEY` (`markExplicitLogout`, `clearExplicitLogout`, `isExplicitlyLoggedOut`) في `storageHelpers.ts`، وحذف الترحيل التلقائي لبيانات `v5` القديمة من `hydrateLocalState.ts`.
  - تحويل `signOutToGuest` في `useAuthGoogleAndSession.ts` إلى عملية `async` ذرية بقفل يمنع التكرار وتنتظر الخادم وNextAuth قبل التوجيه إلى `/`.
  - إضافة فحص جلسة الخادم مرة واحدة عند التحميل في `CaptenlyContext.tsx` وحارس `onBeforeSignOut` لمنع إعادة حفظ الحساب أثناء الخروج.
  - إزالة المؤقت التلقائي من `RootModalsPortal.tsx` وتقييد `GoogleSessionBridge.tsx` بعدم إعادة الدخول تلقائيًا بعد الخروج الصريح.
  - توحيد أزرار الخروج في `SiteHeader.tsx`, `MobileHeader.tsx`, `AthleteSettingsClient.tsx`, و`AthleteSecuritySettingsClient.tsx`.
- **النبذة التعريفية كواجهة منبثقة وفي أول الصفحة:**
  - إنشاء `src/components/editorial/BioEditorModal.tsx` (عداد حروف `220`، اقتراحات سريعة، إغلاق بزر الرجوع على الهاتف، ومنع المصطلحات الطبية المحظورة).
  - وضع بطاقة **«النبذة التعريفية لحسابك»** أول بطاقة في أعلى `AthleteSettingsClient.tsx` تفتح النافذة المنبثقة، وإزالة حقل النبذة المكرر من `AthleteProfileSocialEditor.tsx` ليقتصر على روابط التواصل.
  - إتاحة فتح النافذة مباشرة من أعلى لوحتي السبّاح (`D15.tsx`, `P2.tsx`) والكابتن (`D13.tsx`, `P12.tsx`).
- **الاختبارات:** إضافة `tests/unit/logoutStorageGuard.test.ts` و`tests/integration/logout-and-session-check.test.ts` وتحديث اختبار `remediation-regression.spec.ts`.

### 2. تحديث نص بطاقة الكابتن في شاشة إعداد الحساب الأولي (`c88b6a9`)
- **الملف:** `src/screens/D1.tsx` (`+1 / -1`).
- التحقق من مسار دخول Google لأول مرة والتأكد من أنه لا يسجل الحساب تلقائيًا ولا يختار نوعًا عشوائيًا، بل يحوّل المستخدم إلزاميًا إلى `/auth/onboarding`.
- تحديث وصف بطاقة «كابتن سباحة» إلى: *"تقديم طلب توثيق الكابتن بصور الكارنيه والشهادات لتفعيل لوحة الكابتن والظهور الموثّق."* ليتطابق مع المسار الفعلي إلى `/claim?mode=coach`.

---

## خامسًا: ملفات ترحيل قاعدة البيانات المطبّقة على الإنتاج (`aobmijghzsmsnnikefkb`)

| ملف الترحيل | الغرض الرئيسي | حالة RLS |
| --- | --- | --- |
| `20261215000009_captenly_phase2_auth_otp_ratelimit.sql` | أعمدة تحقق البريد/OTP وجدول/دالة حد المعدل الذري (`captenly_check_rate_limit`) | مفعّل |
| `20261215000010_captenly_phase3_sessions_rls_audit.sql` | إصدار الجلسة `session_version`، تشفير PIN دفاتر الحصص، وسجل تدقيق الإدارة | مفعّل |
| `20261215000011_captenly_phase4_staff_memberships_and_indexes.sql` | جدول عضويات وصلاحيات فريق العمل والفهارس الداعمة للأداء | مفعّل |
| `20261216000012_captenly_phase2_cv_and_jobs.sql` | 5 جداول جديدة: `captenly_coach_cvs`, `captenly_jobs`, `captenly_job_applications`, `captenly_job_invitations`, `captenly_saved_jobs` | مفعّل على الجداول الـ 5 |

---

## سادسًا: الفهرس الزمني للكوميتات (Commit Index)

| SHA | التاريخ | الوصف | حجم التعديل |
| --- | --- | --- | --- |
| `252a73f` | 2026-12-15 | `fix(security): phase 1 critical authz hardening (C-1..C-4, H-10)` | 17 ملفًا (`+2056 / -603`) |
| `b28c7cf` | 2026-12-15 | `fix(security): phase 2 pre-launch hardening (C-5, H-1..H-3, H-5, H-6, H-8)` | 25 ملفًا (`+3252 / -526`) |
| `ad26739` | 2026-12-15 | `fix(security): phase 3 hardening (H-4, H-7, H-9, M-1..M-7)` | 46 ملفًا (`+2846 / -740`) |
| `44d1a41` | 2026-12-15 | `perf(qa): phase 4 CI, dependencies, DB pooling, backend helpers & basic a11y (Q-1..Q-4)` | 21 ملفًا (`+911 / -171`) |
| `ce23e52` | 2026-12-15 | `fix(auth,csp,migrations): resolve diff-review regressions before staging` | 15 ملفًا (`+116 / -22`) |
| `09f879c` | 2026-12-15 | `fix(ui): hide own facility from staff switcher and clarify staff mode toggle` | 3 ملفات (`+24 / -9`) |
| `3949610` | 2026-12-15 | `feat(mobile-ux): dismiss mobile drawer and modals on browser back button` | 12 ملفًا (`+470 / -1`) |
| `2aa6801` | 2026-12-16 | `feat(phase1): redesign verification flows and remove law text from UI` | 24 ملفًا (`+788 / -177`) |
| `2627ce3` | 2026-12-16 | `feat(phase2): add coach CV parser, jobs marketplace, and nav links` | 29 ملفًا (`+7783 / -12`) |
| `c4ab9af` | 2026-12-16 | `feat(search,ui): fix search focus ring, add nationwide multi-entity search, and redesign P04 coaches header` | 11 ملفًا (`+1233 / -135`) |
| `1856616` | 2026-12-16 | `ui(icons): map soft rounded BriefcaseBusiness for jobs dock and missing icon aliases` | ملف واحد (`+18`) |
| `7d6493a` | 2026-12-16 | `fix(auth,ui): make logout atomic 1-click without auto-relogin and move bio to top popup modal` | 25 ملفًا (`+943 / -162`) |
| `c88b6a9` | 2026-12-16 | `copy(onboarding): align coach role card description with verification flow` | ملف واحد (`+1 / -1`) |

---

## سابعًا: الخطوات القادمة في خارطة الطريق

1. **المرحلة 3 — أداء السبّاح، المهارات الـ 6، المعايير العمرية، وتقييم الكابتن (`M12`, `M13`, `C08`):** إتاحة التعديل الحر الكامل للكابتن على قائمة المهارات والمعايير العمرية والملاحظات (مع إخفاء ملاحظات الكابتن الخاصة عن ولي الأمر والسبّاح على مستوى API/DB/RLS).
2. **المرحلة 4 — الاستيراد الجماعي لملفات المنشآت (`F13`, `F14`, `F15`):** تحليل محلي على الخادم لملفات `XLSX/CSV/DOCX/PPTX` (حتى 10MB / 500 صف) مع قالب `.xlsx` وتقرير نتائج قابل للتنزيل.
3. **المرحلة 5 — حساب ولوحة المدارس التعليمية وصلاحيات الفريق (`F16`, `F17`, `F18`):** مسار `/dashboard/school` مع موافقة ولي الأمر وحجب رقم هاتف ولي الأمر لغير المصرح لهم وسجل تدقيق الصلاحيات.
