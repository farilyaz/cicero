import assert from "node:assert/strict";
import { test } from "node:test";
import { editionOf, standings } from "../lib/editions.ts";

const body = `Access is granted on the principle of least privilege after approval by the line manager and the system owner.
User access rights for all production systems must be reviewed every quarter by the system owner and the result recorded.
Multi-factor authentication is mandatory for all staff and for all administrator accounts without exception.
Access must be removed within 24 hours of a person leaving the company or moving to another role.`;
const file = (name: string, text: string, kind = "evidence") => ({ id: name, name, kind, edition: editionOf([{ locator: "part 1 of 1", text }]) });
const told = (...files: ReturnType<typeof file>[]) => Object.fromEntries([...standings(files)].map(([id, s]) => [id, `${s.kind}: ${s.of}`]));
const policy = (head: string, text = body) => `Access Control Policy\n${head}\n\n${text}`;

test("the higher version number is in force, whatever the files are called", () => {
  const a = file("policy.docx", policy("Version 1.9, approved 3 February 2025", body.replace("24 hours", "5 days"))), b = file("ACP final.docx", policy("Version 1.10, approved 4 March 2026"));
  assert.deepEqual(told(a, b), { "policy.docx": "older: ACP final.docx" });
  assert.deepEqual(told(b, a), { "policy.docx": "older: ACP final.docx" });
});
test("three versions all point to the newest", () => {
  const v = (n: number) => file(`Access Control Policy v${n}.pdf`, policy(`Version ${n}.0`));
  assert.deepEqual(told(v(2), v(3), v(1)), { "Access Control Policy v2.pdf": "older: Access Control Policy v3.pdf", "Access Control Policy v1.pdf": "older: Access Control Policy v3.pdf" });
});
test("a draft is not in force, even when it is newer", () => {
  assert.deepEqual(told(file("ACP v2.docx", policy("Version 2.0, approved 3 February 2026")), file("ACP v3.docx", policy("Version 3.0 DRAFT"))), { "ACP v3.docx": "draft: ACP v2.docx" });
});
test("dates decide when there are no version numbers", () => {
  assert.deepEqual(told(file("Access policy old.docx", policy("Approved: 3 February 2024. Next review: 3 February 2027")), file("Access policy.docx", policy("Approved: 1 June 2025. Next review: 1 June 2026"))), { "Access policy old.docx": "older: Access policy.docx" });
});
test("when the files do not say which is newer, neither is chosen", () => {
  const r = told(file("Access policy.docx", policy("")), file("Access policy (2).docx", policy("", body.replace("24 hours", "5 days"))));
  assert.deepEqual(Object.values(r).map((x) => x.split(":")[0]), ["unsure", "unsure"]);
});
test("the text and the file name disagreeing leaves it open", () => {
  const r = told(file("ACP v3.docx", policy("Version 1.0")), file("ACP v2.docx", policy("Version 2.0")));
  assert.deepEqual(Object.values(r).map((x) => x.split(":")[0]), ["unsure", "unsure"]);
});
test("records of the same kind are not versions of each other", () => {
  const minutes = (d: string) => `Access Review Record\nDate: ${d}\nVersion 1.0\n${body}`;
  assert.deepEqual(told(file("Access review Q1 2026.docx", minutes("3 February 2026")), file("Access review Q2 2026.docx", minutes("4 May 2026"))), {});
  assert.deepEqual(told(file("Leaver form Smith.docx", policy("Version 2.0")), file("Leaver form Jones.docx", policy("Version 2.0"))), {});
  assert.deepEqual(told(file("Backup report 1.pdf", `Backup report\n${body}`), file("Backup report 2.pdf", `Backup report\n${body}`)), {});
});
test("different documents with different numbers are left alone", () => {
  const other = "Backups run every night and are kept for thirty days in a second region. A restore is tested every six months by the operations team, who record how long it took and whether all data came back.";
  assert.deepEqual(told(file("Access Control Policy v2.docx", policy("Version 2.0")), file("Backup Policy v1.docx", `Backup Policy\nVersion 1.0\n${other}`)), {});
  assert.deepEqual(told(file("Q v1.xlsx", policy("Version 1.0"), "questionnaire"), file("Q v2.xlsx", policy("Version 2.0"), "questionnaire")), {});
});
test("registers are told apart by the file, not by their rows", async () => {
  const { parseFile } = await import("../lib/parse-files.ts");
  const csv = async (name: string, rows: string[]) => ({ id: name, name, kind: "evidence", edition: editionOf((await parseFile(name, Buffer.from(rows.join("\n")), "auto")).parts) });
  const list = (head: string, word: string, date: string) => [head, ...Array.from({ length: 12 }, (_, i) => `${word} ${i},Leeds office,Approved on ${date},Ops team`)];
  const staff = await csv("Staff v1.csv", list("Name,Site,Status,Team", "Person", "2026-01-04")), kit = await csv("Laptops v2.csv", list("Name,Site,Status,Team", "Laptop", "2026-02-04"));
  assert.equal(staff.edition.title, ""); assert.equal(staff.edition.date, "");
  assert.deepEqual(told(staff, kit), {});
  const a = await csv("Asset register v1.csv", list("Name,Site,Status,Team", "Laptop", "2026-02-04")), b = await csv("Asset register v2.csv", [...list("Name,Site,Status,Team", "Laptop", "2026-02-04"), "Laptop 99,York office,Approved,Ops team"]);
  assert.deepEqual(told(a, b), { "Asset register v1.csv": "older: Asset register v2.csv" });
});
test("documents from one template are not versions of each other", () => {
  const doc = (name: string, title: string, head: string) => file(name, `${title}\n${head}\n\n${body}`);
  const pairs = [
    [doc("Agreement Acme v2.docx", "Supplier Agreement", "Version 2.0"), doc("Agreement Beta v1.docx", "Supplier Agreement", "Version 1.0")],
    [doc("Access policy London v1.docx", "Access Policy", "Version 1.0"), doc("Access policy Leeds v3.docx", "Access Policy", "Version 3.0")],
    [doc("Access policy v1.docx", "Access Policy", "Version 1.0"), doc("Access policy Leeds v3.docx", "Access Policy", "Version 3.0")],
    [doc("Access review Q1 v1.1.docx", "Access Review", "Version 1.1"), doc("Access review Q2 v1.0.docx", "Access Review", "Version 1.0")],
    [doc("Pen test 2024 v1.docx", "Penetration Test Report", "Version 1.0"), doc("Pen test 2025 v2.docx", "Penetration Test Report", "Version 2.0")],
    [doc("Contract Acme.docx", "Supplier Contract", "Signed"), doc("Contract Beta DRAFT.docx", "Supplier Contract", "Draft")],
    [doc("Agreement v1.docx", "Supplier Agreement", "between Acme Ltd and Tidewell Ltd\nVersion 1.0"), doc("Agreement v2.docx", "Supplier Agreement", "between Beta GmbH and Tidewell Ltd\nVersion 2.0")],
  ];
  for (const [a, b] of pairs) { assert.deepEqual(told(a, b), {}, `${a.name} and ${b.name}`); assert.deepEqual(told(b, a), {}, `${b.name} and ${a.name}`); }
});
test("a policy named after its year is a version when years and numbers agree", () => {
  const p = (y: number, v: string) => file(`Access policy ${y}.docx`, policy(`Version ${v}`));
  assert.deepEqual(told(p(2024, "1.0"), p(2025, "2.0")), { "Access policy 2024.docx": "older: Access policy 2025.docx" });
  assert.deepEqual(told(p(2024, "2.0"), p(2025, "1.0")), {});
});

