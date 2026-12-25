import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { test } from "node:test";
import { compare, sheetsIn, type Check } from "../lib/compare.ts";
import { parseFile } from "../lib/parse-files.ts";

const sheets = async (files: Record<string, string>) => sheetsIn((await Promise.all(Object.entries(files).map(async ([name, body], d) =>
  (await parseFile(name, Buffer.from(body), "evidence")).parts.map((p, i) => ({ ...p, id: d * 10_000 + i, document_id: String(d), name }))))).flat());
const check = (c: Partial<Check>): Check => ({ purpose: "", a: 1, b: 2, match: [{ a: "Name", b: "User" }], find: "rows_with_match", where: [], ...c });
const w = (side: "a" | "b", column: string, is: Check["where"][number]["is"], values: string[] = [], column2: Check["where"][number]["column2"] = null) => ({ side, column, is, values, column2 });

const staff = "Name,Start,Left\nAnn Smith,2020-01-06,2026-03-01\nBo Li,2021-02-01,\nCy Ek,2022-05-09,2026-04-30\nJosé Díaz,2019-09-02,2026-06-15\nDee Fox,2023-01-09,2026-07-01";
const accounts = "User,Status,Last login\n\"Smith, Ann\",Active,2026-08-02\nbo li,Active,2026-12-01\nCy Ek,Disabled,2026-04-29\nJose Diaz,Active,2026-06-01\nZed Oh,Active,2026-12-01";

test("leavers with active accounts are found, whatever the name format", async () => {
  const s = await sheets({ "staff.csv": staff, "accounts.csv": accounts });
  const t = compare(check({ where: [w("a", "Left", "filled"), w("b", "Status", "one_of", ["Active"])] }), s, "2026-12-25")!;
  assert.match(t, /the 4 of 5 rows where staff.csv: Left is filled in\. 3 of them appear in accounts.csv at all/);
  assert.match(t, /Result: 2 rows have a matching row where accounts.csv: Status is “Active”/);
  assert.match(t, /Row 2: Name: Ann Smith; .* ↔ accounts.csv row 2: User: Smith, Ann; Status: Active/);
  assert.match(t, /Row 5: Name: José Díaz/);
  assert.ok(!/Cy Ek|Bo Li/.test(t));
  const late = compare(check({ where: [w("b", "Last login", "after", [], { side: "a", column: "Left" })] }), s, "2026-12-25")!;
  assert.match(late, /Result: 1 row has/); assert.match(late, /Ann Smith/);
});

test("rows missing from the other table are listed, and unrelated tables say nothing", async () => {
  const s = await sheets({ "staff.csv": staff, "accounts.csv": accounts, "rooms.csv": "Room,Key holder\nA,Reception\nB,Security\nC,Reception" });
  const t = compare(check({ find: "rows_without_match", where: [w("a", "Left", "blank")] }), s, "2026-12-25")!;
  assert.match(t, /Result: 0 rows have no matching row/);
  assert.match(compare(check({ find: "rows_without_match" }), s, "2026-12-25")!, /Result: 1 row has no matching row\.\n- Row 6: Name: Dee Fox/);
  assert.equal(compare(check({ b: 3, match: [{ a: "Name", b: "Key holder" }], find: "rows_without_match" }), s, "2026-12-25"), null);
});

test("two columns of one table can be checked together", async () => {
  const s = await sheets({ "incidents.csv": "No,Due,Closed,Hours\n1,2026-02-01,2026-01-20,4\n2,2026-03-01,,50\n3,2027-02-01,,3\n4,soon,,7" });
  const t = compare(check({ b: null, match: [], where: [w("a", "Due", "before", ["audit_date"]), w("a", "Closed", "blank")] }), s, "2026-12-25")!;
  assert.match(t, /Due is before 2026-12-25 and Closed is blank\. 1 of 4 rows fit/);
  assert.match(t, /- Row 3: No: 2; Due: 2026-03-01; Closed: \(blank\)/);
  assert.match(t, /could not be read: row 5/);
  assert.match(compare(check({ b: null, match: [], where: [w("a", "Hours", "above", ["24"])] }), s, "2026-12-25")!, /1 of 4 rows fit/);
});

test("something done later than the rule allows is found", async () => {
  const s = await sheets({ "v.csv": "Id,Severity,Found,Fixed\nV-1,Critical,2026-09-04,2026-11-24\nV-2,Critical,2026-09-04,2026-09-18\nV-3,High,2026-01-01,2026-03-01\nV-4,Critical,2026-10-01," });
  const late = (values: string[], column2: Check["where"][number]["column2"]) => compare(check({ b: null, match: [], where: [w("a", "Severity", "one_of", ["Critical"]), w("a", "Fixed", "more_days_after", values, column2)] }), s, "2026-12-25");
  const t = late(["14"], { side: "a", column: "Found" })!;
  assert.match(t, /Fixed is more than 14 days after Found\. 1 of 4 rows fit/);
  assert.match(t, /Row 2: Id: V-1/);
  assert.equal(late(["14"], null), null);
  assert.equal(late(["soon"], { side: "a", column: "Found" }), null);
});

