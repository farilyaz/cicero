import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { decode, parseCsv, parseFile } from "../lib/parse-files.ts";

const fixture = (n: string) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const textOf = async (n: string, b: Buffer) => (await parseFile(n, b, "auto")).parts.map((p) => `[${p.locator}] ${p.text}`).join("\n");

/** A minimal PDF. An empty string makes a page with no text layer, like a scan. */
function pdf(pages: string[]) {
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}]/Count ${pages.length}>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  pages.forEach((t, i) => {
    const stream = t ? `BT /F1 12 Tf 40 700 Td (${t}) Tj ET` : "0 0 100 100 re f";
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${stream.length}>>stream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n"; const at: number[] = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj${o}endobj\n`; });
  const x = out.length;
  return Buffer.from(`${out}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
}

test("Word files keep table rows, lists, and headers", async () => {
  const text = await textOf("policy.docx", fixture("policy.docx"));
  assert.match(text, /Access is reviewed quarterly by the system owner\./);
  assert.match(text, /AWS \| T\. Reyl \| 20 Feb 2026/);
  assert.match(text, /Zendesk \| M\. Oduya \| not done/);
  assert.match(text, /MFA & tokens < 12 months/);
  const zip = await JSZip.loadAsync(fixture("policy.docx"));
  zip.file("word/header1.xml", '<w:hdr><w:p><w:r><w:t>Version 4.1</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">Approved by the CEO &#8211; R&amp;D</w:t></w:r></w:p></w:hdr>');
  assert.match(await textOf("policy.docx", await zip.generateAsync({ type: "nodebuffer" })), /\[header and footer\] Version 4\.1 Approved by the CEO – R&D/);
});

test("PowerPoint files keep slides and speaker notes", async () => {
  const text = await textOf("slides.pptx", fixture("slides.pptx"));
  assert.match(text, /\[slide \d\] [\s\S]*73% complete/);
  assert.match(text, /speaker notes\] Follow-up was agreed for January\./);
});

test("a scanned page inside a typed PDF is noticed", async () => {
  const typed = "This policy was approved by the board and applies to all staff.";
  const r = await parseFile("p.pdf", pdf([typed, "", typed]), "auto");
  assert.deepEqual([r.pages, r.scanned, r.parts.map((p) => p.locator)], [3, [2], ["page 1", "page 3"]]);
});

test("spreadsheets show what a person sees", async () => {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Log");
  ws.addRow(["Course", "Completion", "Link"]);
  ws.addRow(["Security", 0.73, { text: { richText: [{ text: "Evidence " }, { text: "file" }] }, hyperlink: "https://example.com" }]);
  ws.getCell("B2").numFmt = "0%";
  assert.match(await textOf("log.xlsx", Buffer.from(await wb.xlsx.writeBuffer())), /Security \| 73% \| Evidence file/);
});

test("text files in other encodings and separators are read", async () => {
  assert.equal(decode(Buffer.from("\ufeffRévision", "utf16le")), "Révision");
  assert.equal(decode(Buffer.from([0x52, 0xe9, 0x76])), "Rév");
  assert.deepEqual(parseCsv('Ref;Question;Answer\n1;"Is it safe; really?";Yes, always'), [["Ref", "Question", "Answer"], ["1", "Is it safe; really?", "Yes, always"]]);
  assert.deepEqual(parseCsv("a,b\n1;2,3"), [["a", "b"], ["1;2", "3"]]);
});

test("broken and locked files get a clear message", async () => {
  const locked = Buffer.concat([Buffer.from("d0cf11e0a1b11ae1", "hex"), Buffer.alloc(600)]);
  for (const ext of ["docx", "xlsx", "pptx"]) {
    await assert.rejects(parseFile(`x.${ext}`, locked, "auto"), /password-protected/);
    await assert.rejects(parseFile(`x.${ext}`, Buffer.from("not an office file"), "auto"), /damaged/, ext);
  }
  await assert.rejects(parseFile("x.pdf", Buffer.from("not a pdf"), "auto"), /damaged/);
});
