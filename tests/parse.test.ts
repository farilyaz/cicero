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

const csv = (rows: string[]) => parseFile("t.csv", Buffer.from(rows.join("\n")), "evidence");
const textIn = (p: { parts: { locator: string; text: string }[] }) => p.parts.map((x) => `[${x.locator}] ${x.text}`).join("\n");

test("an empty cell in a register is shown, not dropped", async () => {
  const t = textIn(await csv(["Asset register 2026", "Asset,Owner,Room", "Laptop 1,Ann,A", "Laptop 2,,B", "Laptop 3,Bo,", "Laptop 4,Cy,D", "Updated by IT"]));
  assert.match(t, /Laptop 2 \| \(blank\) \| B/);
  assert.match(t, /Laptop 3 \| Bo \| \(blank\)/);
  assert.match(t, /4 records in rows 3 to 6/);
  assert.match(t, /- Owner: blank in 1 \(row 4\)/);
  assert.match(t, /Not counted, .*: row 7/);
  assert.ok(!/Updated by IT \|/.test(t));
});

test("problems deep in a long register are counted by row", async () => {
  const row = (i: number) => `Laptop ${i},${i === 7000 ? "" : `Owner ${i % 40}`},${i === 8000 ? "Never" : i === 9000 ? "2019-02-03" : `2026-0${(i % 9) + 1}-11`},S${i === 9500 ? 10 : i},${i === 6000 ? 12 : 60 + (i % 40)}`;
  const p = await csv(["Asset,Owner,Last checked,Serial,Score", ...Array.from({ length: 12_000 }, (_, i) => row(i))]);
  const all = p.parts.filter((x) => x.locator.endsWith("counted by software")).map((x) => x.text).join("\n");
  assert.match(all, /12,000 records in rows 2 to 12001/);
  assert.match(all, /Owner: blank in 1 \(row 7002\); 40 different values/);
  assert.match(all, /earliest: 2019-02-03 \(row 9002\)/);
  assert.match(all, /not a date in 1: “Never” \(row 8002\)/);
  assert.match(all, /1 repeated: “S10” \(rows 12, 9502\)/);
  assert.match(all, /numbers from 12 \(row 6002\) to 99/);
  assert.ok(p.parts.filter((x) => /, rows \d/.test(x.locator)).every((x) => /Asset \| Owner \| Last checked/.test(x.text)), "every part names its columns");
});

test("dates are read only when their order is certain", async () => {
  const dates = async (list: string[]) => textIn(await csv(["Item,Reviewed", ...list.map((d, i) => `Item ${i},${d}`)]));
  assert.match(await dates(["25/03/2026", "02/04/2026", "01/12/2025", "09/09/2026"]), /dates from 2025-12-01 to 2026-09-09/);
  assert.match(await dates(["03/25/2026", "02/04/2026", "12/01/2025", "09/09/2026"]), /dates from 2025-12-01 to 2026-09-09/);
  assert.doesNotMatch(await dates(["02/03/2026", "02/04/2026", "01/12/2025", "09/09/2026"]), /dates from/);
  assert.match(await dates(["3 March 2026", "14 Sep 2026", "1 June 2025", "2 May 2026"]), /dates from 2025-06-01 to 2026-09-14/);
});

test("a blank in a two-column table is seen", async () => {
  const t = textIn(await csv(["Name,Left", "Ann Smith,2026-03-01", "Bo Li,", "Cy Ek,2026-04-30"]));
  assert.match(t, /Bo Li \| \(blank\)/);
  assert.match(t, /Left: blank in 1 \(row 3\)/);
});

test("a page of notes in Excel is not treated as a table", async () => {
  assert.doesNotMatch(textIn(await csv(["Notes from the meeting", "We agreed to review access", "Next meeting in May"])), /blank|counted/);
});

test("a cell merged over several rows counts for each of them", async () => {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Assets");
  for (const r of [["Asset", "Owner", "Room"], ["Server 1", "Ann", "A"], ["Server 2", "", "B"], ["Server 3", "Bo", "C"]]) ws.addRow(r);
  ws.mergeCells("B2:B3");
  const t = textIn(await parseFile("m.xlsx", Buffer.from(await wb.xlsx.writeBuffer()), "evidence"));
  assert.match(t, /Server 2 \| Ann \| B/);
  assert.match(t, /Owner: filled in every row/);
});

/** A Word file with the given body. Cells may be text, "^" to continue the cell above, or [text, columns]. */
async function word(blocks: (string | (string | [string, number])[][])[]) {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;"), p = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`;
  const body = blocks.map((b) => typeof b === "string" ? p(b) : `<w:tbl>${b.map((r, i) => `<w:tr>${r.map((c, k) => {
    const [t, wide] = Array.isArray(c) ? c : [c, 1], merged = t === "^" ? "<w:vMerge/>" : b[i + 1]?.[k] === "^" ? '<w:vMerge w:val="restart"/>' : "";
    return `<w:tc><w:tcPr>${wide > 1 ? `<w:gridSpan w:val="${wide}"/>` : ""}${merged}</w:tcPr>${p(t === "^" ? "" : t)}</w:tc>`;
  }).join("")}</w:tr>`).join("")}</w:tbl>`).join("");
  const zip = await JSZip.loadAsync(fixture("policy.docx")), xml = await zip.file("word/document.xml")!.async("string");
  zip.file("word/document.xml", xml.replace(/<w:body>[\s\S]*<\/w:body>/, () => `<w:body>${body}</w:body>`));
  return zip.generateAsync({ type: "nodebuffer" });
}

test("a register inside a Word file is checked like a spreadsheet", async () => {
  const file = await word(["Asset register, owned by IT & Ops", [["Asset", "Owner", "Reviewed"], ["Laptop 1", "Ann", "2026-02-01"], ["Laptop 2", "", "2024-01-05"], ["Server <3>", "Bo", "Never"], ["Laptop 4", "Cy", "2026-03-01"], ["Laptop 5", "Cy", "2026-03-02"]], "End of the register."]);
  const p = await parseFile("register.docx", file, "evidence"), t = textIn(p);
  assert.match(t, /Asset register, owned by IT & Ops/); assert.match(t, /End of the register\./);
  assert.match(t, /Laptop 2 \| \(blank\) \| 2024-01-05/); assert.match(t, /Server <3> \| Bo \| Never/);
  assert.match(t, /\[table 1, all rows, counted by software\] Figures for the whole table: 5 records/);
  assert.match(t, /Owner: blank in 1 \(row 3\)/); assert.match(t, /not a date in 1: “Never” \(row 4\)/);
});

test("merged cells in a Word table keep every value in its own column", async () => {
  const t = textIn(await parseFile("m.docx", await word([[[["Servers and owners", 3]], ["Server", "Owner", "Site"], ["S1", "Ann", "Leeds"], ["S2", "^", "York"], ["S3", "Bo", "York"], ["S4", "", "Hull"]]]), "evidence"));
  assert.match(t, /S2 \| Ann \| York/); assert.match(t, /S4 \| \(blank\) \| Hull/);
  assert.match(t, /Owner: blank in 1 \(row 6\)/); assert.match(t, /4 records/);
});

test("a layout table in a Word file is left as it was", async () => {
  const t = textIn(await parseFile("l.docx", await word([[["Document owner", "Head of IT"], ["Version", "4.1"], ["Approved by", "The Chief Executive"], ["Next review", ""], ["Class", "Internal"]], "Policy text."]), "evidence"));
  assert.match(t, /Version \| 4\.1/); assert.doesNotMatch(t, /blank|counted/);
});