test("the newest date in a file is found in every usual form, and doubt never makes a file look old", async () => {
  const { newestDate } = await import("../lib/editions.ts"), { isDated } = await import("../lib/types.ts");
  const by = "2026-12-20T09:00:00.000Z", of = (text: string, name = "file.txt") => newestDate(name, [{ text }], by);
  for (const [text, want] of [
    ["Reviewed 2025-03-04 and 2024-01-01", "2025-03-04"], ["at 2025-03-04T10:20:00Z", "2025-03-04"], ["4 March 2025", "2025-03-04"], ["4th of March, 2025", "2025-03-04"], ["March 4, 2025", "2025-03-04"],
    ["Mar 4th 2025", "2025-03-04"], ["04-Mar-25", "2025-03-04"], ["25/03/2025", "2025-03-25"], ["25.03.25", "2025-03-25"], ["03/25/2025", "2025-03-25"], ["2025/03/04", "2025-03-04"],
    // Either 4 March or 3 April: the later one is taken.
    ["04/03/2025", "2025-04-03"], ["March 2025", "2025-03-31"], ["Sept. 2025", "2025-09-30"], ["Mar-25", "2025-03-31"], ["2025-03", "2025-03-31"], ["February 2024", "2024-02-29"],
    // A plan is not a record.
    ["Tested 4 March 2025. Next test 4 March 2027.", "2025-03-04"], ["December 2026", "2026-12-21"],
    ["ISO/IEC 27001:2022, tested 4 March 2021", "2021-03-04"], ["Tested 4 March 2021. Total $2025, 1,2026 and 12.2026", "2021-03-04"],
    ["Tested 4 March 2021. Results for 2025", ""], ["Q1 2026 review, last one 4 March 2025", ""], ["No dates here", ""], ["", ""], ["you may 2025 times", "2025-05-31"], ["version 1.2.24", ""],
    ["call 020 7946 0958, ref 20251345", ""],
  ] as const) assert.equal(of(text), want, text);
  assert.equal(of("nothing", "access_review_20250304.csv"), "2025-03-04");
  assert.equal(of("4 March 2023", "access review 2026.csv"), "", "the name says that it is newer");
  const f = (newest: string, kind: "evidence" | "questionnaire" = "evidence") => isDated({ kind, newest }, "2026-12-20");
  assert.deepEqual([f("2025-12-19"), f("2025-12-18"), f(""), f("2025-12-31"), f("2020-01-01", "questionnaire")], [false, true, false, false, false]);
  // Written in any form, among other text, a recent date is never missed.
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], pad = (n: number) => String(n).padStart(2, "0");
  let x = 7; const r = (n: number) => (x = (x * 48271) % 2147483647) % n;
  for (let i = 0; i < 3000; i++) {
    const m = r(12) + 1, d = r(28) + 1, y = 2026 - (m === 12 && d > 20 ? 1 : 0), iso = `${y}-${pad(m)}-${pad(d)}`, M = names[m - 1];
    const form = [iso, `${pad(d)}/${pad(m)}/${y}`, `${pad(m)}/${pad(d)}/${y}`, `${d}.${m}.${y}`, `${d} ${M} ${y}`, `${M} ${d}, ${y}`, `${pad(d)}-${M.slice(0, 3)}-${String(y).slice(2)}`, `${d} ${M.slice(0, 3)}. ${y}`, `${y}${pad(m)}${pad(d)}`, `${iso} 14:30`, `(${iso})`, `${iso}|ok`][r(12)];
    const got = of(`Log. Started 1 February 2019. ${form} done. Row ${r(9999)}`);
    assert.ok(got === "" || got >= iso, `${form} read as ${got}`);
  }
});