test("a check that names something that isn't there is dropped", async () => {
  const s = await sheets({ "staff.csv": staff, "accounts.csv": accounts });
  for (const c of [check({ a: 9 }), check({ b: 7 }), check({ b: 1 }), check({ match: [] }), check({ match: [{ a: "Nme", b: "User" }] }), check({ where: [w("b", "Role", "filled")] }),
    check({ where: [w("a", "Left", "before", ["whenever"])] }), check({ where: [w("b", "Status", "one_of")] }), check({ b: null, match: [], where: [w("b", "Status", "filled")] })]) assert.equal(compare(c, s, "2026-12-25"), null);
});

test("a table in a Word file can be matched with a spreadsheet", async () => {
  const chunk = { id: 0, document_id: "0", name: "leavers.docx", locator: "table 1, all rows, counted by software", text: "", head: ["Name", "Left"], cells: [[2, ["Ann Smith", "2026-03-01"]], [3, ["Zed Oh", "2026-04-01"]], [4, ["Pat Doe", "2026-05-01"]]] as [number, string[]][] };
  const accounts = (await parseFile("accounts.csv", Buffer.from("User,Status\nAnn Smith,Active\nZed Oh,Disabled\nBo Li,Active"), "evidence")).parts.map((p, i) => ({ ...p, id: i, document_id: "1", name: "accounts.csv" }));
  const s = sheetsIn([chunk, ...accounts]);
  assert.deepEqual(s.map((x) => [x.sheet, x.rows.length]), [["table 1", 3], ["Sheet1", 3]]);
  assert.match(compare(check({ where: [w("b", "Status", "one_of", ["Active"])] }), s, "2026-12-25")!, /Result: 1 row has a matching row[\s\S]*Ann Smith/);
});

async function book(tabs: Record<string, string[][]>) {
  const wb = new ExcelJS.Workbook();
  for (const [n, rows] of Object.entries(tabs)) wb.addWorksheet(n).addRows(rows);
  return (await parseFile("training.xlsx", Buffer.from(await wb.xlsx.writeBuffer()), "evidence")).parts.map((p, i) => ({ ...p, id: 10_000 + i, document_id: "1", name: "training.xlsx" }));
}
const done = (...names: string[]) => [["User", "Course", "Done"], ...names.map((n, i) => [n, "Security", `2026-01-1${i}`])];

test("a list kept in a tab for each month is one list", async () => {
  const people = await sheets({ "staff.csv": staff }), chunk = { id: 0, document_id: "0", name: "staff.csv", locator: "Sheet1, all rows, counted by software", text: "", head: people[0].head, cells: people[0].rows.map((r): [number, string[]] => [r.n, r.cells]) };
  const s = sheetsIn([chunk, ...await book({ Jan: done("Ann Smith", "Bo Li", "Zed Oh"), Feb: [["Done", "User", "Course"], ["2026-02-01", "Cy Ek", "Security"], ["2026-02-02", "Diaz, Jose", "Security"], ["2026-02-03", "Al Um", "Security"]] })]);
  assert.deepEqual(s.map((x) => [x.sheet, x.rows.length]), [["Jan and Feb together", 6], ["Sheet1", 5], ["Jan", 3], ["Feb", 3]]);
  const missing = (b: number) => compare(check({ a: 2, b, find: "rows_without_match" }), s, "2026-12-25")!;
  assert.match(missing(1), /every row of training\.xlsx, Jan and Feb together[\s\S]*Result: 1 row has no matching row\.\n- Row 6: Name: Dee Fox/);
  // Against one month alone, the result says where the others are.
  assert.match(missing(3), /Result: 3 rows have no matching row\.\n2 of these are in another table with the same headings/);
  assert.match(missing(3), /- Row 6: Name: Dee Fox[^(]*\(blank\)|- Row 6: Name: Dee Fox/);
  assert.match(missing(3), /Cy Ek.*\(but it is in Feb, row 2\)/);
  assert.ok(missing(3).indexOf("Dee Fox") < missing(3).indexOf("Cy Ek"), "what is truly missing comes first");
  // Rows of the combined list name their tab, since each tab starts again at row 2.
  assert.match(compare(check({ a: 1, b: 2, match: [{ a: "User", b: "Name" }], find: "rows_without_match" }), s, "2026-12-25")!, /- Row 4 of Jan: User: Zed Oh[\s\S]*- Row 4 of Feb: User: Al Um/);
  assert.equal(compare(check({ a: 1, b: 3, match: [{ a: "User", b: "User" }] }), s, "2026-12-25"), null, "a list is not compared with a part of itself");
});

test("tables with other headings are never put together", async () => {
  assert.equal((await sheets({ "staff.csv": staff, "accounts.csv": accounts })).length, 2);
});

test("a tab with a single row still counts when it belongs to a list", async () => {
  const s = sheetsIn(await book({ Jan: done("Ann Smith", "Bo Li", "Zed Oh"), Feb: done("Cy Ek"), Mar: done(), Notes: [["Contact", "Room", "Phone"], ["Ann", "B2", "x"]] }));
  assert.deepEqual(s.map((x) => [x.sheet, x.rows.length]), [["Jan and Feb together", 4], ["Jan", 3], ["Feb", 1]]);
});
