import ExcelJS from "exceljs";
import type { State } from "./audits.ts";
import { failures, progress, stillNeeded, verdicts, type Evidence } from "./types.ts";

const cite = (list: Evidence[]) => list.map((e) => `${e.document}, ${e.locator}: “${e.quote}”`).join("\n");
// A leading apostrophe stops text such as "=HYPERLINK(...)" from running if the sheet is saved as CSV.
const safe = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s);

const top = { wrapText: true, vertical: "top" } as const;

/** A fresh workbook with the same sheets and questions. The uploaded file itself is not kept. */
export async function answeredQuestionnaire(s: State, documentId: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const label = { "": "Not assessed", answered: "Supported by documents", partial: "Partly supported", contradicted: "Contradicted by documents", no_evidence: "No evidence found" };
  const rows = s.questions.filter((q) => q.documentId === documentId);
  for (const sheet of new Set(rows.map((q) => q.sheet))) {
    const ws = wb.addWorksheet(sheet, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = ([["Ref", 10], ["Question", 60], ["Company's answer", 45], ["Status", 24], ["Cicero's answer", 60], ["Evidence", 70]] as const).map(([header, width]) => ({ header, width }));
    ws.getRow(1).font = { bold: true };
    for (const q of rows.filter((x) => x.sheet === sheet)) ws.addRow([q.ref, q.question, q.given, label[q.status], q.answer, cite(q.evidence)].map(safe)).alignment = top;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** A list to send to the company, with room for its reply. */
export async function requestsWorkbook(s: State): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Evidence requests", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = ([["No", 6], ["Please send", 40], ["It should show", 70], ["Needed for", 30], ["File name", 30], ["Your comment", 40]] as const).map(([header, width]) => ({ header, width }));
  ws.getRow(1).font = { bold: true };
  stillNeeded(s.audit, s.findings).forEach((r, i) => { ws.addRow([i + 1, ...[r.item, r.detail, r.findings.map((f) => f.ref).join(", ")].map(safe)]).alignment = top; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function findingsWorkbook(s: State): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const add = (name: string, rows: State["findings"], extra: string[], more: (f: State["findings"][number]) => string[] = () => []) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [["Ref", 12], ["Requirement", 40], ["Result", 16], ["Comment", 60], ["Gap", 50], ["Recommended action", 50], ["Evidence", 60], ...extra.map((e) => [e, 22] as const)]
      .map(([header, width]) => ({ header: header as string, width: width as number }));
    ws.getRow(1).font = { bold: true };
    for (const f of rows)
      ws.addRow([f.ref, f.title, verdicts[f.verdict].label, f.comment, f.gap, f.recommendation, cite(f.evidence), ...more(f)].map(safe)).alignment = top;
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 7 + extra.length } };
  };
  // One row for each problem, since it needs one fix.
  const problems = failures(s.findings), also = new Map(problems.map(([f, ...rest]) => [f.id, rest.map((x) => x.ref).join(", ")]));
  add("Corrective actions", [...problems.map(([f]) => f), ...s.findings.filter((f) => f.verdict === "NE" || f.verdict === "O")], ["Owner", "Due date", "Fixed on", "Also breaks", "Root cause"], (f) => [f.action?.owner ?? "", f.action?.due ?? "", f.action?.fixedOn ?? "", also.get(f.id) ?? ""]);
  const compared = progress(s.findings).compared;
  add("All requirements", s.findings, compared ? ["Result at the previous check"] : [], (f) => (compared ? [f.prior ? verdicts[f.prior].label : ""] : []));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
