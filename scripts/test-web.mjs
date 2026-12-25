// Builds the site, starts it with the stand-in AI and temporary storage, and uses every web route.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { extractText, getDocumentProxy } from "unpdf";
import { createMock } from "./mock-openai.mjs";

const PORT = 4398, B = `http://127.0.0.1:${PORT}`;
const data = fs.mkdtempSync(path.join(os.tmpdir(), "cicero-web-"));
const mock = createMock();
await new Promise((r) => mock.server.listen(0, "127.0.0.1", r));
// Blank values win over .env files, so this can never reach the live store or a real key.
const env = {
  ...process.env, OPENAI_API_KEY: "sk-test", OPENAI_BASE_URL: `http://127.0.0.1:${mock.server.address().port}/v1`, CICERO_DATA_DIR: data,
  BLOB_STORE_ID: "", BLOB_READ_WRITE_TOKEN: "", VERCEL_OIDC_TOKEN: "", VERCEL: "", CICERO_MODEL: "", CICERO_MONTHLY_LIMIT: "", CICERO_SLICE_MS: "",
};
const next = path.resolve("node_modules/next/dist/bin/next");
if (!process.argv.includes("--no-build")) {
  const built = spawnSync(process.execPath, [next, "build"], { env, encoding: "utf8" });
  if (built.status !== 0) { console.error(built.stdout, built.stderr); process.exit(1); }
}
const site = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(PORT)], { env });
let log = "";
site.stdout.on("data", (d) => { log += d; });
site.stderr.on("data", (d) => { log += d; });

