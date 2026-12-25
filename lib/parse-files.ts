import ExcelJS from "exceljs";
import JSZip from "jszip";
import mammoth from "mammoth";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { joinTables, tableParts, type Block } from "./joined-tables.ts";
import { readTables } from "./pdf-tables.ts";
import { BLANK, COUNTED, findTables, tally, type Row } from "./tables.ts";
import { joinMarks, showMarkup } from "./word.ts";
import { readEmail } from "./email.ts";
import { lettersOf } from "./letters.ts";
import { listedQuestions } from "./question-list.ts";
import { readOutlook } from "./outlook.ts";
import { DAMAGED, Refused, checkSize, sound } from "./safe.ts";
import { accepted } from "./unpack.ts";
import { tidy } from "./web-page.ts";
import { blocksOf, findQuestions, hiddenNote, questionsIn, rowsOf, type ParsedQuestion } from "./workbooks.ts";

export type Part = {
  locator: string; text: string;
  /** Column names, on the part that opens a table. */ head?: string[];
  /** Row numbers and cells, on the parts that hold its records. */ cells?: [number, string[]][];
};
export type Parsed = { parts: Part[]; pages: number; /** Pages with no text layer, which must be read as images. */
  /** Something the person who uploaded the file should know. */ note?: string; scanned: number[]; /** Pages with a table whose rows could not be told apart for certain. */ unsure?: number[]; questions: ParsedQuestion[] };

export const imageTypes: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export const extOf = (name: string) => name.split(".").pop()!.toLowerCase();

type Kind = "auto" | "evidence" | "questionnaire";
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

/** Text files arrive in whatever encoding the company's software used. */
export function decode(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return lettersOf(bytes); }
}

const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

export async function loadWorkbook(bytes: Buffer, ext: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  if (ext === "csv" || ext === "tsv") {
    const ws = wb.addWorksheet("Sheet1");
    const rows = parseCsv(decode(bytes));
    if (rows.some((r) => r.length > 16_000)) throw new Refused("This file has a row with more than 16,000 columns, so it can’t be read as a table.");
    rows.forEach((row, i) => { if (row.some(Boolean)) ws.getRow(i + 1).values = row; });
  } else {
    const zip = await JSZip.loadAsync(bytes);
    checkSize(zip);
    // A merged area is unpacked cell by cell, so one that covers most of a sheet would never finish.
    let trimmed = false;
    for (const f of Object.keys(zip.files).filter((f) => /^xl\/worksheets\/[^/]+\.xml$/.test(f))) {
      const xml = await zip.file(f)!.async("string");
      const less = xml.replace(/<mergeCell ref="([A-Z]{1,3})(\d{1,7}):([A-Z]{1,3})(\d{1,7})"[^<>]*\/>/g, (all, a, b, c, d) => ((column(c) - column(a) + 1) * (d - b + 1) > 50_000 ? "" : all));
      if (less !== xml) { trimmed = true; zip.file(f, less.replace(/<mergeCells[^<>]*><\/mergeCells>/, "")); }
    }
    await wb.xlsx.load((trimmed ? await zip.generateAsync({ type: "nodebuffer" }) : bytes) as unknown as ArrayBuffer);
  }
  return wb;
}

