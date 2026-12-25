import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { createMock } from "../scripts/mock-openai.mjs";
import { disk, props, wide } from "./outlook-file.ts";

/** One audit with every kind of file at once, from the ZIP a company sends to a restored backup. */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cicero-all-"));
Object.assign(process.env, { CICERO_DATA_DIR: dir, OPENAI_API_KEY: "sk-test-not-a-real-key", CICERO_SAVE_MS: "20" });
const mock = createMock({ delay: 2 });
before(async () => { await new Promise<void>((r) => mock.server.listen(0, "127.0.0.1", r)); process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(mock.server.address() as { port: number }).port}/v1`; });
after(() => { mock.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const policy = (v: string, days: string) => `Access Control Policy\nVersion ${v}\nAccess is granted on the principle of least privilege after approval by the line manager and the system owner. User access rights for all production systems must be reviewed every quarter and the result recorded. Access must be removed within ${days} of a person leaving the company.`;
const contract = (party: string, v: string) => `Supplier Agreement\nVersion ${v}\nThis agreement is between ${party} and Tidewell Ltd. The supplier shall protect all personal data and report any incident within 24 hours. The supplier shall review the access rights of its staff every quarter and keep a record of the result.`;
const s = (id: string) => `__substg1.0_${id}`;

test("a company's whole folder, from upload to restored backup", async () => {
  const store = await import("../lib/audits.ts"), agents = await import("../lib/agents.ts"), out = await import("../lib/export.ts"), copy = await import("../lib/copy.ts"), { unpack, fromFiles } = await import("../lib/unpack.ts");
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Leavers");
  ws.addRows([["Name", "Left on", "Access removed"], ["Ann", "2026-01-05", "2026-01-05"], ["Bo", "2026-02-01", "2026-03-20"], ["Cy", "2026-02-11", "2026-02-11"], ["Di", "2026-03-02", "2026-03-02"]]); ws.getRow(3).hidden = true;
  const mail = `From: Ann <a@example.com>\r\nDate: Tue, 3 Feb 2026 10:00:00 +0000\r\nSubject: Backup test\r\nContent-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nThe restore worked, see the log.\r\n--b\r\nContent-Type: text/csv\r\nContent-Disposition: attachment; filename="restore-log.csv"\r\n\r\nDate,System,Minutes\r\n2026-02-03,Billing,42\r\n2026-02-03,Payroll,38\r\n--b--\r\n`;
  const msg = disk({ "__properties_version1.0": props(32, { "00390040": new Date("2026-02-04T04:30:00Z") }), [s("0037001F")]: wide("Policy approved"), [s("0C1A001F")]: wide("Mara Oduya"), [s("1000001F")]: wide("I approve version 2.0 of the attached policy."),
    "__attach_version1.0_#00000000": { "__properties_version1.0": props(8, { "37050003": 1 }), [s("3707001F")]: wide("Access Control Policy v2.txt"), [s("37010102")]: Buffer.from(policy("2.0", "24 hours")) } });
  const z = new JSZip();
  z.file("Policies/Access Control Policy v1.txt", policy("1.0", "5 days")); z.file("Mail/approval.msg", msg); z.file("Mail/backup.eml", mail);
  z.file("Suppliers/Acme/Agreement v1.txt", contract("Acme Ltd", "1.0")); z.file("Suppliers/Beta/Agreement v2.txt", contract("Beta GmbH", "2.0"));
  z.file("Registers/Leavers.xlsx", await wb.xlsx.writeBuffer()); z.file("Registers/Fees.csv", Buffer.from("Supplier,Fee,Note\nO\x92Neil,\x80200,paid\nLi,\x80300,paid\n", "latin1")); z.file("Registers/Sites.tsv", "Site\tCity\tStaff\nHQ\tLeeds\t40\nLab\tYork\t12\n");
  z.file("Wiki/Incidents.html", "<html><nav>Menu</nav><h1>Incidents</h1><p>Every incident is logged within one hour.</p></html>"); z.file("Thumbs.db", "x"); z.file("Party.mp4", "x");
  const { files, problems } = await unpack(fromFiles([new File([await z.generateAsync({ type: "uint8array" }) as BlobPart], "Evidence.zip")]));
  assert.equal(files.length, 11, files.map((f) => f.name).join(", ")); assert.equal(problems.length, 1);

  const { id } = await store.createAudit({ framework: "iso27001", company: "Tidewell Ltd" }), read = async () => ({ parts: [], unsure: [] });
  const uploads = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()) })));
  for (let i = 0; i < uploads.length; i += 10) assert.deepEqual((await store.addDocuments(id, uploads.slice(i, i + 10), "auto", read)).filter((x) => x.error), []);
  await store.addDocuments(id, [{ name: "Customer questions.txt", bytes: Buffer.from("1. Do you review access every quarter?\nYes\n2. Are backups tested? If so, how often?\n3. Which tool do you use for logs?\n") }], "questionnaire", read);

  const seen = await store.getDetail(id), standing = Object.fromEntries(seen.documents.filter((d) => d.standing).map((d) => [d.name, `${d.standing!.kind}: ${d.standing!.of}`]));
  assert.deepEqual(standing, { "Access Control Policy v1.txt": "older: Access Control Policy v2.txt" });
  assert.match(seen.documents.find((d) => d.name === "Leavers.xlsx")!.error, /Hidden in this file/);

  mock.state.bodies.length = 0;
  await agents.startAudit(id);
  for (let i = 0; i < 20 && (await store.load(id)).data.audit.run.status === "running"; i++) await agents.runSlice(id);
  const { data } = await store.load(id);
  assert.equal(data.audit.run.status, "done", data.audit.run.error);
  assert.equal(data.findings.filter((f) => f.verdict === "PENDING").length, 0); assert.equal(data.questions.filter((q) => !q.status).length, 0);
  const told = JSON.stringify(mock.state.bodies);
  for (const words of ["O’Neil", "€200", "[hidden row]", "Older version, not in force", "I approve version 2.0", "The restore worked", "Billing", "logged within one hour", "York", "Acme Ltd", "Beta GmbH"]) assert.ok(told.includes(words), `the auditors never saw: ${words}`);

  const answers = new ExcelJS.Workbook(); await answers.xlsx.load(await out.answeredQuestionnaire(data, data.documents.find((d) => d.kind === "questionnaire")!.id) as never);
  assert.equal(answers.worksheets[0].rowCount, 4);
  await out.findingsWorkbook(data); await out.requestsWorkbook(data);
  const { bytes } = await copy.copyAudit(id), back = await copy.restoreAudit(bytes), again = (await store.load(typeof back === "string" ? back : back.id)).data;
  const strip = (d: { auditId: string; pack?: string }[]) => d.map(({ auditId: _, pack: __, ...x }) => x);
  assert.deepEqual(strip(again.documents), strip(data.documents)); assert.deepEqual(again.questions, data.questions); assert.deepEqual(strip(again.findings), strip(data.findings));
  assert.deepEqual((await store.allText(again)).map((c) => c.text), (await store.allText(data)).map((c) => c.text));
});
