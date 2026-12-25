import ExcelJS from "exceljs";
import JSZip from "jszip";
import mammoth from "mammoth";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { joinTables, tableParts, type Block } from "./joined-tables.ts";
import { readTables } from "./pdf-tables.ts";
import { BLANK, COUNTED, findTables, tally, type Row } from "./tables.ts";

export type Part = {
  locator: string; text: string;
  /** Column names, on the part that opens a table. */ head?: string[];
  /** Row numbers and cells, on the parts that hold its records. */ cells?: [number, string[]][];
};
export type ParsedQuestion = { sheet: string; row: number; ref: string; question: string; given: string };
export type Parsed = { parts: Part[]; pages: number; /** Pages with no text layer, which must be read as images. */
  scanned: number[]; /** Pages with a table whose rows could not be told apart for certain. */ unsure?: number[]; questions: ParsedQuestion[] };

export const imageTypes: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export const accepted = ["pdf", "docx", "xlsx", "csv", "txt", "md", "pptx", ...Object.keys(imageTypes)];
export const extOf = (name: string) => name.split(".").pop()!.toLowerCase();

const MAX = 1800;

/** Splits text at paragraph, then line, then sentence breaks so quotes stay intact. */
export function split(text: string, locator: string): Part[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  const out: string[] = [];
  let rest = clean;
  while (rest.length > MAX) {
    const window = rest.slice(0, MAX);
    const cut = [window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" ")].find((i) => i > MAX / 2) ?? MAX;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out.map((t) => ({ locator, text: t }));
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("").trim();
    if ("result" in v) return v.result instanceof Date ? v.result.toISOString().slice(0, 10) : String(v.result ?? "").trim();
    if ("text" in v) { const t = v.text as unknown; return (t && typeof t === "object" && "richText" in t ? (t as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("") : String(t)).trim(); }
    if ("error" in v || "formula" in v) return "";
  }
  // People read 73%, so a quote must not say 0.73.
  if (typeof v === "number" && /%/.test(cell.numFmt ?? "")) return `${+(v * 100).toFixed(2)}%`;
  return String(v).trim();
}

