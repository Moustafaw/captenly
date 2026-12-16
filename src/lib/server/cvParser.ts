import zlib from "zlib";
import type {
  CoachCvCertification,
  CoachCvExperience,
  CoachCvExtractedData,
} from "@/types/jobsAndCv";

export type CvFileKind = "pdf" | "docx" | "doc";

export const MAX_CV_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ValidatedCvFile {
  kind: CvFileKind;
  mime: string;
  safeFileName: string;
  sizeBytes: number;
  bytes: Buffer;
}

const MIME_BY_KIND: Record<CvFileKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
};

function sanitizeFileName(raw: string): string {
  const base = raw.replace(/[\\/]+/g, "_").replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim();
  return base.slice(0, 140) || "coach-cv";
}

function findZipEntryText(buffer: Buffer, targetEntry: string): string | null {
  // Parse ZIP local file headers or End-of-Central-Directory (PK\x05\x06)
  // First search Central Directory from the end (robust for DOCX even with data descriptors)
  let eocdOffset = -1;
  const minStart = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minStart; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  const readEntry = (
    localHeaderOffset: number,
    compressedSizeHint?: number
  ): string | null => {
    if (localHeaderOffset < 0 || localHeaderOffset + 30 > buffer.length) return null;
    if (
      buffer[localHeaderOffset] !== 0x50 ||
      buffer[localHeaderOffset + 1] !== 0x4b ||
      buffer[localHeaderOffset + 2] !== 0x03 ||
      buffer[localHeaderOffset + 3] !== 0x04
    ) {
      return null;
    }
    const method = buffer.readUInt16LE(localHeaderOffset + 8);
    const compSize = compressedSizeHint ?? buffer.readUInt32LE(localHeaderOffset + 18);
    const nameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const extraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + nameLen + extraLen;
    if (dataStart > buffer.length) return null;
    const boundedSize = Math.min(compSize, buffer.length - dataStart);
    const slice = buffer.subarray(dataStart, dataStart + boundedSize);
    if (method === 0) return slice.toString("utf8");
    if (method === 8) {
      try {
        return zlib.inflateRawSync(slice, { maxOutputLength: 8 * 1024 * 1024 }).toString("utf8");
      } catch {
        return null;
      }
    }
    return null;
  };

  if (eocdOffset >= 0) {
    const cdSize = buffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    let pos = cdOffset;
    const cdEnd = Math.min(buffer.length, cdOffset + cdSize);
    while (pos + 46 <= cdEnd) {
      if (
        buffer[pos] !== 0x50 ||
        buffer[pos + 1] !== 0x4b ||
        buffer[pos + 2] !== 0x01 ||
        buffer[pos + 3] !== 0x02
      ) {
        break;
      }
      const compSize = buffer.readUInt32LE(pos + 20);
      const nameLen = buffer.readUInt16LE(pos + 28);
      const extraLen = buffer.readUInt16LE(pos + 30);
      const commentLen = buffer.readUInt16LE(pos + 32);
      const localOffset = buffer.readUInt32LE(pos + 42);
      const name = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
      if (name === targetEntry) {
        return readEntry(localOffset, compSize);
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
  }

  // Fallback scan of local headers
  let p = 0;
  while (p + 30 <= buffer.length) {
    if (
      buffer[p] === 0x50 &&
      buffer[p + 1] === 0x4b &&
      buffer[p + 2] === 0x03 &&
      buffer[p + 3] === 0x04
    ) {
      const compSize = buffer.readUInt32LE(p + 18);
      const nameLen = buffer.readUInt16LE(p + 26);
      const extraLen = buffer.readUInt16LE(p + 28);
      const name = buffer.subarray(p + 30, p + 30 + nameLen).toString("utf8");
      if (name === targetEntry) {
        return readEntry(p, compSize > 0 ? compSize : undefined);
      }
      const step = 30 + nameLen + extraLen + Math.max(compSize, 1);
      p += step;
    } else {
      p++;
    }
  }
  return null;
}

export function validateCvFile(
  bytes: Buffer,
  fileName: string
): { ok: true; value: ValidatedCvFile } | { ok: false; messageAr: string } {
  if (!bytes || bytes.length === 0) {
    return { ok: false, messageAr: "الملف المرفوع فارغ، يرجى اختيار ملف سيرة ذاتية صحيح." };
  }
  if (bytes.length > MAX_CV_FILE_BYTES) {
    return { ok: false, messageAr: "حجم الملف يتجاوز الحد الأقصى المسموح (5 ميجابايت)." };
  }

  const safeFileName = sanitizeFileName(fileName);
  const lower = safeFileName.toLowerCase();

  // Check PDF magic bytes: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return {
      ok: true,
      value: {
        kind: "pdf",
        mime: MIME_BY_KIND.pdf,
        safeFileName: lower.endsWith(".pdf") ? safeFileName : `${safeFileName}.pdf`,
        sizeBytes: bytes.length,
        bytes,
      },
    };
  }

  // Check DOCX (ZIP PK\x03\x04 containing word/document.xml)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    const docXml = findZipEntryText(bytes, "word/document.xml");
    if (docXml !== null) {
      return {
        ok: true,
        value: {
          kind: "docx",
          mime: MIME_BY_KIND.docx,
          safeFileName: lower.endsWith(".docx") ? safeFileName : `${safeFileName}.docx`,
          sizeBytes: bytes.length,
          bytes,
        },
      };
    }
    return {
      ok: false,
      messageAr: "ملف مضغوط غير مدعوم — يرجى رفع ملف DOCX أو PDF أو DOC صحيح.",
    };
  }

  // Check legacy DOC (OLE2 Compound File: D0 CF 11 E0 A1 B1 1A E1)
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    return {
      ok: true,
      value: {
        kind: "doc",
        mime: MIME_BY_KIND.doc,
        safeFileName: lower.endsWith(".doc") ? safeFileName : `${safeFileName}.doc`,
        sizeBytes: bytes.length,
        bytes,
      },
    };
  }

  return {
    ok: false,
    messageAr: "صيغة الملف غير مدعومة. الصيغ المقبولة فقط: PDF أو DOC أو DOCX.",
  };
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:br[^>]*\/>/g, "\n")
    .replace(/<w:tab[^>]*\/>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === "n") {
        out += "\n";
        i++;
        continue;
      }
      if (next === "r" || next === "t") {
        out += " ";
        i++;
        continue;
      }
      if (next === "(" || next === ")" || next === "\\") {
        out += next;
        i++;
        continue;
      }
      if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || "";
        if (oct) {
          out += String.fromCharCode(parseInt(oct, 8));
          i += oct.length;
          continue;
        }
      }
    }
    out += ch;
  }
  return out;
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length < 2) return "";
  const bytes = Buffer.from(clean.length % 2 === 0 ? clean : `${clean}0`, "hex");
  // Check UTF-16BE BOM or null-interleaved high bytes
  if (bytes.length >= 2 && ((bytes[0] === 0xfe && bytes[1] === 0xff) || bytes[0] === 0x06 || (bytes.length >= 4 && bytes[0] === 0x00))) {
    let s = "";
    const start = bytes[0] === 0xfe && bytes[1] === 0xff ? 2 : 0;
    for (let i = start; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code >= 0x20) s += String.fromCharCode(code);
    }
    return s;
  }
  return bytes.toString("latin1").replace(/[^\x20-\x7e\u0600-\u06ff]/g, " ");
}

