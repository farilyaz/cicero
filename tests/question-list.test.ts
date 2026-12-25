import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFile } from "../lib/parse-files.ts";
import { listedQuestions } from "../lib/question-list.ts";

const paper = (...pages: string[]) => listedQuestions(pages, true).map((q) => [q.ref, q.question, q.given]);
const word = (page: string) => listedQuestions([page], false).map((q) => [q.ref, q.question, q.given]);

test("questions that run over lines and pages, among headings and page numbers", () => {
  assert.deepEqual(paper("Acme questionnaire\nPlease complete every question.\n1. Access control\n1.1 Do you review access every quarter, and is the outcome of that review\nrecorded?\nBackups\n2.1 How often are backups tested?\nPage 1 of 2", "Acme questionnaire\n2.2 For systems that hold personal data belonging to customers of\nAcme, do you encrypt it?\nIncidents\n3.1 Describe your incident process.\nPage 2 of 2"), [
    ["1.1", "Do you review access every quarter, and is the outcome of that review recorded?", ""], ["2.1", "How often are backups tested?", ""],
    ["2.2", "For systems that hold personal data belonging to customers of Acme, do you encrypt it?", ""], ["3.1", "Describe your incident process.", ""],
  ]);
});
test("a heading, an introduction or an instruction is never the company's answer", () => {
  const given = (t: string) => paper(t).map((q) => q[2]);
  assert.deepEqual(given("1. Is MFA used?\n2. Are logs kept?\nBackups\nThis section is about how you protect data.\n3. Are backups tested?\nIf yes, give the date.\n4. Who is responsible?"), ["", "", "", ""]);
  assert.deepEqual(given("1. Is MFA used?\nYes, everywhere.\n2. Are backups tested?\nEvery month. The last test was in\nNovember 2026.\nSuppliers\n3. Which cloud do you use?\nAnswer: AWS\nPrivacy\n4. Is there a DPO?\nA:"), ["Yes, everywhere.", "Every month. The last test was in November 2026.", "AWS", ""]);
});
test("a date at the start of a line is not the next number", () => {
  assert.deepEqual(paper("4. How often are backups tested? We test them every month. The last test was on\n3 November 2026 and took two hours.\n5. Is MFA used?"), [["4", "How often are backups tested?", "We test them every month. The last test was on 3 November 2026 and took two hours."], ["5", "Is MFA used?", ""]]);
});
test("ticked boxes, on either side of their words", () => {
  assert.deepEqual(paper("1. Is MFA used? ☒ Yes ☐ No\n2. Is it enforced? Yes ☐ No ☒\n3. Are logs kept?\n[ ] Yes [x] No\n4. Is data encrypted? ☐ Yes ☐ No\n5. Is there a policy? Yes / No\n6. Who owns it?\n____________").map((q) => q[2]), ["Yes", "No", "No", "", "", ""]);
});
test("parts of a question keep what they are about", () => {
  assert.deepEqual(word("Do you encrypt data:\n\na) at rest?\n\nb) in transit?"), [["", "Do you encrypt data at rest?", ""], ["", "Do you encrypt data in transit?", ""]]);
  assert.deepEqual(paper("5. Do you encrypt data:\na) at rest?\nb) in transit?\n6. Do you test backups? If so, how often?").map((q) => q.slice(0, 2)), [["5a", "Do you encrypt data at rest?"], ["5b", "Do you encrypt data in transit?"], ["6", "Do you test backups? If so, how often?"]]);
});
test("statements to agree with count as questions, and a policy has none", async () => {
  assert.equal(paper("1. The company has an approved security policy.\n2. Access rights are reviewed every quarter.\n3. Backups are tested once a year.").length, 3);
  await assert.rejects(parseFile("policy.txt", Buffer.from("Access Policy\nAccess is reviewed every quarter."), "questionnaire"), /No questions found/);
  const text = Buffer.from("1. Is MFA used?\nYes\n2. Are backups tested?\n");
  const asked = await parseFile("q.txt", text, "questionnaire");
  assert.deepEqual([asked.kind, asked.questions.length, asked.parts.length], ["questionnaire", 2, 1]);
  assert.equal((await parseFile("q.txt", text, "auto")).kind, "evidence");
});
test("long and odd text is read quickly", () => {
  const started = Date.now();
  for (const t of ["?".repeat(200_000), "☐ ".repeat(100_000), "1. ".repeat(100_000), "a) x?\n".repeat(30_000), `${"Is it so ".repeat(20_000)}?`, "Answer:\n".repeat(50_000), `1. Is it?\n${"Word\n".repeat(50_000)}`]) for (const w of [true, false]) listedQuestions([t], w);
  assert.ok(Date.now() - started < 10_000, `${Date.now() - started} ms`);
});
test("a short line that may be an answer is shown to the person, not dropped in silence", async () => {
  const note = async (t: string) => (await parseFile("q.txt", Buffer.from(t), "questionnaire")).note;
  assert.equal(await note("1. Is MFA used?\nYes\n2. Which tool do you use?\nOkta\n3. Are logs kept?\nYes, for a year.\n4. Are they reviewed?\nNo"), "This line was taken for a heading, not for the company’s answer: “Okta”. If that is wrong, write “Answer:” in front and upload the file again.");
  assert.equal(await note("1. Is MFA used?\nBackups\n2. Are backups tested?\nSuppliers\n3. Are suppliers checked?"), "", "an empty form only has headings");
});