/** Text files arrive in whatever encoding the company's software used. */
export function decode(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

export async function loadWorkbook(bytes: Buffer, ext: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  if (ext === "csv") {
    const ws = wb.addWorksheet("Sheet1");
    for (const row of parseCsv(decode(bytes))) ws.addRow(row);
  } else {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  }
  return wb;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  // Excel writes semicolons or tabs in many regions. The heading row shows which.
  const heading = src.split("\n", 1)[0].replace(/"[^"]*"/g, "");
  const sep = [",", ";", "\t"].reduce((a, b) => (heading.split(b).length > heading.split(a).length ? b : a));
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const isQuestionHead = /question|requirement|control (description|objective|statement)|checklist|criteria|description|^controls?$|what we need/i;
const isAnswerHead = /answer|response|comment|remark|reply|compan(y|ies)'? (input|notes)|auditee/i;
const isRefHead = /^(ref(erence)?|id|no\.?|s\.? ?no\.?|sr\.? ?no\.?|#|clause|control (id|no|number|ref)|q(uestion)? ?(id|no|#)|number|section)\.?$/i;

/** Finds the header row by its wording, so no model is needed to read a question sheet. */
export function findQuestions(wb: ExcelJS.Workbook): ParsedQuestion[] {
  const out: ParsedQuestion[] = [];
  wb.eachSheet((ws) => {
    let head: { row: number; q: number; a: number | null; ref: number | null } | null = null;
    for (let r = 1; r <= Math.min(20, ws.rowCount) && !head; r++) {
      let q: number | null = null, a: number | null = null, ref: number | null = null, filled = 0;
      ws.getRow(r).eachCell((cell, col) => {
        const t = cellText(cell);
        if (!t || t.length > 60) return;
        filled++;
        if (ref == null && isRefHead.test(t)) ref = col;
        else if (a == null && isAnswerHead.test(t)) a = col;
        else if (isQuestionHead.test(t) && (q == null || /question/i.test(t))) q = col;
      });
      if (q != null && filled >= 2) head = { row: r, q, a, ref };
    }
    if (!head) return;
    for (let r = head.row + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const question = cellText(row.getCell(head.q));
      if (question.length < 8) continue;
      const cell = row.getCell(head.q);
      if (cell.isMerged && cell.master.address !== cell.address) continue;
      out.push({
        sheet: ws.name, row: r, question,
        ref: head.ref ? cellText(row.getCell(head.ref)) : "", given: head.a ? cellText(row.getCell(head.a)) : "",
      });
    }
  });
  return out;
}

function sheetParts(wb: ExcelJS.Workbook): Part[] {
  const out: Part[] = [], sheets: { name: string; rows: Row[] }[] = [];
  wb.eachSheet((ws) => {
    const rows: Row[] = [];
    ws.eachRow((row, n) => {
      const cells = Array.from({ length: row.cellCount }, (_, i) => {
        const cell = row.getCell(i + 1);
        if (!cell.isMerged || cell.master.address === cell.address) return cellText(cell);
        // A cell merged downwards holds for each row it covers. One merged sideways is a single value.
        return cell.master.row === cell.row ? "" : cell.master.col === cell.col ? cellText(cell.master) : "";
      });
      if (cells.some(Boolean)) rows.push({ n, cells });
    });
    sheets.push({ name: ws.name, rows });
  });
  const tables = findTables(sheets.map((s) => s.rows));
  sheets.forEach(({ name, rows }, k) => {
    const table = tables[k], records = new Set(table?.rows);
    if (table) out.push(...split(tally(table), `${name}, ${COUNTED}`).map((p, i) => (i ? p : { ...p, head: table.head })));
    const heading = table ? `Columns: ${table.head.filter(Boolean).join(" | ")}` : "";
    const repeat = heading && heading.length <= 600 ? heading : "";

    let lines: string[] = [], cells: [number, string[]][] = [], size = 0, first = 0, last = 0;
    const flush = () => {
      if (lines.length) out.push(...split([...(repeat && records.size && first > table!.rows[0].n ? [repeat] : []), ...lines].join("\n"), `${name}, rows ${first}–${last}`).map((p, i) => (i || !cells.length ? p : { ...p, cells })));
      lines = []; cells = []; size = 0;
    };
    for (const r of rows) {
      // An empty cell is said out loud. Left out, a missing owner would look like a shorter row.
      const line = (records.has(r) ? r.cells.map((c, i) => c || (table!.head[i] ? BLANK : "")).concat(table!.head.slice(r.cells.length).map((h) => (h ? BLANK : ""))) : r.cells).filter(Boolean).join(" | ");
      if (size + line.length + repeat.length > MAX - 20) flush();
      if (!lines.length) first = r.n;
      if (records.has(r)) cells.push([r.n, r.cells]);
      last = r.n; lines.push(line); size += line.length + 1;
    }
    flush();
  });
  return out;
}

const unescape = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|nbsp|amp));/gi, (_, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : ({ lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" } as Record<string, string>)[name.toLowerCase()]);

/** Paragraph text from Word ("w") or PowerPoint ("a") XML. */
const xmlText = (xml: string, ns: "w" | "a") => xml.split(`</${ns}:p>`).map((p) =>
  unescape([...p.matchAll(new RegExp(`<${ns}:t(?: [^>]*)?>([^<]*)</${ns}:t>|<${ns}:(?:tab|br)(?: [^>]*)?/>`, "g"))].map((m) => m[1] ?? " ").join(""))).filter((l) => l.trim()).join("\n");

/** Table rows stay on one line, so a cell keeps its row's meaning. */
const htmlText = (html: string) => unescape(html
  .replace(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g, (_, cell: string) => `${cell.replace(/<\/(p|li|h\d)>|<br ?\/>/g, " ").replace(/<[^>]+>/g, "").trim()} | `)
  .replace(/( \| )?<\/tr>/g, "\n").replace(/<\/(p|li|h\d|table)>/g, "\n\n").replace(/<br ?\/>/g, "\n").replace(/<[^>]+>/g, ""));

const cellHtml = (html: string) => unescape(html.replace(/<\/(p|li|h\d)>|<br ?\/>/g, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

/** The cells of one HTML table. A cell merged downwards holds for each row it covers; one merged sideways is a single value. */
function gridOf(table: string): Row[] {
  const rows: Row[] = [], below = new Map<number, { left: number; text: string }>();
  for (const [i, tr] of [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].entries()) {
    const cells: string[] = [];
    const covered = () => { for (let b; (b = below.get(cells.length)); ) { if (--b.left <= 0) below.delete(cells.length); cells.push(b.text); } };
    for (const [, attrs, inner] of tr[1].matchAll(/<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/g)) {
      covered();
      const span = (k: string) => Math.min(100, Number(new RegExp(`${k}="(\\d+)"`).exec(attrs)?.[1] ?? 1));
      const text = cellHtml(inner), down = span("rowspan");
      for (let c = 0; c < span("colspan"); c++) {
        if (down > 1) below.set(cells.length, { left: down - 1, text: c ? "" : text });
        cells.push(c ? "" : text);
      }
    }
    covered();
    if (cells.some(Boolean)) rows.push({ n: i + 1, cells });
  }
  return rows;
}

/** Takes the registers out of a Word file, so their rows can be counted and compared like a spreadsheet's. */
function wordTables(html: string): { html: string; parts: Part[] } {
  const parts: Part[] = [];
  let no = 0;
  const pattern = /<table[^>]*>((?:(?!<table)[\s\S])*?)<\/table>/g, grids = [...html.matchAll(pattern)].map((m) => gridOf(m[1])), tables = findTables(grids);
  const shown = html.replace(pattern, (whole) => {
    const grid = grids[no], table = tables[no];
    no++;
    // Policies often open with a two-column box of details, such as owner and version. That is not a register.
    if (!table || table.head.filter(Boolean).length < 3) return whole;
    const cells = table.rows.map((r): [number, string[]] => [r.n, r.cells]);
    parts.push(...split(tally(table), `table ${no}, ${COUNTED}`).map((p, i) => (i ? p : { ...p, head: table.head, cells })));
    const row = (c: string[]) => `<tr>${table.head.map((h, i) => (h || c[i] ? `<td>${(c[i] || BLANK).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</td>` : "")).join("")}</tr>`;
    const known = new Set(table.rows.map((r) => r.n));
    // Titles and footnotes keep their own words, without blanks added.
    return `<table>${grid.map((r) => (known.has(r.n) ? row(r.cells) : `<tr>${r.cells.filter(Boolean).map((c) => `<td>${c.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</td>`).join("")}</tr>`)).join("")}</table>`;
  });
  return { html: shown, parts };
}

/** Takes the tables out of a slide. Each row becomes one line of text, with its empty cells marked. */
function slideTables(xml: string, page: number): { xml: string; blocks: Block[] } {
  const blocks: Block[] = [];
  const shown = xml.replace(/<a:tbl>([\s\S]*?)<\/a:tbl>/g, (_, inner: string) => {
    const html = [...inner.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)].map(([, tr]) => `<tr>${[...tr.matchAll(/<a:tc\b([^>]*?)(?:\/>|>([\s\S]*?)<\/a:tc>)/g)].map(([, attrs, body = ""]) => {
      // The rest of a merged cell is there as an empty cell of its own. gridOf puts the value in its place.
      if (/\b[hv]Merge="(1|true)"/.test(attrs)) return "";
      const span = (k: string) => new RegExp(`\\b${k}="(\\d+)"`).exec(attrs)?.[1] ?? "1";
      return `<td colspan="${span("gridSpan")}" rowspan="${span("rowSpan")}">${body.replace(/<\/a:p>|<a:br\b[^>]*>/g, " ").replace(/<[^>]+>/g, "")}</td>`;
    }).join("")}</tr>`).join("");
    const rows = gridOf(html).map((r) => r.cells), wide = Math.max(0, ...rows.map((r) => r.length));
    blocks.push({ page, rows });
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return rows.map((r) => `<a:p><a:r><a:t>${esc((wide < 3 || r.filter(Boolean).length < 2 ? r.filter(Boolean) : r.map((c) => c || BLANK)).join(" | "))}</a:t></a:r></a:p>`).join("");
  });
  return { xml: shown, blocks };
}

/** Turns a library's complaint into something a person can act on. */
export async function parseFile(...args: Parameters<typeof read>): ReturnType<typeof read> {
  try { return await read(...args); } catch (e) {
    const m = e instanceof Error ? e.message : String(e), bytes = args[1];
    if (/password|encrypt/i.test(m) || (/^(docx|xlsx|pptx)$/.test(extOf(args[0])) && bytes.subarray(0, 4).toString("hex") === "d0cf11e0")) throw new Error("This file is password-protected. Remove the password and upload it again.");
    if (/central directory|end of data|corrupt|invalid pdf|not a zip|can't find|could not find/i.test(m)) throw new Error("This file is damaged or isn’t really the type its name says.");
    throw e;
  }
}

async function read(name: string, bytes: Buffer, kind: "auto" | "evidence" | "questionnaire"): Promise<Parsed & { kind: "evidence" | "questionnaire" }> {
  const ext = extOf(name);
  const none = { questions: [], scanned: [], kind: "evidence" as const };

  if (ext === "xlsx" || ext === "csv") {
    const wb = await loadWorkbook(bytes, ext);
    const questions = kind === "evidence" ? [] : findQuestions(wb);
    // A sheet counts as a questionnaire only if its rows read like questions.
    const asks = questions.filter((q) => /\?\s*$|^(is|are|do|does|has|have|how|what|describe|provide|please|list)\b/i.test(q.question)).length;
    if (questions.length && (kind === "questionnaire" || asks >= questions.length / 2)) {
      // Only answered rows count as evidence: a question on its own proves nothing.
      const parts = questions.filter((q) => q.given).flatMap((q) =>
        split(`Question: ${q.question}\nCompany's own answer: ${q.given}`, `${q.sheet}, row ${q.row}`));
      return { parts, pages: wb.worksheets.length, scanned: [], questions, kind: "questionnaire" };
    }
    if (kind === "questionnaire") throw new Error("No question column found. Give the column a heading such as “Question” or “Requirement”.");
    return { ...none, parts: sheetParts(wb), pages: wb.worksheets.length };
  }
  if (kind === "questionnaire") throw new Error("Question sheets must be .xlsx or .csv files.");

  if (ext === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { items, totalPages } = await extractTextItems(pdf);
    const plain = items.map((page) => page.map((i) => i.str + (i.hasEOL ? "\n" : "")).join(""));
    const { text, tables, unsure } = readTables(items.map((page) => page.map((i) => ({ str: i.str, x: i.x, y: i.y, w: i.width, h: i.height || i.fontSize, eol: i.hasEOL }))), plain);
    // Judged page by page: one signed scan in a typed document must not vanish.
    const scanned = text.flatMap((t, i) => (t.replace(/\s/g, "").length < 40 ? [i + 1] : []));
    return { ...none, parts: text.flatMap((t, i) => (scanned.includes(i + 1) ? [] : split(t, `page ${i + 1}`))).concat(tables.flatMap(({ table, from, to }) =>
      split(tally(table), `table on page ${from}${to > from ? `–${to}` : ""}, ${COUNTED}`).map((p, i): Part => (i ? p : { ...p, head: table.head, cells: table.rows.map((r) => [r.n, r.cells]) })))), pages: totalPages, scanned, unsure };
  }
  if (ext === "docx") {
    const { value } = await mammoth.convertToHtml({ buffer: bytes }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
    // Versions and approvals often sit only in the header or footer.
    const zip = await JSZip.loadAsync(bytes);
    const edges = await Promise.all(Object.keys(zip.files).filter((f) => /^word\/(header|footer)\d*\.xml$/.test(f)).sort().map(async (f) => xmlText(await zip.file(f)!.async("string"), "w")));
    const tables = wordTables(value), parts = split(htmlText(tables.html), "");
    return {
      ...none, pages: 1,
      parts: [...split([...new Set(edges.filter((e) => /\p{L}{3}/u.test(e)))].join("\n"), "header and footer"), ...parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), ...tables.parts],
    };
  }
  if (ext === "pptx") {
    const zip = await JSZip.loadAsync(bytes);
    const slides = Object.keys(zip.files).map((f) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(f)).filter((m) => m != null).sort((a, b) => +a[1] - +b[1]);
    const parts: Part[] = [], blocks: Block[] = [];
    for (const m of slides) {
      const slide = slideTables(await zip.file(m[0])!.async("string"), +m[1]);
      blocks.push(...slide.blocks);
      parts.push(...split(xmlText(slide.xml, "a"), `slide ${m[1]}`));
      const rels = await zip.file(`ppt/slides/_rels/slide${m[1]}.xml.rels`)?.async("string");
      const notes = /notesSlides\/(notesSlide\d+\.xml)/.exec(rels ?? "")?.[1];
      const said = notes ? xmlText((await zip.file(`ppt/notesSlides/${notes}`)?.async("string")) ?? "", "a").replace(/^\d+$/gm, "") : "";
      parts.push(...split(said, `slide ${m[1]}, speaker notes`));
    }
    const { tables, unsure } = joinTables(blocks);
    parts.push(...tableParts(tables, (from, to) => `table on slide ${from}${to > from ? `–${to}` : ""}`));
    return { ...none, parts, pages: slides.length, unsure };
  }
  if (ext === "txt" || ext === "md") {
    const parts = split(decode(bytes), "");
    return { ...none, parts: parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), pages: 1 };
  }
  if (imageTypes[ext]) return { ...none, parts: [], pages: 1, scanned: [1] };
  if (ext === "doc" || ext === "xls" || ext === "ppt") throw new Error(`Old .${ext} files can’t be read. Save it as .${ext}x and upload again.`);
  throw new Error(`.${ext} files aren’t supported.`);
}
