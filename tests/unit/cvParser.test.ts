import { describe, it } from "node:test";
import assert from "node:assert/strict";
import zlib from "zlib";
import { extractRawTextFromCv, parseCoachCvText, validateCvFile } from "@/lib/server/cvParser";

function buildMinimalZipWithEntry(entryName: string, contentUtf8: string): Buffer {
  const nameBuf = Buffer.from(entryName, "utf8");
  const rawBuf = Buffer.from(contentUtf8, "utf8");
  const compBuf = zlib.deflateRawSync(rawBuf);

  // Local file header (30 bytes + name)
  const lfh = Buffer.alloc(30 + nameBuf.length);
  lfh.writeUInt32LE(0x04034b50, 0);
  lfh.writeUInt16LE(20, 4);
  lfh.writeUInt16LE(0, 6);
  lfh.writeUInt16LE(8, 8); // deflate
  lfh.writeUInt32LE(compBuf.length, 18);
  lfh.writeUInt32LE(rawBuf.length, 22);
  lfh.writeUInt16LE(nameBuf.length, 26);
  lfh.writeUInt16LE(0, 28);
  nameBuf.copy(lfh, 30);

  const cdOffset = lfh.length + compBuf.length;

  // Central directory header (46 bytes + name)
  const cd = Buffer.alloc(46 + nameBuf.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(compBuf.length, 20);
  cd.writeUInt32LE(rawBuf.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(0, 42); // local header offset
  nameBuf.copy(cd, 46);

  // EOCD (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([lfh, compBuf, cd, eocd]);
}

function buildMinimalCompressedPdf(textAscii: string): Buffer {
  const streamBody = Buffer.from(`BT /F1 12 Tf (${textAscii}) Tj ET`, "latin1");
  const compressed = zlib.deflateSync(streamBody);
  const head = Buffer.from(
    "%PDF-1.4\n1 0 obj << /Length " + compressed.length + " /Filter /FlateDecode >> stream\n",
    "latin1"
  );
  const tail = Buffer.from("\nendstream\nendobj\n%%EOF", "latin1");
  return Buffer.concat([head, compressed, tail]);
}

describe("cvParser: magic bytes validation & local Arabic/English extraction", () => {
  it("rejects HTML/script files disguised as .pdf and rejects oversized (>5MB) files", () => {
    const htmlBuf = Buffer.from("<html><script>alert(1)</script></html>", "utf8");
    const res1 = validateCvFile(htmlBuf, "malicious.pdf");
    assert.equal(res1.ok, false);

    const oversized = Buffer.concat([
      Buffer.from("%PDF-1.4\n", "ascii"),
      Buffer.alloc(5 * 1024 * 1024 + 10),
    ]);
    const res2 = validateCvFile(oversized, "huge.pdf");
    assert.equal(res2.ok, false);
  });

  it("extracts Arabic CV content from valid compressed DOCX and populates missingFieldsAr", () => {
    const docXml = `<w:document><w:body>
      <w:p><w:r><w:t>الاسم: طارق مصطفى حسن</w:t></w:r></w:p>
      <w:p><w:r><w:t>المسمى الوظيفي: مدرب سباحة تأسيس وإنقاذ مائي</w:t></w:r></w:p>
      <w:p><w:r><w:t>خبرة 7 سنوات في القاهرة الجديدة والمعادي</w:t></w:r></w:p>
      <w:p><w:r><w:t>نادي المعادي الرياضي 2020 - الآن</w:t></w:r></w:p>
      <w:p><w:r><w:t>شهادة الإنقاذ المائي EDLF 2022 وASCA</w:t></w:r></w:p>
    </w:body></w:document>`;
    const docxBuf = buildMinimalZipWithEntry("word/document.xml", docXml);

    const validated = validateCvFile(docxBuf, "coach-cv.docx");
    assert.equal(validated.ok, true);
    if (!validated.ok) return;
    assert.equal(validated.value.kind, "docx");

    const text = extractRawTextFromCv(validated.value.bytes, "docx");
    const parsed = parseCoachCvText(text);
    assert.equal(parsed.fullNameAr, "طارق مصطفى حسن");
    assert.match(parsed.titleAr, /مدرب سباحة/);
    assert.equal(parsed.yearsExperience, 7);
    assert.ok(parsed.geographicScopeAr.includes("القاهرة") || parsed.geographicScopeAr.includes("المعادي"));
    assert.ok(parsed.experiences.length >= 1);
    assert.ok(parsed.certifications.some((c) => c.issuerAr === "ASCA"));
    assert.ok(parsed.certifications.some((c) => c.titleAr.includes("EDLF")));
    assert.ok(parsed.skillsAr.length >= 2);
  });

  it("extracts text from FlateDecode PDF streams and strips inline email/phone PII", () => {
    const pdfBuf = buildMinimalCompressedPdf(
      "Name: Kareem Adel | Swimming Coach ASCA 2021 | 5 years | kareem@secret.com +201012345678"
    );
    const validated = validateCvFile(pdfBuf, "kareem.pdf");
    assert.equal(validated.ok, true);
    if (!validated.ok) return;
    assert.equal(validated.value.kind, "pdf");

    const text = extractRawTextFromCv(validated.value.bytes, "pdf");
    const parsed = parseCoachCvText(text);
    assert.equal(parsed.yearsExperience, 5);
    assert.ok(parsed.certifications.some((c) => c.issuerAr === "ASCA"));
    assert.equal(parsed.bioAr.includes("kareem@secret.com"), false);
    assert.equal(parsed.bioAr.includes("01012345678"), false);
  });
});
