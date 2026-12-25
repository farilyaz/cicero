import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { parseFile } from "../lib/parse-files.ts";

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const r = (t: string, pr = "") => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const p = (inner: string, pr = "") => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}${inner.startsWith("<") ? inner : r(inner)}</w:p>`;
const tbl = (rows: string[][]) => `<w:tbl><w:tblPr/><w:tblGrid/>${rows.map((x) => `<w:tr>${x.map((c) => `<w:tc><w:tcPr/>${c.startsWith("<w:p") ? c : p(c || r(""))}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
async function docx(body: string, extra: Record<string, string> = {}) {
  const z = new JSZip(), types: Record<string, string> = { comments: "comments", footnotes: "footnotes", numbering: "numbering", styles: "styles" };
  z.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${Object.keys(extra).map((k) => `<Override PartName="/word/${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${types[k]}+xml"/>`).join("")}</Types>`);
  z.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file("word/_rels/document.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Object.keys(extra).map((k, i) => `<Relationship Id="rX${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${types[k]}" Target="${k}.xml"/>`).join("")}</Relationships>`);
  z.file("word/document.xml", `<?xml version="1.0"?><w:document ${NS}><w:body>${body}<w:sectPr/></w:body></w:document>`);
  for (const [k, v] of Object.entries(extra)) z.file(`word/${k}.xml`, `<?xml version="1.0"?>${v.replace(">", ` ${NS}>`)}`);
  return z.generateAsync({ type: "nodebuffer" });
}
const read = async (body: string, extra?: Record<string, string>, kind: "auto" | "evidence" | "questionnaire" = "auto") => parseFile("t.docx", await docx(body, extra), kind);
const words = async (...a: Parameters<typeof read>) => (await read(...a)).parts.map((x) => x.text).join("\n").replace(/\n+/g, "\n");
const by = 'w:id="1" w:author="Ann Smith" w:date="2026-11-02T10:00:00Z"';
const removed = (t: string) => `<w:del ${by}><w:r><w:delText>${t}</w:delText></w:r></w:del>`;

test("edits that nobody accepted are shown as proposals", async () => {
  const text = await words(p(r("Access is reviewed every ") + removed("quarter") + `<w:ins ${by}>${r("ye")}${r("ar", "<w:b/>")}</w:ins>` + r(".")));
  assert.match(text, /2 tracked changes that nobody has accepted, by Ann Smith, the latest on 2026-11-02/);
  assert.match(text, /every \[deleted, not accepted: quarter\]\[added, not accepted: year\]\./);
  assert.doesNotMatch(await words(p("Access is reviewed every quarter.")), /tracked/);
});

test("comments, struck-out and hidden words are marked", async () => {
  const text = await words(p(r("Approved by the board.") + '<w:r><w:commentReference w:id="0"/></w:r>') + p(r("Keep for ", "<w:strike/>") + r("7 years", "<w:b/><w:strike/>") + r(" Keep for 3 years")) + p(r("old", "<w:vanish/>") + r("Shown") + r(" plain", '<w:strike w:val="0"/>')),
    { comments: `<w:comments><w:comment w:id="0" w:author="Bo Li">${p("Not true yet &amp; not seen")}</w:comment></w:comments>` });
  assert.match(text, /Approved by the board\. \[comment by Bo Li: Not true yet & not seen\]/);
  assert.match(text, /\[struck out: Keep for 7 years\] Keep for 3 years/);
  assert.match(text, /\[hidden: old\]Shown plain/);
});

test("a box that is not ticked does not read as a yes", async () => {
  const box = (v: number) => `<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="${v}"/></w14:checkbox></w:sdtPr><w:sdtContent>${r(v ? "☒" : "☐")}</w:sdtContent></w:sdt>`;
  assert.equal(await words(p(box(1) + r(" MFA is on")) + p(box(0) + r(" Backups are encrypted"))), "[ticked] MFA is on\n[not ticked] Backups are encrypted");
  const { questions } = await read(tbl([["No.", "Question", "Yes", "No"], ["1", "Is MFA used?", p(box(1)), p(box(0))], ["2", "Are backups tested?", p(box(0)), p(box(1))], ["3", "Are visitors signed in?", p(box(0)), p(box(0))]]));
  assert.deepEqual(questions.map((q) => q.given), ["Yes", "No", ""]);
});

test("clauses keep the numbers that Word prints", async () => {
  const lvl = (i: number, format: string, text: string, style = "") => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/>${style && `<w:pStyle w:val="${style}"/>`}<w:lvlText w:val="${text}"/></w:lvl>`;
  const numbering = `<w:numbering><w:abstractNum w:abstractNumId="0">${lvl(0, "decimal", "%1.")}${lvl(1, "decimal", "%1.%2")}${lvl(2, "lowerLetter", "(%3)")}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lvl(0, "decimal", "%1", "H1")}${lvl(1, "decimal", "%1.%2", "H2")}</w:abstractNum><w:abstractNum w:abstractNumId="2">${lvl(0, "bullet", "x")}</w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num><w:num w:numId="3"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="4"><w:abstractNumId w:val="2"/></w:num></w:numbering>`;
  const n = (t: string, level: number, id = 1) => p(t, `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`);
  assert.equal(await words(n("Scope", 0) + n("Access", 0) + n("Reviews", 1) + n("staff", 2) + n("guests", 2) + n("Leavers", 1) + p("Plain") + n("new hires", 2) + n("Backups", 0) + n("Daily", 1) + n("Point", 0, 4) + n("Fresh list", 0, 2) + n("Goes on", 0, 2), { numbering }),
    ["1. Scope", "2. Access", "2.1 Reviews", "(a) staff", "(b) guests", "2.2 Leavers", "Plain", "(a) new hires", "3. Backups", "3.1 Daily", "• Point", "1. Fresh list", "2. Goes on"].join("\n"));
  const style = (id: string, inner: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/>${inner}</w:style>`, styles = `<w:styles>${style("H1", '<w:pPr><w:numPr><w:numId w:val="3"/></w:numPr></w:pPr>')}${style("H2", '<w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="3"/></w:numPr></w:pPr>')}${style("H2b", '<w:basedOn w:val="H2"/>')}</w:styles>`;
  const h = (t: string, id: string, more = "") => p(t, `<w:pStyle w:val="${id}"/>${more}`);
  assert.equal(await words(h("Purpose", "H1") + h("Rules", "H1") + h("Access", "H2") + h("Leavers", "H2b") + h("Unnumbered", "H1", '<w:numPr><w:numId w:val="0"/></w:numPr>') + h("Review", "H1"), { numbering, styles }), ["1 Purpose", "2 Rules", "2.1 Access", "2.2 Leavers", "Unnumbered", "3 Review"].join("\n"));
});

test("a questionnaire in a Word table is answered like one in Excel", async () => {
  const table = tbl([["No.", "Question", "Answer"], ["1", "Do you review access every quarter?", "Yes"], ["2", "Is MFA used?", ""]]);
  const found = await read(p("Questions for suppliers of the firm") + table);
  assert.equal(found.kind, "questionnaire");
  assert.deepEqual(found.questions.map((q) => [q.sheet, q.row, q.ref, q.given]), [["table 1", 2, "1", "Yes"], ["table 1", 3, "2", ""]]);
  assert.match(found.parts[0].text, /Questions for suppliers/, "the text around the table is kept");
  assert.equal((await read(table, undefined, "evidence")).questions.length, 0);
  await assert.rejects(read(p("Only words"), undefined, "questionnaire"), /No table of questions/);
});
