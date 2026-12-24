import ExcelJS from "exceljs";
import fs from "node:fs";
import * as store from "./audits.ts";
import { all } from "./db.ts";
import { extOf, loadWorkbook } from "./parse-files.ts";
import { verdicts, type Evidence } from "./types.ts";

const cite = (list: Evidence[]) => list.map((e) => `${e.document}, ${e.locator}: “${e.quote}”`).join("\n");
// A leading apostrophe stops text such as "=HYPERLINK(...)" from running if the sheet is saved as CSV.
const safe = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s);

/** The company's own workbook, with blank answers filled in and Cicero's notes in new columns at the right. */
export async function filledQuestionnaire(auditId: string, documentId: string): Promise<Buffer> {
  const file = store.documentFile(auditId, documentId);
  const wb = await loadWorkbook(fs.readFileSync(file.path), extOf(file.name));
  const cols = new Map(all<{ id: number; answer_col: number | null }>("SELECT id, answer_col FROM questions WHERE document_id = ?", documentId).map((r) => [r.id, r.answer_col]));
  const label = { "": "Not assessed", answered: "Supported by documents", partial: "Partly supported", no_evidence: "No evidence found" };
  const rows = store.getQuestions(auditId).filter((q) => q.documentId === documentId);
  for (const sheet of new Set(rows.map((q) => q.sheet))) {
    const ws = wb.getWorksheet(sheet)!;
    const mine = rows.filter((q) => q.sheet === sheet);
    const at = ws.columnCount + 1;
    const head = ws.getRow(Math.max(1, mine[0].row - 1));
    ["Cicero: status", "Cicero: answer", "Cicero: evidence"].forEach((t, i) => {
      const cell = head.getCell(at + i);
      cell.value = t; cell.font = { bold: true };
      ws.getColumn(at + i).width = [24, 60, 70][i];
    });
    for (const q of mine) {
      const row = ws.getRow(q.row);
      const col = cols.get(q.id);
      if (col && !q.given && q.answer && q.status !== "no_evidence") row.getCell(col).value = safe(q.answer);
      [label[q.status], q.answer, cite(q.evidence)].forEach((t, i) => {
        const cell = row.getCell(at + i);
        cell.value = safe(t); cell.alignment = { wrapText: true, vertical: "top" };
      });
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function findingsWorkbook(auditId: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const add = (name: string, keep: (v: string) => boolean, extra: string[]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [["Ref", 12], ["Requirement", 40], ["Result", 16], ["Comment", 60], ["Gap", 50], ["Recommended action", 50], ["Evidence", 60], ...extra.map((e) => [e, 22] as const)]
      .map(([header, width]) => ({ header: header as string, width: width as number }));
    ws.getRow(1).font = { bold: true };
    for (const f of store.getFindings(auditId).filter((x) => keep(x.verdict)))
      ws.addRow([f.ref, f.title, verdicts[f.verdict].label, f.comment, f.gap, f.recommendation, cite(f.evidence)].map(safe)).alignment = { wrapText: true, vertical: "top" };
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 7 + extra.length } };
  };
  add("Corrective actions", (v) => ["NC_MAJOR", "NC_MINOR", "NE", "O"].includes(v), ["Root cause", "Owner", "Due date", "Closed on"]);
  add("All requirements", () => true, []);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