const EMPTY: string[] = [];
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
    else if (c === "\n" && !row.length && !cell.trim()) { rows.push(EMPTY); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function sheetParts(wb: ExcelJS.Workbook): Part[] {
  const out: Part[] = [], blocks = blocksOf(wb), tables = findTables(blocks.map((b) => b.rows));
  blocks.forEach(({ sheet, where, rows, said, hidden }, k) => {
    const table = tables[k], records = new Set(table?.rows);
    const unseen = table?.rows.filter((r) => hidden.rows.has(r.n)).length ?? 0, covered = hidden.columns.map((c) => table?.head[c]).filter(Boolean);
    const aside = [unseen && `${unseen} of the ${table!.rows.length} rows ${unseen === 1 ? "is" : "are"} hidden in the file. They are included in these figures.`, covered.length && `Columns hidden in the file: ${covered.join(" | ")}.`].filter(Boolean);
    if (table) out.push(...split([tally(table), ...aside].join("\n"), `${sheet}${where && `, ${where}`}, ${COUNTED}`).map((p, i) => (i ? p : { ...p, head: table.head })));
    const heading = table ? `Columns: ${table.head.filter(Boolean).join(" | ")}` : "";
    const repeat = heading && heading.length <= 600 ? heading : "", columns = where.includes("columns") ? `, ${where.slice(where.indexOf("columns"))}` : "";

    let lines: string[] = [], cells: [number, string[]][] = [], size = 0, first = 0, last = 0;
    const flush = () => {
      if (lines.length) out.push(...split([...(repeat && records.size && first > table!.rows[0].n ? [repeat] : []), ...lines].join("\n"), `${sheet}${columns}, rows ${first}–${last}`).map((p, i) => (i || !cells.length ? p : { ...p, cells })));
      lines = []; cells = []; size = 0;
    };
    for (const r of rows) {
      // An empty cell is said out loud. Left out, a missing owner would look like a shorter row.
      const values = (records.has(r) ? r.cells.map((c, i) => c || (table!.head[i] ? BLANK : "")).concat(table!.head.slice(r.cells.length).map((h) => (h ? BLANK : ""))) : r.cells).filter(Boolean).join(" | ");
      const line = [values, ...(hidden.rows.has(r.n) ? ["[hidden row]"] : []), ...(said.get(r.n) ?? [])].join(" ");
      if (size + line.length + repeat.length > MAX - 20) flush();
      if (!lines.length) first = r.n;
      if (records.has(r)) cells.push([r.n, r.cells]);
      last = r.n; lines.push(line); size += line.length + 1;
    }
    flush();
  });
  return out;
}

const unescape = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|nbsp|amp|ndash|mdash|lsquo|rsquo|ldquo|rdquo|hellip|bull|middot|copy|reg|trade|euro|pound|deg|times));/gi, (_, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : ({ lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", deg: "°", times: "×" } as Record<string, string>)[name.toLowerCase()]);

/** A web page names its character set inside itself. */
const webText = (bytes: Buffer) => {
  const set = /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 2000).toString("latin1"))?.[1];
  if (set && !/^utf-?(8|16)/i.test(set) && bytes[0] < 0xf0) try { return lettersOf(bytes, set); } catch { /* an unknown name */ }
  return decode(bytes);
};
/** Paragraph text from Word ("w") or PowerPoint ("a") XML. */
const xmlText = (xml: string, ns: "w" | "a") => xml.split(`</${ns}:p>`).map((p) =>
  unescape([...p.matchAll(new RegExp(`<${ns}:t(?: [^>]*)?>([^<]*)</${ns}:t>|<${ns}:(?:tab|br)(?: [^>]*)?/>`, "g"))].map((m) => m[1] ?? " ").join(""))).filter((l) => l.trim()).join("\n");

/** Table rows stay on one line, so a cell keeps its row's meaning. */
const ticks = (html: string) => html.replace(/<input type="checkbox"([^>]*)>/g, (_, a: string) => (/checked/.test(a.replace("checkbox", "")) ? "[ticked] " : "[not ticked] "));
const htmlText = (html: string) => joinMarks(unescape(ticks(html)
  .replace(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g, (_, cell: string) => `${cell.replace(/<\/(p|li|h\d)>|<br ?\/>/g, " ").replace(/<[^>]+>/g, "").trim()} | `)
  .replace(/( \| )?<\/tr>/g, "\n").replace(/<\/(p|li|h\d|table)>/g, "\n\n").replace(/<br ?\/>/g, "\n").replace(/<[^>]+>/g, "")));

const cellHtml = (html: string) => joinMarks(unescape(ticks(html).replace(/<\/(p|li|h\d)>|<br ?\/>/g, " ").replace(/<[^>]+>/g, ""))).replace(/\s+/g, " ").trim();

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
function wordTables(html: string, kind: Kind): { html: string; parts: Part[]; questions: ParsedQuestion[] } {
  const parts: Part[] = [], questions: ParsedQuestion[] = [];
  let no = 0;
  const pattern = /<table[^>]*>((?:(?!<table)[\s\S])*?)<\/table>/g, grids = [...html.matchAll(pattern)].map((m) => gridOf(m[1])), tables = findTables(grids);
  const shown = html.replace(pattern, (whole) => {
    const grid = grids[no], table = tables[no];
    no++;
    const asked = kind === "evidence" ? null : questionsIn(grid, `table ${no}`);
    if (asked && asked.questions.length && (kind === "questionnaire" || (asked.answerable && isAsking(asked.questions)))) { questions.push(...asked.questions); return ""; }
    // Policies often open with a two-column box of details, such as owner and version. That is not a register.
    if (!table || table.head.filter(Boolean).length < 3) return whole;
    const cells = table.rows.map((r): [number, string[]] => [r.n, r.cells]);
    parts.push(...split(tally(table), `table ${no}, ${COUNTED}`).map((p, i) => (i ? p : { ...p, head: table.head, cells })));
    const row = (c: string[]) => `<tr>${table.head.map((h, i) => (h || c[i] ? `<td>${(c[i] || BLANK).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</td>` : "")).join("")}</tr>`;
    const known = new Set(table.rows.map((r) => r.n));
    // Titles and footnotes keep their own words, without blanks added.
    return `<table>${grid.map((r) => (known.has(r.n) ? row(r.cells) : `<tr>${r.cells.filter(Boolean).map((c) => `<td>${c.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</td>`).join("")}</tr>`)).join("")}</table>`;
  });
  return { html: shown, parts, questions };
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
    const rows = gridOf(html).map((r) => r.cells), wide = rows.reduce((n, r) => Math.max(n, r.length), 0);
    blocks.push({ page, rows });
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return rows.map((r) => `<a:p><a:r><a:t>${esc((wide < 3 || r.filter(Boolean).length < 2 ? r.filter(Boolean) : r.map((c) => c || BLANK)).join(" | "))}</a:t></a:r></a:p>`).join("");
  });
  return { xml: shown, blocks };
}

