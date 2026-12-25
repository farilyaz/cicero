import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { parseFile } from "../lib/parse-files.ts";

const read = async (make: (ws: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void) => {
  const wb = new ExcelJS.Workbook();
  make(wb.addWorksheet("Sheet"), wb);
  return parseFile("t.xlsx", Buffer.from(await wb.xlsx.writeBuffer()), "auto");
};
const tables = (p: Awaited<ReturnType<typeof read>>) => p.parts.filter((x) => x.head).map((x) => /(\d+) records/.exec(x.text)?.[1]);

test("cells read as a person sees them", async () => {
  const p = await read((ws) => {
    ws.addRows([["Measure", "Value", "Seen"], ["Trained", 1, "a"], ["Lookup", 1, "b"], ["Unsaved", 1, "c"], ["Code", 7, "d"], ["Time", 1, "e"], ["Tick", "ü", "f"], ["Sum", 1, "g"]]);
    const c = (a: string) => ws.getCell(a);
    c("B2").value = { formula: "11/15", result: 11 / 15 }; c("B2").numFmt = "0%"; c("C2").note = "Two people were on leave";
    c("B3").value = { formula: "VLOOKUP(1,A:B,2,0)", result: { error: "#N/A" } }; c("B4").value = { formula: "COUNTA(A:A)" } as ExcelJS.CellFormulaValue;
    c("B5").numFmt = "0000"; c("B6").value = new Date(Date.UTC(1899, 11, 30, 14, 30)); c("B6").numFmt = "hh:mm"; c("B7").font = { name: "Wingdings" }; c("B8").value = { formula: "0.1+0.2", result: 0.1 + 0.2 };
  });
  const text = p.parts.at(-1)!.text;
  for (const line of ["Trained | 73.33% | a [comment on cell C2: Two people were on leave]", "Lookup | #N/A | b", "Unsaved | (formula with no saved result) | c", "Code | 0007 | d", "Time | 14:30 | e", "Tick | ✓ | f", "Sum | 0.3 | g"]) assert.ok(text.includes(line), `${line}\n${text}`);
});

test("a question sheet with columns to tick keeps the answers", async () => {
  const p = await read((ws, wb) => {
    ws.addRows([["Supplier questions"], [], ["No.", "Question", "Yes", "No", "N/A", "Comments"], ["1", "Do you review access every quarter?", "X"], ["2", "Is MFA used?", "", "x", "", "Planned for May"], ["3", "MFA?", "✓"], ["4", "Are backups tested?"], ["5", "Are visitors signed in?", "from May"]]);
    const lists = wb.addWorksheet("Lists"); lists.state = "hidden"; lists.addRows([["Question", "Answer"], ["What is your status choice?", "Open"]]);
  });
  assert.deepEqual(p.questions.map((q) => [q.ref, q.given]), [["1", "Yes"], ["2", "No. Planned for May"], ["3", "Yes"], ["4", ""], ["5", "Yes: from May"]]);
});

test("two tables on one sheet are counted apart", async () => {
  const laptops = [["Asset", "Owner", "Encrypted"], ["L1", "Ann", "Yes"], ["L2", "", "No"], ["L3", "Bo", "Yes"], ["L4", "Bo", "Yes"]], leavers = [["Name", "Left on"], ["Cy", "2026-01-02"], ["Di", ""], ["Ed", "2026-03-02"]];
  assert.deepEqual(tables(await read((ws) => ws.addRows([["Laptops"], ...laptops, [], ["Leavers"], ...leavers]))), ["4", "3"], "one below the other");
  const beside = await read((ws) => ws.addRows(laptops.map((r, i) => [...r, "", ...(leavers[i] ?? [])])));
  assert.deepEqual(tables(beside), ["4", "3"], "side by side");
  assert.match(beside.parts.find((x) => x.locator.includes("columns E–F"))!.text, /Left on: blank in 1 \(row 3\)/);
});

test("empty rows and section names do not split a table, and a total is not a record", async () => {
  const p = await read((ws) => {
    ws.addRows([["Team", "Staff", "Trained"], ["A", 10, 9], ["B", 12, 12], [], ["Contractors"], ["C", 8, 8], ["D", 4, 1], [], ["Total", 34, 30]]);
    ws.getCell("A5").font = { bold: true };
  });
  assert.deepEqual(tables(p), ["4"]);
  assert.match(p.parts[0].text, /Staff: .*numbers from 4 \(row 7\) to 12 \(row 3\)/);
});

test("a heading in two rows becomes one", async () => {
  const p = await read((ws) => {
    ws.addRows([["Clause", "Requirement", "Assessment", ""], ["", "", "Compliant (Y/N)", "Evidence"], ["A.5.15", "Access rules are documented", "Y", "Policy v2"], ["A.5.18", "Rights are reviewed", "N", ""], ["A.8.13", "Backups are tested", "Y", "Log"]]);
    for (const m of ["C1:D1", "A1:A2", "B1:B2"]) ws.mergeCells(m);
  });
  assert.deepEqual(p.parts[0].head, ["Clause", "Requirement", "Assessment: Compliant (Y/N)", "Assessment: Evidence"]);
  assert.deepEqual(tables(p), ["3"]);
});

test("hidden rows, columns and sheets are read, and people are told", async () => {
  const p = await read((ws, wb) => {
    ws.addRows([["Name", "Role", "Left on", "Account"], ["Ann", "Engineer", "", "active"], ["Bo", "Analyst", "2026-01-05", "active"], ["Cy", "Manager", "", "active"], ["Di", "Support", "", "active"]]);
    ws.getRow(3).hidden = true; ws.getColumn(3).hidden = true; ws.getColumn(9).hidden = true; ws.getRow(40).hidden = true;
    const old = wb.addWorksheet("Old list"); old.state = "veryHidden"; old.addRows([["Name", "Role"], ["Ed", "Driver"], ["Flo", "Cook"]]);
    wb.addWorksheet("Empty").state = "hidden";
  });
  assert.equal(p.note, "Hidden in this file, but read by Cicero: 1 row and column C on “Sheet”; the sheet “Old list”.");
  const text = p.parts.map((x) => x.text).join("\n");
  assert.match(text, /Bo \| Analyst \| 2026-01-05 \| active \[hidden row\]/);
  assert.equal(text.match(/\[hidden row\]/g)!.length, 1);
  assert.match(text, /1 of the 4 rows is hidden in the file/);
  assert.match(text, /Columns hidden in the file: Left on\./);
  const seen = await read((ws) => { ws.addRows([["Name", "Role", "Team"], ["Ann", "Engineer", "Ops"], ["Bo", "Analyst", "Ops"]]); });
  assert.equal(seen.note, "");
  assert.doesNotMatch(seen.parts.map((x) => x.text).join("\n"), /hidden/);
});

test("the lists behind a question sheet's menus are not reported as hidden content", async () => {
  const p = await read((ws, wb) => {
    ws.addRows([["No.", "Question", "Answer"], ["1", "Do you review access every quarter?", "Yes"], ["2", "Do you test your backups?", "Yes"], ["3", "Is MFA used everywhere?", "No"]]);
    ws.getRow(3).hidden = true;
    const lists = wb.addWorksheet("Lists"); lists.state = "hidden"; lists.addRows([["Yes"], ["No"]]);
  });
  assert.equal(p.kind, "questionnaire");
  assert.equal(p.note, "Hidden in this file, but read by Cicero: 1 row on “Sheet”.");
});
test("hidden sheets that ask questions of their own are mentioned", async () => {
  const p = await read((ws, wb) => {
    ws.addRows([["No.", "Question", "Answer"], ["1", "Do you review access every quarter?", "Yes"], ["2", "Do you test your backups?", "Yes"]]);
    const more = wb.addWorksheet("Part 2"); more.state = "hidden"; more.addRows([["No.", "Question", "Answer"], ["1", "Is data encrypted?", ""], ["2", "Do you log access?", ""], ["3", "Are leavers removed?", ""]]);
  });
  assert.equal(p.questions.length, 2);
  assert.match(p.note!, /^The hidden sheet “Part 2” also seems to hold questions, which were left out\./);
});