function extractTextFromPdfContentStream(content: string): string {
  const parts: string[] = [];
  const btRegex = /BT([\s\S]*?)ET/g;
  let block: RegExpExecArray | null;
  while ((block = btRegex.exec(content)) !== null) {
    const body = block[1];
    // Extract literal strings (...) and hex strings <...>
    let i = 0;
    while (i < body.length) {
      if (body[i] === "(") {
        let depth = 1;
        let j = i + 1;
        while (j < body.length && depth > 0) {
          if (body[j] === "\\") {
            j += 2;
            continue;
          }
          if (body[j] === "(") depth++;
          else if (body[j] === ")") depth--;
          j++;
        }
        const inner = body.slice(i + 1, j - 1);
        const decoded = decodePdfLiteralString(inner).trim();
        if (decoded) parts.push(decoded);
        i = j;
      } else if (body[i] === "<" && body[i + 1] !== "<") {
        const end = body.indexOf(">", i + 1);
        if (end > i) {
          const decoded = decodePdfHexString(body.slice(i + 1, end)).trim();
          if (decoded) parts.push(decoded);
          i = end + 1;
        } else {
          i++;
        }
      } else {
        i++;
      }
    }
    parts.push("\n");
  }
  return parts.join(" ");
}

export function extractRawTextFromCv(buffer: Buffer, kind: CvFileKind): string {
  if (kind === "docx") {
    const xml = findZipEntryText(buffer, "word/document.xml");
    if (!xml) return "";
    return decodeXmlEntities(xml);
  }

  if (kind === "pdf") {
    const rawStr = buffer.toString("latin1");
    const chunks: string[] = [];
    // Direct uncompressed streams or inline BT/ET
    const direct = extractTextFromPdfContentStream(rawStr);
    if (direct.trim()) chunks.push(direct);

    // FlateDecode compressed streams
    let cursor = 0;
    while (chunks.length < 40) {
      const streamIdx = rawStr.indexOf("stream", cursor);
      if (streamIdx < 0) break;
      const endStreamIdx = rawStr.indexOf("endstream", streamIdx + 6);
      if (endStreamIdx < 0) break;
      let dataStart = streamIdx + 6;
      if (rawStr[dataStart] === "\r" && rawStr[dataStart + 1] === "\n") dataStart += 2;
      else if (rawStr[dataStart] === "\n" || rawStr[dataStart] === "\r") dataStart += 1;
      const slice = buffer.subarray(dataStart, endStreamIdx);
      try {
        const inflated = zlib.inflateSync(slice, { maxOutputLength: 4 * 1024 * 1024 });
        const text = extractTextFromPdfContentStream(inflated.toString("latin1"));
        if (text.trim()) chunks.push(text);
      } catch {
        // Not deflate or different filter — skip safely
      }
      cursor = endStreamIdx + 9;
    }

    return chunks
      .join("\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{2,}/g, "\n")
      .trim();
  }

  // Legacy DOC: scan UTF-16LE / ASCII / Arabic runs
  const utf16Text = buffer
    .toString("utf16le")
    .replace(/[^\x20-\x7e\u0600-\u06ff\n\r\t،.:\-/()]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  if (utf16Text.length >= 20) return utf16Text;
  return buffer
    .toString("utf8")
    .replace(/[^\x20-\x7e\u0600-\u06ff\n\r\t،.:\-/()]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

const KNOWN_GOVERNORATES = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الغربية",
  "الدقهلية",
  "الشرقية",
  "المنوفية",
  "البحيرة",
  "الإسماعيلية",
  "بورسعيد",
  "السويس",
  "دمياط",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "جنوب سيناء",
  "شمال سيناء",
  "مطروح",
  "كفر الشيخ",
  "العاشر من رمضان",
  "مدينة نصر",
  "المعادي",
  "التجمع",
  "الشيخ زايد",
  "أكتوبر",
];

const KNOWN_CERTS_CATALOG: Array<{ pattern: RegExp; titleAr: string; issuerAr: string }> = [
  { pattern: /\bASCA\b|الجمعية الأمريكية/i, titleAr: "شهادة تدريب سباحة دولية ASCA", issuerAr: "ASCA" },
  { pattern: /\bFINA\b|World Aquatics|الاتحاد الدولي/i, titleAr: "اعتماد الاتحاد الدولي للسباحة", issuerAr: "World Aquatics" },
  { pattern: /\bEDLF\b|الغوص والإنقاذ|إنقاذ مائي|Lifeguard/i, titleAr: "شهادة الإنقاذ المائي والإسعافات (EDLF)", issuerAr: "الاتحاد المصري للغوص والإنقاذ" },
  { pattern: /\bESF\b|الاتحاد المصري للسباحة|بطاقة اتحاد السباحة/i, titleAr: "اعتماد الاتحاد المصري للسباحة", issuerAr: "الاتحاد المصري للسباحة" },
  { pattern: /النقابة العامة للمهن الرياضية|نقابة المهن الرياضية|كارنيه النقابة/i, titleAr: "عضوية نقابة المهن الرياضية", issuerAr: "نقابة المهن الرياضية" },
  { pattern: /كلية التربية الرياضية|بكالوريوس تربية رياضية/i, titleAr: "بكالوريوس التربية الرياضية", issuerAr: "جامعة مصرية" },
  { pattern: /\bCPR\b|إسعافات أولية|First Aid/i, titleAr: "شهادة الإسعافات الأولية والإنعاش (CPR)", issuerAr: "اعتماد إسعافات" },
  { pattern: /\bAUSTSWIM\b/i, titleAr: "شهادة تعليم السباحة AUSTSWIM", issuerAr: "AUSTSWIM" },
];

const KNOWN_SKILLS_CATALOG: Array<{ pattern: RegExp; labelAr: string }> = [
  { pattern: /تعليم السباحة|تأسيس|مبتدئين|أطفال|Learn to Swim/i, labelAr: "تعليم السباحة للمبتدئين والأطفال" },
  { pattern: /سباحة حرة|فراشة|صدر|ظهر|تجهيز|بطولات|Competitive|Strokes/i, labelAr: "تدريب وتأهيل الفرق والسباحات الأربع" },
  { pattern: /إنقاذ|أمان مائي|Lifeguard|Safety/i, labelAr: "الإنقاذ المائي والأمان" },
  { pattern: /سيدات|بنات|Ladies/i, labelAr: "تدريب سباحة السيدات" },
  { pattern: /ذوي الهمم|احتياجات خاصة|تأهيل حركي|Special Needs/i, labelAr: "تدريب ذوي الهمم بالماء" },
  { pattern: /مدارس|نشاط مدرسي|School/i, labelAr: "برامج سباحة المدارس" },
  { pattern: /QR|تقييم رقمي|تخطيط حصص|أداء/i, labelAr: "تحليل الأداء وتخطيط البرامج التدريبية" },
];

function stripInlineContactPii(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "")
    .replace(/(?:\+?2?0)?1[0125]\d{8}/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function parseCoachCvText(rawText: string, fallbackNameAr = ""): CoachCvExtractedData {
  const cleanText = rawText.replace(/\r/g, "").trim();
  const lines = cleanText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  // 1. Name: prefer explicit label or first meaningful short non-contact line
  let fullNameAr = fallbackNameAr.trim();
  const nameLabel = cleanText.match(/(?:الاسم|الاسم الكامل|Name)\s*[:：]\s*([^\n]{3,60})/i);
  if (nameLabel?.[1]) {
    fullNameAr = stripInlineContactPii(nameLabel[1]);
  } else if (!fullNameAr && lines[0]) {
    const candidate = stripInlineContactPii(lines[0]);
    if (candidate.length >= 3 && candidate.length <= 60) {
      fullNameAr = candidate;
    }
  }

  // 2. Title
  let titleAr = "";
  const titleLabel = cleanText.match(/(?:المسمى الوظيفي|المسمى|التخصص|Title|Role)\s*[:：]\s*([^\n]{3,80})/i);
  if (titleLabel?.[1]) {
    titleAr = stripInlineContactPii(titleLabel[1]);
  } else {
    const titleLine = lines.find((l) =>
      /(?:مدرب سباحة|كابتن سباحة|منقذ مائي|Swimming Coach|Head Coach|Aquatics)/i.test(l)
    );
    if (titleLine) titleAr = stripInlineContactPii(titleLine).slice(0, 80);
  }

  // 3. Years experience
  let yearsExperience = 0;
  const expMatch =
    cleanText.match(/(\d{1,2})\s*(?:\+?\s*)?(?:سنة|سنوات|عام|أعوام)\s*(?:من\s*)?(?:الخبرة|خبرة|في التدريب)?/i) ||
    cleanText.match(/(?:الخبرة|Experience)\s*[:：]?\s*(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?|سنة|سنوات)?/i) ||
    cleanText.match(/\b(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?)\b/i);
  if (expMatch?.[1]) {
    const parsed = Number(expMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 50) {
      yearsExperience = parsed;
    }
  }

  // 4. Geographic scope
  const matchedLocations = KNOWN_GOVERNORATES.filter((g) => cleanText.includes(g));
  const geographicScopeAr = matchedLocations.slice(0, 3).join("، ");

  // 5. Languages
  const languagesAr: string[] = [];
  if (/[\u0600-\u06ff]/.test(cleanText) || /العربية|Arabic/i.test(cleanText)) languagesAr.push("العربية");
  if (/الإنجليزية|English|الانجليزية/i.test(cleanText)) languagesAr.push("الإنجليزية");
  if (/الفرنسية|French/i.test(cleanText)) languagesAr.push("الفرنسية");

  // 6. Work experiences (lines mentioning نادي / أكاديمية / مدرسة / مسبح / Club / Academy / School)
  const experiences: CoachCvExperience[] = [];
  const seenEntity = new Set<string>();
  for (const line of lines) {
    if (experiences.length >= 6) break;
    if (/(?:نادي|أكاديمية|مدرسة|مسبح|حمام سباحة|Academy|Club|School|Pool)/i.test(line) && line.length >= 6 && line.length <= 140) {
      const cleaned = stripInlineContactPii(line);
      if (!cleaned || seenEntity.has(cleaned)) continue;
      seenEntity.add(cleaned);
      const yearSpan = cleaned.match(/((?:19|20)\d{2}\s*[-–—]\s*(?:(?:19|20)\d{2}|حتى الآن|الآن|Present))/i)?.[1] || "";
      experiences.push({
        id: `exp-${experiences.length + 1}`,
        roleTitleAr: titleAr || "مدرب سباحة",
        entityNameAr: cleaned.replace(yearSpan, "").replace(/[()]/g, "").trim().slice(0, 100),
        periodAr: yearSpan || "بحاجة لتأكيد المدة",
        isCurrent: /حتى الآن|الآن|Present/i.test(cleaned),
      });
    }
  }

  // 7. Certifications
  const certifications: CoachCvCertification[] = [];
  for (const item of KNOWN_CERTS_CATALOG) {
    if (item.pattern.test(cleanText)) {
      const nearbyYear = cleanText.match(new RegExp(`${item.pattern.source}[\\s\\S]{0,40}?((?:19|20)\\d{2})`, "i"))?.[1];
      certifications.push({
        id: `cert-${certifications.length + 1}`,
        titleAr: item.titleAr,
        issuerAr: item.issuerAr,
        year: nearbyYear,
        missingDetails: !nearbyYear,
      });
    }
  }

  // 8. Skills
  const skillsAr = KNOWN_SKILLS_CATALOG.filter((s) => s.pattern.test(cleanText)).map((s) => s.labelAr);

  // 9. Bio snippet
  const bioLine = lines.find((l) => l.length >= 30 && !l.includes("@")) || "";
  const bioAr = stripInlineContactPii(bioLine).slice(0, 400);

  // 10. Missing fields detection (strictly honest — highlights incomplete slots for Step C07 review)
  const missingFieldsAr: string[] = [];
  if (!fullNameAr) missingFieldsAr.push("الاسم الكامل");
  if (!titleAr) missingFieldsAr.push("المسمى التدريبي");
  if (!yearsExperience) missingFieldsAr.push("عدد سنوات الخبرة");
  if (!geographicScopeAr) missingFieldsAr.push("النطاق الجغرافي (المحافظة/المدينة)");
  if (experiences.length === 0) missingFieldsAr.push("أماكن العمل السابقة أو الحالية");
  if (certifications.length === 0) missingFieldsAr.push("الشهادات التدريبية أو الإنقاذ");
  if (certifications.some((c) => c.missingDetails)) {
    missingFieldsAr.push("سنة الإصدار لبعض الشهادات المستخرجة");
  }

  return {
    fullNameAr,
    titleAr,
    yearsExperience,
    geographicScopeAr,
    languagesAr: languagesAr.length > 0 ? languagesAr : ["العربية"],
    bioAr,
    experiences,
    certifications,
    skillsAr,
    missingFieldsAr,
  };
}
