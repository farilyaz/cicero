import ExcelJS from "exceljs";
import JSZip from "jszip";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

export type Part = { locator: string; text: string };
export type ParsedQuestion = { sheet: string; row: number; answerCol: number | null; ref: string; question: string; given: string };
export type Parsed = { parts: Part[]; pages: number; needsOcr: boolean; questions: ParsedQuestion[] };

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
    if ("text" in v) return String(v.text).trim();
    if ("error" in v || "formula" in v) return "";
  }
  return String(v).trim();
}

export async function loadWorkbook(bytes: Buffer, ext: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  if (ext === "csv") {
    const ws = wb.addWorksheet("Sheet1");
    for (const row of parseCsv(bytes.toString("utf8"))) ws.addRow(row);
  } else {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  }
  return wb;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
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
        sheet: ws.name, row: r, answerCol: head.a, question,
        ref: head.ref ? cellText(row.getCell(head.ref)) : "", given: head.a ? cellText(row.getCell(head.a)) : "",
      });
    }
  });
  return out;
}

function sheetParts(wb: ExcelJS.Workbook): Part[] {
  const out: Part[] = [];
  wb.eachSheet((ws) => {
    let lines: string[] = [], size = 0, first = 0, last = 0;
    const flush = () => {
      if (lines.length) out.push(...split(lines.join("\n"), `${ws.name}, rows ${first}–${last}`));
      lines = []; size = 0;
    };
    ws.eachRow((row, n) => {
      const cells: string[] = [];
      row.eachCell((cell) => {
        if (cell.isMerged && cell.master.address !== cell.address) return;
        const t = cellText(cell);
        if (t) cells.push(t);
      });
      if (!cells.length) return;
      const line = cells.join(" | ");
      if (size + line.length > MAX) flush();
      if (!lines.length) first = n;
      last = n; lines.push(line); size += line.length + 1;
    });
    flush();
  });
  return out;
}

export async function parseFile(name: string, bytes: Buffer, kind: "auto" | "evidence" | "questionnaire"): Promise<Parsed & { kind: "evidence" | "questionnaire" }> {
  const ext = extOf(name);
  const none = { questions: [], needsOcr: false, kind: "evidence" as const };

  if (ext === "xlsx" || ext === "csv") {
    const wb = await loadWorkbook(bytes, ext);
    const questions = kind === "evidence" ? [] : findQuestions(wb);
    // A sheet counts as a questionnaire only if its rows read like questions.
    const asks = questions.filter((q) => /\?\s*$|^(is|are|do|does|has|have|how|what|describe|provide|please|list)\b/i.test(q.question)).length;
    if (questions.length && (kind === "questionnaire" || asks >= questions.length / 2)) {
      // Only answered rows count as evidence: a question on its own proves nothing.
      const parts = questions.filter((q) => q.given).flatMap((q) =>
        split(`Question: ${q.question}\nCompany's own answer: ${q.given}`, `${q.sheet}, row ${q.row}`));
      return { parts, pages: wb.worksheets.length, needsOcr: false, questions, kind: "questionnaire" };
    }
    if (kind === "questionnaire") throw new Error("No question column found. Give the column a heading such as “Question” or “Requirement”.");
    return { ...none, parts: sheetParts(wb), pages: wb.worksheets.length };
  }
  if (kind === "questionnaire") throw new Error("Question sheets must be .xlsx or .csv files.");

  if (ext === "pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text, totalPages } = await extractText(pdf, { mergePages: false });
    const chars = text.join("").replace(/\s/g, "").length;
    return { ...none, parts: text.flatMap((t, i) => split(t, `page ${i + 1}`)), pages: totalPages, needsOcr: chars < totalPages * 40 };
  }
  if (ext === "docx") {
    const { value } = await mammoth.extractRawText({ buffer: bytes });
    const parts = split(value, "");
    return { ...none, parts: parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), pages: 1 };
  }
  if (ext === "pptx") {
    const zip = await JSZip.loadAsync(bytes);
    const slides = Object.keys(zip.files).map((f) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(f)).filter((m) => m != null).sort((a, b) => +a[1] - +b[1]);
    const parts: Part[] = [];
    for (const m of slides) {
      const xml = await zip.file(m[0])!.async("string");
      const text = xml.split("</a:p>").map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join("")).join("\n");
      parts.push(...split(text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"), `slide ${m[1]}`));
    }
    return { ...none, parts, pages: slides.length };
  }
  if (ext === "txt" || ext === "md") {
    const parts = split(bytes.toString("utf8"), "");
    return { ...none, parts: parts.map((p, i) => ({ ...p, locator: `part ${i + 1} of ${parts.length}` })), pages: 1 };
  }
  if (imageTypes[ext]) return { ...none, parts: [], pages: 1, needsOcr: true };
  if (ext === "doc" || ext === "xls" || ext === "ppt") throw new Error(`Old .${ext} files can’t be read. Save it as .${ext}x and upload again.`);
  throw new Error(`.${ext} files aren’t supported.`);
}
