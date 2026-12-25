import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { parseFile } from "../lib/parse-files.ts";
import { sound } from "../lib/safe.ts";

const many = (s: string, size = 1e6) => s.repeat(Math.ceil(size / s.length));
const read = (name: string, body: string | Buffer) => parseFile(name, Buffer.from(body as string), "auto");
const slide = async (xml: string) => { const z = new JSZip(); z.file("ppt/slides/slide1.xml", xml); return z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }); };

// Before these were read in one pass, each took minutes or used up all memory.
test("files made to freeze the reader are finished quickly", { timeout: 30_000 }, async () => {
  for (const s of ["<script ", "<!--", "<pre>", "<", "<table><tr><td>", '<input type="checkbox"', "<meta "]) { const t = Date.now(); await read("a.html", many(s)); assert.ok(Date.now() - t < 5000, s); }
  for (const h of [many('a="b;'), many(";") + '"']) await read("a.eml", `From: a\nContent-Type: text/plain; ${h}\n\nx`);
  await read("a.eml", `From: a\nContent-Transfer-Encoding: quoted-printable\n\n${many(" ")}x`);
  await read("a.csv", many("\n", 3e6));
  for (const t of ["<a:tbl>", "<a:tbl><a:tr>", "</a:tr>"]) await assert.rejects(read("a.pptx", await slide(many(t))), /damaged/);
});
test("a small file that unpacks into a huge one is refused", async () => {
  await assert.rejects(read("a.pptx", await slide(many("<a:p/>", 81e6))), /more than Cicero can read/);
});
test("a log with very many rows is read", { timeout: 60_000 }, async () => {
  const p = await read("log.csv", "Name,Due,Role\n" + "Ann,2026-01-05,x\n".repeat(160_000));
  assert.match(p.parts[0].text, /160,000 records/);
});
test("stray values and merges in a workbook do not stop it, or the reason is said", async () => {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Staff");
  ws.addRows([["Name", "Role", "Site"], ["Ann", "Cook", "Leeds"], ["Bo", "Driver", "York"]]);
  const z = await JSZip.loadAsync(await wb.xlsx.writeBuffer()), f = "xl/worksheets/sheet1.xml";
  z.file(f, (await z.file(f)!.async("string")).replace("</sheetData>", '</sheetData><mergeCells count="1"><mergeCell ref="A5:XFD1048576"/></mergeCells>'));
  assert.match((await read("a.xlsx", await z.generateAsync({ type: "nodebuffer" }))).parts.map((p) => p.text).join("\n"), /Bo \| Driver \| York/);
  ws.getCell("XFD2").value = "x";
  await assert.rejects(read("a.xlsx", Buffer.from(await wb.xlsx.writeBuffer())), /something in column XFD/);
});
test("only XML with every tag closed in order is searched", () => {
  for (const ok of ['<?xml version="1.0"?><a b="1>2"><!-- <x> --><c/><![CDATA[<y>]]></a>', "", '\uFEFF<a x=\'"\'>t</a >']) assert.equal(sound(ok), ok);
  for (const bad of ["<a>", "</a>", "<a><b></a></b>", "<a <b/>", '<a b="<c>"/>', "<!-- x"]) assert.throws(() => sound(bad), /damaged/, bad);
});
test("a line break on a web page keeps words apart", async () => {
  const p = await read("a.html", "<p>one<br>two<BR/>three<br />four</p><pre>five\nsix</pre><table><tr><td>a<br>b</td><td>c</td></tr></table>a < b");
  assert.equal(p.parts[0].text.replace(/\s+/g, " "), "one two three four five six a b | c a < b");
});
