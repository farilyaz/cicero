import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import JSZip from "jszip";
import { agree, joinTables, scanBlocks } from "../lib/joined-tables.ts";
import { parseFile } from "../lib/parse-files.ts";

const HEAD = ["Supplier", "Risk", "Signed"];
const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [`Firm ${from + i}`, i % 3 ? "Low" : "High", from + i === 4 ? "" : `2025-02-1${i}`]);
const names = (t: { rows: { cells: string[] }[] }) => t.rows.map((r) => r.cells[0]);

/** A PowerPoint file with one table on each slide. A cell may carry its own XML attributes: [text, attributes]. */
async function deck(slides: (string | [string, string])[][][]) {
  const zip = await JSZip.loadAsync(fs.readFileSync(new URL("./fixtures/slides.pptx", import.meta.url)));
  for (const f of Object.keys(zip.files)) if (/^ppt\/(slides|notesSlides)\//.test(f)) zip.remove(f);
  const p = (t: string) => `<a:p><a:r><a:rPr lang="en-GB"/><a:t>${t.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</a:t></a:r></a:p>`;
  slides.forEach((s, i) => zip.file(`ppt/slides/slide${i + 1}.xml`, `<p:sld xmlns:a="a" xmlns:p="p"><p:txBody>${p(`Title ${i + 1}`)}</p:txBody><a:tbl><a:tblPr/><a:tblGrid/>${s.map((r) => `<a:tr h="1">${r.map((c) => { const [t, attrs] = Array.isArray(c) ? c : [c, ""]; return `<a:tc ${attrs}><a:txBody><a:bodyPr/>${t ? p(t) : "<a:p/>"}</a:txBody><a:tcPr/></a:tc>`; }).join("")}</a:tr>`).join("")}</a:tbl><p:txBody>${p("Source: security team")}</p:txBody></p:sld>`));
  return zip.generateAsync({ type: "nodebuffer" });
}

test("a register over several slides is one table", async () => {
  const p = await parseFile("s.pptx", await deck([[HEAD, ...rows(1, 5)], [HEAD, ...rows(6, 10)], rows(11, 14)]), "evidence");
  const t = p.parts.find((x) => x.head)!;
  assert.equal(t.locator, "table on slide 1–3, all rows, counted by software");
  assert.match(t.text, /14 records[\s\S]*Signed: blank in 1 \(row 5\)/);
  assert.match(p.parts[0].text, /^Title 1\nSupplier \| Risk \| Signed\n[\s\S]*Firm 4 \| High \| \(blank\)[\s\S]*Source: security team$/);
  assert.deepEqual(p.unsure, []);
});

test("merged cells on a slide keep their columns", async () => {
  const p = await parseFile("m.pptx", await deck([[HEAD, [["R&D <1>", 'rowSpan="2"'], "Low", "2025-01-01"], [["", 'vMerge="1"'], "High", "2025-01-02"], ["B", ["None", 'gridSpan="2"'], ["", 'hMerge="1"']], ["C", "Low", ""]]]), "evidence");
  assert.deepEqual(p.parts.find((x) => x.head)!.cells!.map(([, c]) => c), [["R&D <1>", "Low", "2025-01-01"], ["R&D <1>", "High", "2025-01-02"], ["B", "None", ""], ["C", "Low", ""]]);
});

test("a transcript's rows are read back, and uneven ones are not trusted", () => {
  const page = (r: string[][]) => `Register\n\n${r.map((c) => c.map((x) => x || "(blank)").join(" | ")).join("\n")}\n\nPage 1`;
  const good = joinTables(scanBlocks([{ page: 1, text: page([HEAD, ...rows(1, 5)]) }, { page: 2, text: `| ${HEAD.join(" | ")} |\n|---|---|---|\n${rows(6, 8).map((r) => `| ${r.join(" | ")} |`).join("\n")}` }]));
  assert.deepEqual(good.tables.map((t) => [t.from, t.to, t.rows.length]), [[1, 2, 8]]);
  assert.equal(good.tables[0].rows[3].cells[2], "");
  const uneven = joinTables(scanBlocks([{ page: 1, text: page([HEAD, ...rows(1, 5)]) }, { page: 2, text: page([HEAD, ["Firm 6", "Low"], ...rows(7, 9)]) }]));
  assert.deepEqual([uneven.tables.length, uneven.unsure], [0, [1]]);
});

test("a register with an unread page is not counted as whole", () => {
  const blocks = [{ page: 1, rows: [HEAD, ...rows(1, 5)] }, { page: 3, rows: [HEAD, ...rows(11, 15)] }];
  assert.equal(joinTables(blocks).tables.length, 1);
  assert.deepEqual(joinTables(blocks, [2]), { tables: [], unsure: [1] });
});

test("rows without any headings are not given one of them as a heading", () => {
  const r = joinTables([{ page: 1, rows: rows(1, 6) }]);
  assert.deepEqual([r.tables.length, r.unsure], [0, [1]]);
});

test("two different tables stay apart", () => {
  const r = joinTables([{ page: 1, rows: [HEAD, ...rows(1, 5)] }, { page: 2, rows: [["Asset", "Owner", "Site"], ["PC 1", "Ann", "Leeds"], ["PC 2", "Bo", "York"], ["PC 3", "Cy", "Hull"]] }]);
  assert.deepEqual(r.tables.map(names), [["Firm 1", "Firm 2", "Firm 3", "Firm 4", "Firm 5"], ["PC 1", "PC 2", "PC 3"]]);
});

test("a cell that two readings of a scan disagree on is marked, not guessed", () => {
  const a = { page: 1, text: "Register\nFirm | Risk | Signed\nA | Low | 2025-09-10\nB | High | 2025-01-01." }, read = (text: string) => agree(a, { page: 1, text });
  const r = read("Register\n| Firm | Risk | Signed |\n|---|---|---|\n| A | Low | (blank) |\n| b | High | 2025-01-01 |");
  assert.equal(r.text, "Register\nFirm | Risk | Signed\nA | Low | [unclear: 2025-09-10 or (blank)]\nB | High | 2025-01-01.");
  assert.equal(r.torn, undefined);
  assert.equal(read("Firm | Risk | Signed\nA | Low | 2025-09-10").torn, true, "a row is missing");
  assert.equal(agree(a, undefined).torn, true);
});
