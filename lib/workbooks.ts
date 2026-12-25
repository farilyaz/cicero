import type ExcelJS from "exceljs";
import { Refused } from "./safe.ts";
import type { Row } from "./tables.ts";

export type ParsedQuestion = { sheet: string; row: number; ref: string; question: string; given: string };
/** One table or block of text on a sheet. `where` names its place when the sheet holds several. */
export type SheetBlock = { sheet: string; where: string; rows: Row[]; /** Comments pinned to cells, by row. */ said: Map<number, string[]>; /** What a person opening the sheet would not see. */ hidden: { rows: Set<number>; columns: number[] } };

const two = (n: number) => String(n).padStart(2, "0");
/** Old templates draw ticks and crosses with symbol fonts, where the letter underneath means nothing. */
const symbols: Record<string, Record<string, string>> = { wingdings: { "ü": "✓", "þ": "✓", "û": "✗", "ý": "✗", "¨": "", "o": "" }, "wingdings 2": { P: "✓", R: "✓", O: "✗", Q: "✗", "£": "" }, webdings: { a: "✓", r: "✗" } };

/** What a person sees in the cell. */
function shown(v: unknown, cell: ExcelJS.Cell): string {
  if (v == null) return "";
  const format = (cell.numFmt ?? "").replace(/"[^"]*"|\\./g, "");
  if (v instanceof Date) {
    if (Number.isNaN(+v)) return "";
    const at = new Date(Math.round(+v / 1000) * 1000), time = `${two(at.getUTCHours())}:${two(at.getUTCMinutes())}`, timed = /h/i.test(format);
    // Excel keeps a time of day as a moment on the last days of 1899.
    if (at.getUTCFullYear() < 1900) return time;
    return at.toISOString().slice(0, 10) + (timed ? ` ${time}` : "");
  }
  if (typeof v === "number") {
    // People read 73%, so a quote must not say 0.73.
    if (format.includes("%")) return `${+(v * 100).toFixed(2)}%`;
    if (/^0{2,}$/.test(format) && Number.isInteger(v) && v >= 0) return String(v).padStart(format.length, "0");
    return String(+v.toPrecision(12));
  }
  if (typeof v === "object") {
    if ("error" in v) return String(v.error);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("").trim();
    // Some programs save a formula without its result. An empty cell would say that the company left it out.
    if ("formula" in v || "sharedFormula" in v) { const r = (v as ExcelJS.CellFormulaValue).result; return r === undefined ? "(formula with no saved result)" : shown(r, cell); }
    if ("text" in v) return shown(v.text, cell);
    return "";
  }
  const text = String(v).trim(), symbol = symbols[cell.font?.name?.toLowerCase() ?? ""]?.[text];
  return symbol ?? text;
}
const cellText = (cell: ExcelJS.Cell) => shown(cell.value, cell);

const filled = (r: Row) => r.cells.filter(Boolean).length;

/** The filled rows of a sheet. A heading in two rows, with a group name over several columns, becomes one row. */
export function rowsOf(ws: ExcelJS.Worksheet): Row[] {
  const rows: Row[] = [];
  // One value far to the right makes every row that wide.
  if (ws.columnCount > 2000 && ws.actualColumnCount) {
    let last = 0; ws.eachRow((row) => row.eachCell((c) => { if (cellText(c)) last = Math.max(last, Number(c.col)); }));
    if (last > 2000) throw new Refused(`The sheet “${ws.name}” has something in column ${letter(last - 1)}, far to the right of a normal table. Delete it and upload the file again.`);
  }
  ws.eachRow((row, n) => {
    const cells = Array.from({ length: Math.min(row.cellCount, 2000) }, (_, i) => {
      const cell = row.getCell(i + 1);
      if (!cell.isMerged || cell.master.address === cell.address) return cellText(cell);
      // A cell merged downwards holds for each row it covers. One merged sideways is a single value.
      return cell.master.row === cell.row ? "" : cell.master.col === cell.col ? cellText(cell.master) : "";
    });
    if (cells.some(Boolean)) rows.push({ n, cells });
  });
  // Formatting alone can stretch a row to thousands of empty columns.
  const width = rows.reduce((n, r) => Math.max(n, r.cells.findLastIndex(Boolean) + 1), 0);
  for (const r of rows) r.cells.length = Math.min(r.cells.length, width);
  for (let i = 0; ws.hasMerges && i < Math.min(20, rows.length - 1); i++) {
    const top = rows[i], next = rows[i + 1], wide = Math.max(top.cells.length, next.cells.length);
    if (next.n !== top.n + 1) continue;
    let groups = 0, down = 0;
    const names = Array.from({ length: wide }, (_, c) => {
      const a = ws.getRow(top.n).getCell(c + 1), b = ws.getRow(next.n).getCell(c + 1), over = a.isMerged ? a.master : a;
      if (b.isMerged && Number(b.master.row) === top.n) { down++; return top.cells[c] ?? ""; }
      const across = a.isMerged && over.row === a.row && (over.col !== a.col || ws.getRow(top.n).getCell(c + 2).master?.address === a.address), group = across ? cellText(over) : top.cells[c] ?? "", name = next.cells[c] ?? "";
      if (across && name) groups++;
      return group && name ? `${group}: ${name}` : group || name;
    });
    // Only headings stand like this: some names reach over both rows, and the others are split below a shared one.
    if (groups >= 2 && down && names.every((n) => n.length <= 120)) { rows.splice(i, 2, { n: next.n, cells: names }); break; }
  }
  return rows;
}