const send = async (p, method = "GET", body) => {
  const form = body instanceof FormData;
  const res = await fetch(B + p, { method, body: form ? body : body && JSON.stringify(body), headers: form || !body ? {} : { "content-type": "application/json" } });
  const bytes = Buffer.from(await res.arrayBuffer()), type = res.headers.get("content-type") ?? "";
  return { status: res.status, type, bytes, json: type.includes("json") && !type.includes("ndjson") ? JSON.parse(bytes.toString()) : null };
};
const ok = async (...a) => { const r = await send(...a); assert.equal(r.status, 200, `${a[1] ?? "GET"} ${a[0]}: ${r.bytes.toString().slice(0, 300)}`); return r; };
const refused = async (why, ...a) => { const r = await send(...a); assert.equal(r.status, 400, `${a[1]} ${a[0]} should be refused`); assert.match(r.json.error, why); };
const upload = (name, body, kind = "auto") => { const f = new FormData(); f.set("file", new File([body], name)); f.set("kind", kind); return f; };
const pdfText = async (bytes) => (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text.replace(/\s+/g, " ");
const until = async (what, test, tries = 120) => { for (let i = 0; i < tries; i++) { const v = await test(); if (v) return v; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`Timed out: ${what}`); };

let step = "start";
const on = (s) => { step = s; };
try {
  await until("the site to start", () => fetch(B).then((r) => r.ok, () => false));

  on("pages");
  for (const p of ["/", "/audits/new", "/settings"]) assert.match((await ok(p)).type, /html/);
  assert.equal((await ok("/api/settings")).json.hasKey, true);
  await ok("/api/settings", "POST");

  on("create and upload");
  const { id } = (await ok("/api/audits", "POST", { framework: "iso27001", company: "Åcme <b>& Söns</b>" })).json, at = `/api/audits/${id}`;
  await ok(`/audits/${id}`);
  await refused(/Unknown standard/, "/api/audits", "POST", { framework: "nope", company: "x" });
  const doc = (await ok(`${at}/documents`, "POST", upload("policy.md", "Approved by the board.\nMulti-factor authentication is mandatory for all staff."))).json;
  await refused(/same file/, `${at}/documents`, "POST", upload("again.md", "Approved by the board.\nMulti-factor authentication is mandatory for all staff."));
  const sheet = (await ok(`${at}/documents`, "POST", upload("q.csv", "Ref,Question,Response\nQ1,Is multi-factor authentication required?,\nQ2,Do you hold insurance?,Yes\n", "questionnaire"))).json;
  assert.equal(sheet.questions, 2);
  const spare = (await ok(`${at}/documents`, "POST", upload("spare.md", "Not needed."))).json;
  await ok(`${at}/documents/${spare.id}`, "DELETE");
  assert.match((await ok(`${at}/documents/${doc.id}`)).json.chunks[0].text, /mandatory for all staff/);

  on("logo");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await refused(/PNG or JPEG/, `${at}/logo?which=company`, "POST", upload("x.png", "not an image"));
  await ok(`${at}/logo?which=company`, "POST", upload("x.png", png));
  assert.equal((await ok(at)).json.audit.logos.company, true, "the logo is saved by the time the page hears back");
  await ok(`${at}/logo?which=body`, "POST", upload("x.png", png));
  await ok(`${at}/logo?which=body`, "DELETE");

  on("run");
  const finish = () => until("the audit to finish", async () => { const d = (await ok(at)).json; return d.audit.run.status !== "running" && d; });
  await ok(`${at}/run`, "POST");
  let d = await finish();
  assert.equal(d.audit.run.status, "done", d.audit.run.error);
  assert.ok((await ok("/api/settings")).json.spent > 0, "spending is counted");

  on("edit");
  const find = (ref) => d.findings.find((f) => f.ref === ref);
  await ok(`${at}/findings/${find("A.5.7").id}`, "PATCH", { verdict: "NC_MINOR", comment: "No threat feed in use.", gap: "Threat intelligence isn’t collected." });
  await ok(`${at}/findings/${find("A.5.7").id}/action`, "PUT", { owner: "Priya Nair", due: "2027-01-31" });
  await refused(/due date/, `${at}/findings/${find("A.5.7").id}/action`, "PUT", { due: "soon" });
  await ok(at, "PATCH", { profile: { leadAuditor: "Mara Oduya" } });
  await ok(`${at}/run?gaps`, "POST");
  d = await finish();
  assert.equal(find("A.5.7").verdict, "NC_MINOR", "a person's result survives a check of the gaps");

  on("downloads");
  const pdf = await ok(`${at}/report`);
  assert.match(pdf.type, /pdf/);
  const words = await pdfText(pdf.bytes);
  for (const w of ["Åcme <b>& Söns</b>", "Mara Oduya", "Threat intelligence isn’t collected", "Priya Nair", "Due: 31/01/2027"]) assert.ok(words.includes(w), `the PDF shows ${w}`);
  assert.match(words, /Problems to correct \(\d+\)[\s\S]*Evidence still needed \(\d+\)/, "problems come before missing evidence");
  assert.match(words, /Date of Audit \d\d\/\d\d\/\d{4}/, "the audit has a date even when none was given");
  assert.ok(!words.includes("(part 1 of 1)"));
  assert.ok(!/undefined|\bnull\b|\bNaN\b|\[object/.test(words), "the PDF has no programming leftovers");
  const book = async (p) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await ok(p)).bytes); return wb.worksheets.map((w) => `${w.name}:${w.rowCount}`); };
  assert.deepEqual((await book(`${at}/report?format=xlsx`)).map((x) => x.split(":")[0]), ["Corrective actions", "All requirements"]);
  assert.ok(Number((await book(`${at}/report?format=requests`))[0].split(":")[1]) > 1);
  assert.equal((await book(`${at}/documents/${sheet.id}?filled`))[0].split(":")[1], "3");

  on("chat");
  const chat = async (message) => (await ok("/api/assistant", "POST", { message, page: `/audits/${id}`, past: [] })).bytes.toString().trim().split("\n").map((l) => JSON.parse(l));
  const events = await chat("Fill in the scope details");
  assert.ok(events.some((e) => e.type === "action") && events.some((e) => e.type === "refresh") && events.at(-1).type === "done", JSON.stringify(events));
  await chat("start the audit, gaps only");
  await finish();
  assert.match(await pdfText((await ok(`${at}/report`)).bytes), /PROGRESS SINCE THE PREVIOUS CHECK \(\d\d\/\d\d\/\d{4}\).*Still open/);
  await refused(/Type a message/, "/api/assistant", "POST", { message: " " });

  on("follow-up audit");
  const later = (await ok(`${at}/follow-up`, "POST")).json, fresh = (await ok(`/api/audits/${later.id}`)).json;
  assert.ok(fresh.audit.run.status === "idle" && fresh.audit.run.previous && fresh.documents.length && fresh.findings.every((f) => f.verdict === "PENDING" || f.verdict === "NA"));
  await refused(/Finish this audit/, `/api/audits/${later.id}/follow-up`, "POST");
  await ok(`/api/audits/${later.id}`, "DELETE");

  on("tampered requests");
  for (const [path, method, bodies] of [
    [`${at}/findings/1`, "PATCH", [null, {}, [], { verdict: "constructor" }, { verdict: ["C"] }, { comment: 5 }]], [`${at}/findings/1/action`, "PUT", [null, {}, { due: 5 }, { fixed: "yes" }]],
    [at, "PATCH", [null, {}, { company: 5 }, { auditType: "x" }, { profile: {} }, { profile: { attendees: [null] } }]], ["/api/audits", "POST", [null, { framework: "iso27001", company: {} }]], ["/api/assistant", "POST", [null, { message: {} }]], [`${at}/documents`, "POST", [null, { pathname: ["x"] }]],
  ]) for (const body of bodies) await refused(/could not be read/, path, method, body);
  const from = (site, dest) => fetch(`${B}/api/audits`, { headers: { "sec-fetch-site": site, "sec-fetch-dest": dest } }).then((r) => r.status);
  assert.deepEqual([await from("cross-site", "image"), await from("cross-site", "document"), await from("same-origin", "empty")], [403, 200, 200]);
  const front = await fetch(B);
  assert.match(front.headers.get("content-security-policy") ?? "", /frame-ancestors 'self'/); assert.equal(front.headers.get("x-content-type-options"), "nosniff");

  on("copy, delete, restore");
  const copy = (await ok(`${at}/copy`)).bytes;
  await ok(at, "DELETE");
  await refused(/no longer exists/, at, "GET");
  await refused(/isn’t a Cicero copy/, "/api/audits/restore", "POST", upload("x.cicero", "hello"));
  const back = (await ok("/api/audits/restore", "POST", upload("x.cicero", copy))).json;
  assert.ok((await pdfText((await ok(`/api/audits/${back.id}/report`)).bytes)).includes("Priya Nair"));
  assert.deepEqual((await ok("/api/audits")).json.map((a) => a.id), [back.id]);

  on("every standard makes a PDF, even before a run");
  for (const framework of ["iso9001", "iso14001", "iso45001", "iso22301", "soc2", "hipaa", "gdpr", "custom"]) {
    const a = (await ok("/api/audits", "POST", { framework, company: "Acme" })).json;
    assert.match((await ok(`/api/audits/${a.id}/report`)).type, /pdf/, framework);
  }

  on("other sites");
  const evil = await fetch(`${B}/api/audits`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
  assert.equal(evil.status, 403);
  on("server log");
  assert.ok(!/unhandled|⨯|TypeError|ReferenceError/i.test(log), log.slice(-1500));
  console.log("All web checks passed.");
} catch (e) {
  console.error(`Failed at: ${step}\n`, e.message, "\n\nServer log:\n", log.slice(-1500));
  process.exitCode = 1;
} finally {
  site.kill();
  mock.server.close();
  mock.server.closeAllConnections();
}