/** A sheet counts as a questionnaire only if its rows read like questions. */
const isAsking = (questions: ParsedQuestion[]) => questions.filter((q) => /\?\s*$|^(is|are|do|does|has|have|how|what|describe|provide|please|list)\b/i.test(q.question)).length >= questions.length / 2;
/** Only answered rows count as evidence: a question on its own proves nothing. */
const answered = (questions: ParsedQuestion[]) => questions.filter((q) => q.given).flatMap((q) => split(`Question: ${q.question}\nCompany's own answer: ${q.given}`, `${q.sheet}, row ${q.row}`));

const plainWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Adds the questions that stand outside tables. One that was already read from a table is not asked twice. */
function withListed(found: ParsedQuestion[], pages: string[], wrapped: boolean): { questions: ParsedQuestion[]; note: string } {
  const known = found.map((q) => plainWords(q.question)), more = listedQuestions(pages, wrapped).filter((q) => { const w = plainWords(q.question); return !known.some((k) => k.includes(w) || w.includes(k)); });
  // On an empty form these are just the headings. On one with answers, someone should be able to see what was passed over.
  const passed = more.some((q) => q.given) ? [...new Set(more.flatMap((q) => q.passed ?? []))].map((l) => `“${l.slice(0, 60)}”`) : [], one = passed.length === 1;
  return {
    questions: [...found, ...more.map(({ passed: _, ...q }, i) => ({ sheet: "Questions", row: i + 1, ...q }))],
    note: passed.length ? `${one ? "This line was" : "These lines were"} taken for ${one ? "a heading" : "headings"}, not for the company’s answer${one ? "" : "s"}: ${passed.slice(0, 8).join(", ")}${passed.length > 8 ? ` and ${passed.length - 8} more` : ""}. If that is wrong, write “Answer:” in front and upload the file again.` : "",
  };
}
const NO_QUESTIONS = "No questions found in this file. Number them or end each with a question mark, or put them in a table with a heading such as “Question”.";

/** Turns a library's complaint into something a person can act on. */
export async function parseFile(...args: Parameters<typeof read>): ReturnType<typeof read> {
  try { return await read(...args); } catch (e) {
    if (e instanceof Refused) throw e;
    const m = e instanceof Error ? e.message : String(e), bytes = args[1];
    if (/password|encrypt/i.test(m) || (/^(docx|xls[xm]|pptx)$/.test(extOf(args[0])) && bytes.subarray(0, 4).toString("hex") === "d0cf11e0")) throw new Refused("This file is password-protected. Remove the password and upload it again.");
    console.error("[cicero] could not read a file:", m.slice(0, 300));
    throw new Refused(DAMAGED);
  }
}