const plain = (v: string) => !!v && v.length <= 60 && /\p{L}/u.test(v) && !/^\d{4}-\d\d-\d\d/.test(v);
const figure = (v: string) => /^-?[\d.,]+%?$/.test(v) || /^\d{4}-\d\d-\d\d/.test(v) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(v);

/** Words that name a column and are hardly ever a value in one. */
const usual = /^((full |first |last |staff |employee |supplier |vendor |asset |system |user |course |document |risk |incident )?(name|id|no\.?|number|ref(erence)?|title|type|owner|description)|name|employee|supplier|vendor|asset|item|user|course|role|department|dept\.?|team|site|location|owner|manager|status|(due|start|end|review|issue|expiry|completion|approval)? ?date|date .+|due|priority|severity|likelihood|impact|score|rating|result|outcome|comments?|notes?|remarks|action|version|category|risk|control|frequency|approved( by)?|reviewed( by)?|completed( on)?|signed( on)?|left on|joined( on)?|email|quantity|amount|encrypted|evidence|clause|requirement)$/i;

/** Where a new table begins further down the sheet: after an empty row, perhaps under a title, with a row of headings. */
function breaks(ws: ExcelJS.Worksheet, rows: Row[]): number[] {
  const strong = (r: Row) => r.cells.every((v, i) => { if (!v) return true; const c = ws.getRow(r.n).getCell(i + 1); return !!c.font?.bold || (c.fill?.type === "pattern" && c.fill.pattern === "solid"); });
  const out: number[] = [];
  for (let h = 2; h < rows.length - 1; h++) {
    const head = rows[h], names = head.cells.filter(Boolean), from = filled(rows[h - 1]) === 1 ? h - 1 : h, start = out.at(-1) ?? 0;
    if (from - start < 2 || rows[from].n - rows[from - 1].n < 2) continue;
    if (names.length < 2 || !names.every(plain) || new Set(names.map((n) => n.toLowerCase())).size < names.length || rows[h + 1].n !== head.n + 1 || filled(rows[h + 1]) < 2) continue;
    const below = rows.slice(h + 1, h + 4).filter((r, i) => r.n === head.n + 1 + i), above = rows.slice(start, from);
    // Without bold type, headings show by their wording, or by standing over dates or numbers where the table above has none.
    const over = head.cells.some((v, c) => v && below.length >= 2 && below.every((r) => !r.cells[c] || figure(r.cells[c])) && below.filter((r) => r.cells[c]).length >= 2 && !above.some((r) => figure(r.cells[c] ?? "")));
    const named = names.filter((n) => usual.test(n)).length;
    if ((strong(head) && !strong(rows[h + 1])) || over || (named >= 2 && named >= names.length / 2)) out.push(from);
  }
  return out;
}

const letter = (c: number): string => (c >= 26 ? letter(Math.floor(c / 26) - 1) : "") + String.fromCharCode(65 + (c % 26));

/** Two tables side by side, with an empty column between, when one of them ends before the other. */
function sides(rows: Row[]): { from: number; to: number; rows: Row[] }[] {
  const wide = rows.reduce((n, r) => Math.max(n, r.cells.length), 0), whole = [{ from: 0, to: wide, rows }], records = rows.filter((r) => filled(r) >= 2);
  for (let c = 2; c < wide - 2; c++) {
    if (rows.some((r) => r.cells[c])) continue;
    const has = (r: Row, a: number, b: number) => r.cells.slice(a, b).filter(Boolean).length;
    const left = records.map((r) => has(r, 0, c) > 0), right = records.map((r) => has(r, c + 1, wide) > 0), first = records[0];
    if (!first || has(first, 0, c) < 2 || has(first, c + 1, wide) < 2) continue;
    const ends = (s: boolean[]) => { const n = s.lastIndexOf(true) + 1; return s.slice(0, n).every(Boolean) ? n : 0; }, a = ends(left), b = ends(right);
    if (!a || !b || a === b || Math.min(a, b) < 3) continue;
    const part = (from: number, to: number) => rows.map((r) => ({ n: r.n, cells: r.cells.map((v, i) => (i >= from && i < to ? v : "")) })).filter((r) => r.cells.some(Boolean));
    return [{ from: 0, to: c, rows: part(0, c) }, { from: c + 1, to: wide, rows: part(c + 1, wide) }];
  }
  return whole;
}

const comment = (cell: ExcelJS.Cell) => {
  const note = cell.note as string | ExcelJS.Comment | undefined;
  const text = typeof note === "string" ? note : (note?.texts ?? []).map((t) => t.text).join("");
  // Excel puts a notice for older versions in front of what the person wrote.
  return text.replace(/^\[Threaded comment\][\s\S]*?Comment:\s*/i, "").replace(/\s+/g, " ").trim();
};

/** Filled rows and columns that are hidden from view. They still count, but people should know. */
function hiddenIn(ws: ExcelJS.Worksheet, rows: Row[]): { rows: Set<number>; columns: number[] } {
  const wide = rows.reduce((n, r) => Math.max(n, r.cells.length), 0);
  return {
    rows: new Set(rows.filter((r) => ws.getRow(r.n).hidden).map((r) => r.n)),
    columns: Array.from({ length: wide }, (_, c) => c).filter((c) => ws.getColumn(c + 1).hidden && rows.some((r) => r.cells[c])),
  };
}

/** One sentence for the person who uploaded the file, or nothing. Hidden sheets of a question sheet are not read at all. */
export function hiddenNote(wb: ExcelJS.Workbook, sheetsToo: boolean): string {
  const found: string[] = [], count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  for (const ws of wb.worksheets) {
    const rows = rowsOf(ws);
    if (!rows.length) continue;
    if (ws.state && ws.state !== "visible") { if (sheetsToo) found.push(`the sheet “${ws.name}”`); continue; }
    const h = hiddenIn(ws, rows), what = [h.rows.size && count(h.rows.size, "row"), h.columns.length && `${h.columns.length === 1 ? "column" : "columns"} ${h.columns.map(letter).join(", ")}`].filter(Boolean).join(" and ");
    if (what) found.push(`${what} on “${ws.name}”`);
  }
  const more = found.length - 6;
  return found.length ? `Hidden in this file, but read by Cicero: ${found.slice(0, 6).join("; ")}${more > 0 ? `; and more on ${count(more, "other sheet")}` : ""}.` : "";
}

/** Every table and block of text in the workbook. */
export function blocksOf(wb: ExcelJS.Workbook): SheetBlock[] {
  return wb.worksheets.flatMap((ws) => {
    const rows = rowsOf(ws), sheet = ws.name + (ws.state && ws.state !== "visible" ? " (hidden sheet)" : ""), said = new Map<number, string[]>();
    if (!rows.length) return [];
    ws.eachRow((row, n) => row.eachCell((cell) => {
      if (cell.isMerged && cell.master.address !== cell.address) return;
      const text = comment(cell);
      if (text) said.set(n, [...(said.get(n) ?? []), `[comment on cell ${cell.address}: ${text}]`]);
    }));
    const hidden = hiddenIn(ws, rows), at = [0, ...breaks(ws, rows)];
    return at.flatMap((from, i) => {
      const part = rows.slice(from, at[i + 1]), halves = sides(part);
      return halves.map((h, k): SheetBlock => ({
        sheet, rows: h.rows, said: k ? new Map() : said, hidden: { rows: hidden.rows, columns: hidden.columns.filter((c) => c >= h.from && c < h.to) },
        where: [at.length > 1 && `rows ${part[0].n}–${part.at(-1)!.n}`, halves.length > 1 && `columns ${letter(h.from)}–${letter(h.to - 1)}`].filter(Boolean).join(", "),
      }));
    });
  });
}