/** A hidden sheet usually holds the choices of a menu. When it reads like questions, someone should know that they were left out. */
function unasked(wb: ExcelJS.Workbook): string {
  const names = wb.worksheets.filter((ws) => ws.state && ws.state !== "visible").filter((ws) => { const q = questionsIn(rowsOf(ws), ws.name).questions; return q.length >= 3 && isAsking(q); }).map((ws) => `“${ws.name}”`), one = names.length === 1;
  return names.length ? `The hidden ${one ? "sheet" : "sheets"} ${names.slice(0, 5).join(", ")}${names.length > 5 ? " and others" : ""} also ${one ? "seems" : "seem"} to hold questions, which were left out. If they matter, unhide ${one ? "it" : "them"} in Excel and upload the file again.` : "";
}

async function read(name: string, bytes: Buffer, kind: Kind): Promise<Parsed & { kind: "evidence" | "questionnaire" }> {
  const ext = extOf(name);
  const none = { questions: [], scanned: [], kind: "evidence" as const };

  if (ext === "xlsx" || ext === "xlsm" || ext === "csv" || ext === "tsv") {
    const wb = await loadWorkbook(bytes, ext);
    const questions = kind === "evidence" ? [] : findQuestions(wb);
    if (questions.length && (kind === "questionnaire" || isAsking(questions))) return { note: [hiddenNote(wb, false), unasked(wb)].filter(Boolean).join(" "), parts: answered(questions), pages: wb.worksheets.length, scanned: [], questions, kind: "questionnaire" };
    if (kind === "questionnaire") throw new Refused("No question column found. Give the column a heading such as “Question” or “Requirement”.");
    return { ...none, note: hiddenNote(wb, true), parts: sheetParts(wb), pages: wb.worksheets.length };
  }
  if (kind === "questionnaire" && !/^(docx|pdf|txt|md)$/.test(ext)) throw new Refused("Question sheets must be Excel, CSV, Word (.docx), PDF or text files.");

  if (ext === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { items, totalPages } = await extractTextItems(pdf);
    const plain = items.map((page) => page.map((i) => i.str + (i.hasEOL ? "\n" : "")).join(""));
    // Positions can be nonsense in a damaged file. Its words are still worth having.
    const laid = () => { try { return readTables(items.map((page) => page.map((i) => ({ str: i.str, x: i.x, y: i.y, w: i.width, h: i.height || i.fontSize, eol: i.hasEOL }))), plain); } catch (e) { console.error("[cicero] could not lay out a PDF:", (e as Error).message); return { text: plain, tables: [], unsure: [] }; } };
    const { text, tables, unsure } = laid();
    // Judged page by page: one signed scan in a typed document must not vanish.
    const scanned = text.flatMap((t, i) => (t.replace(/\s/g, "").length < 40 ? [i + 1] : []));
    if (kind === "questionnaire") {
      const asked = tables.flatMap(({ table, from }) => questionsIn([{ n: 1, cells: table.head }, ...table.rows.map((r, i) => ({ n: i + 2, cells: r.cells }))], `table on page ${from}`).questions);
      const { questions, note } = withListed(asked, text, true);
      if (!questions.length) throw new Refused(scanned.length === totalPages ? "This question sheet is a scan. Upload the Excel, Word or original PDF file, so that no question is misread." : NO_QUESTIONS);
      return { ...none, questions, kind, parts: answered(questions), pages: totalPages, note: [note, scanned.length ? `Hardly any text was found on page ${scanned.slice(0, 12).join(", ")}${scanned.length > 12 ? " and others" : ""}. If there are questions on it, upload them in another form.` : ""].filter(Boolean).join(" ") };
    }
    return { ...none, parts: text.flatMap((t, i) => (scanned.includes(i + 1) ? [] : split(t, `page ${i + 1}`))).concat(tables.flatMap(({ table, from, to }) =>
      split(tally(table), `table on page ${from}${to > from ? `–${to}` : ""}, ${COUNTED}`).map((p, i): Part => (i ? p : { ...p, head: table.head, cells: table.rows.map((r) => [r.n, r.cells]) })))), pages: totalPages, scanned, unsure };
  }
  if (ext === "docx") {
    const zip = await JSZip.loadAsync(bytes);
    checkSize(zip);
    const { changed } = await showMarkup(zip);
    const { value } = await mammoth.convertToHtml({ buffer: await zip.generateAsync({ type: "nodebuffer" }) }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
    // Versions and approvals often sit only in the header or footer.
    const edges = await Promise.all(Object.keys(zip.files).filter((f) => /^word\/(header|footer)\d*\.xml$/.test(f)).sort().map(async (f) => xmlText(sound(await zip.file(f)!.async("string")), "w")));
    const { html, parts: counted, questions: asked } = wordTables(value, kind), parts = split(htmlText(html), "");
    const { questions, note } = kind === "questionnaire" ? withListed(asked, [htmlText(html.replace(/<h\d[^>]*>/g, "$&# ").replace(/<li[^>]*>/g, "$&• "))], false) : { questions: asked, note: "" };
    if (kind === "questionnaire" && !questions.length) throw new Refused(NO_QUESTIONS);
    // The words around a list are the questions themselves, which prove nothing.
    if (questions.length > asked.length) return { ...none, pages: 1, questions, kind: "questionnaire", parts: answered(questions), note };
    return {
      ...none, pages: 1, questions, kind: questions.length ? "questionnaire" : "evidence",
      parts: [...split(changed, "tracked changes"), ...split([...new Set(edges.filter((e) => /\p{L}{3}/u.test(e)))].join("\n"), "header and footer"), ...parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), ...counted, ...answered(questions)],
    };
  }
  if (ext === "pptx") {
    const zip = await JSZip.loadAsync(bytes);
    checkSize(zip);
    const slides = Object.keys(zip.files).map((f) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(f)).filter((m) => m != null).sort((a, b) => +a[1] - +b[1]);
    const parts: Part[] = [], blocks: Block[] = [];
    for (const m of slides) {
      const slide = slideTables(sound(await zip.file(m[0])!.async("string")), +m[1]);
      blocks.push(...slide.blocks);
      parts.push(...split(xmlText(slide.xml, "a"), `slide ${m[1]}`));
      const rels = await zip.file(`ppt/slides/_rels/slide${m[1]}.xml.rels`)?.async("string");
      const notes = /notesSlides\/(notesSlide\d+\.xml)/.exec(rels ?? "")?.[1];
      const said = notes ? xmlText(sound((await zip.file(`ppt/notesSlides/${notes}`)?.async("string")) ?? ""), "a").replace(/^\d+$/gm, "") : "";
      parts.push(...split(said, `slide ${m[1]}, speaker notes`));
    }
    const { tables, unsure } = joinTables(blocks);
    parts.push(...tableParts(tables, (from, to) => `table on slide ${from}${to > from ? `–${to}` : ""}`));
    return { ...none, parts, pages: slides.length, unsure };
  }
  if (ext === "txt" || ext === "md") {
    if (kind === "questionnaire") {
      const { questions, note } = withListed([], [decode(bytes)], true);
      if (!questions.length) throw new Refused(NO_QUESTIONS);
      return { ...none, pages: 1, questions, kind, parts: answered(questions), note };
    }
    const parts = split(decode(bytes), "");
    return { ...none, parts: parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), pages: 1 };
  }
  if (ext === "html" || ext === "htm") {
    const { html, parts: counted } = wordTables(tidy(webText(bytes)), "evidence"), parts = split(htmlText(html), "");
    return { ...none, pages: 1, parts: [...parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), ...counted] };
  }
  if (ext === "eml" || ext === "msg") {
    const m = ext === "msg" ? readOutlook(bytes) : readEmail(bytes), lost = m.attachments.filter((a) => m.missing.includes(a) || !accepted.includes(a.split(".").pop()!.toLowerCase()) && !/\.(zip|p7s|ics|vcf)$/i.test(a)), n = lost.length, body = m.text || htmlText(tidy(m.html));
    const head = [["From", m.from], ["To", m.to], ["Cc", m.cc], ["Sent", m.date], ["Subject", m.subject], ["Attachments", m.attachments.join(", ")]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
    return { ...none, pages: 1, parts: split(`${head}\n\n${body}`, "email"), note: m.wordless ? "The words of this email could not be read. Save it as PDF and upload that too." : n ? `This email came with ${n === 1 ? "a file" : `${n} files`} that Cicero can’t read: ${lost.slice(0, 5).join(", ")}${n > 5 ? " and others" : ""}. If ${n === 1 ? "it matters" : "they matter"}, upload what ${n === 1 ? "it shows" : "they show"} in another form, such as a PDF.` : "" };
  }
  if (imageTypes[ext]) return { ...none, parts: [], pages: 1, scanned: [1] };
  if (ext === "doc" || ext === "xls" || ext === "ppt") throw new Refused(`Old .${ext} files can’t be read. Save it as .${ext}x and upload again.`);
  throw new Refused(`.${ext} files aren’t supported.`);
}