const isQuestionHead = /question|requirement|control (description|objective|statement)|checklist|criteria|description|^controls?$|what we need/i;
const isAnswerHead = /answer|response|comment|remark|reply|compan(y|ies)'? (input|notes)|auditee|\by ?\/ ?n\b|yes ?\/ ?no|^status$|^compli(ant|ance)|^evidence$/i;
const isRefHead = /^(ref(erence)?|id|no\.?|s\.? ?no\.?|sr\.? ?no\.?|#|clause|control (id|no|number|ref)|q(uestion)? ?(id|no|#)|number|section)\.?$/i;
/** Columns to be ticked, one for each possible answer. */
const isChoice = /^(yes|no|y|n|n\/?a|not applicable|partial(ly)?( (met|compliant|implemented|in place))?|(not |non-?\s?)?(compliant|conform(s|ing)?|met|implemented|in place)|(not )?ok)$/i;
const isMark = /^(x|✓|✔|✅|☑|☒|√|●|•|■|y|yes|true|1)$/i;

/** Finds the header row by its wording, so no model is needed to read a question sheet. `skip` and `notes` tell more about a row of a workbook. */
export function questionsIn(rows: Row[], sheet: string, skip?: (n: number, col: number) => boolean, notes?: (n: number) => string[]): { questions: ParsedQuestion[]; /** The sheet has a place for answers. */ answerable: boolean } {
  const out: ParsedQuestion[] = [];
  let head: { at: number; q: number; ref: number | null; answers: number[]; choices: number[] } | null = null;
  for (let i = 0; i < Math.min(20, rows.length) && !head; i++) {
    let q: number | null = null, ref: number | null = null, count = 0;
    const answers: number[] = [], choices: number[] = [];
    rows[i].cells.forEach((t, col) => {
      if (!t || t.length > 60) return;
      count++;
      if (ref == null && isRefHead.test(t)) ref = col;
      else if (isChoice.test(t.split(": ").at(-1)!)) choices.push(col);
      else if (isAnswerHead.test(t)) answers.push(col);
      else if (isQuestionHead.test(t) && (q == null || /question/i.test(t))) q = col;
    });
    if (q != null && count >= 2) head = { at: i, q, ref, answers, choices: choices.length >= 2 ? choices : [] };
  }
  if (!head) return { questions: [], answerable: false };
  const { q, ref, answers, choices } = head, names = rows[head.at].cells, last = (c: number) => names[c].split(": ").at(-1)!;
  for (const { n, cells } of rows.slice(head.at + 1)) {
    const question = cells[q] ?? "";
    // Section names are short too, but they do not ask anything. A heading row can come again further down.
    if ((question.length < 8 && !question.endsWith("?")) || question === names[q] || skip?.(n, q)) continue;
    // Forms made in Word hold boxes to tick. One that is not ticked is no answer.
    const cell = (c: number) => (cells[c] ?? "").replace(/^\[ticked\]$/, "✓").replace(/^\[not ticked\]$/, "");
    const ticked = choices.filter((c) => isMark.test(cell(c)) || cell(c).toLowerCase() === last(c).toLowerCase()).map(last);
    const written = answers.filter(cell);
    // What someone wrote in a tick column, such as "from May", is part of the answer too.
    const aside = choices.filter((c) => cell(c) && !isMark.test(cell(c)) && !/^(✗|false|0|-)$/i.test(cell(c)) && cell(c).toLowerCase() !== last(c).toLowerCase());
    out.push({
      sheet, row: n, question, ref: ref == null ? "" : cells[ref] ?? "",
      given: [ticked.join(" and "), ...aside.map((c) => `${last(c)}: ${cell(c)}`), ...written.map((c, i) => (i ? `${names[c]}: ${cell(c)}` : cell(c))), ...(notes?.(n) ?? [])].filter(Boolean).join(". "),
    });
  }
  return { questions: out, answerable: answers.length + choices.length > 0 };
}

export const findQuestions = (wb: ExcelJS.Workbook): ParsedQuestion[] => wb.worksheets.flatMap((ws) => {
  // Hidden sheets hold the lists behind drop-down menus.
  if (ws.state && ws.state !== "visible") return [];
  const covered = (c: ExcelJS.Cell) => c.isMerged && c.master.address !== c.address;
  return questionsIn(rowsOf(ws), ws.name, (n, col) => covered(ws.getRow(n).getCell(col + 1)), (n) => {
    const notes: string[] = [];
    ws.getRow(n).eachCell((c) => { const text = covered(c) ? "" : comment(c); if (text) notes.push(`Comment on the cell: ${text}`); });
    return notes;
  }).questions;
});
