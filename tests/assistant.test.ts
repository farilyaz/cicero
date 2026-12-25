import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createMock } from "../scripts/mock-openai.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cicero-chat-"));
Object.assign(process.env, { CICERO_DATA_DIR: dir, OPENAI_API_KEY: "sk-test-not-a-real-key" });
const mock = createMock();
let store: typeof import("../lib/audits.ts"), chat: typeof import("../lib/assistant.ts").chat, id = "";
type Event = import("../lib/assistant.ts").AssistantEvent;
before(async () => {
  await new Promise<void>((r) => mock.server.listen(0, "127.0.0.1", r));
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(mock.server.address() as { port: number }).port}/v1`;
  store = await import("../lib/audits.ts"); ({ chat } = await import("../lib/assistant.ts"));
  id = (await store.createAudit({ framework: "iso27001", company: "Acme" })).id;
  const up = (name: string, text: string) => ({ name, bytes: Buffer.from(text) });
  await store.addDocuments(id, [up("Access policy.md", "Access is reviewed every quarter."), up("Access log.csv", "Name,Date,Result\nAnn,2026-01-05,ok\nBo,2026-02-05,ok"), up("Long.txt", "A sentence about backups. ".repeat(3000)), up("Buyer questions.csv", "Ref,Question,Response\nQ1,Do you test backups?,Yes\nQ2,Is MFA used?,")], "auto", async () => ({ parts: [], unsure: [] }));
});
after(() => { mock.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

/** Has the model call one tool, and returns what the page and the model were told. */
async function use(name: string, args: object) {
  const events: Event[] = [];
  await chat(`TOOL ${name} ${JSON.stringify(args)}`, [], `/audits/${id}`, "http://127.0.0.1:1", (e) => events.push(e), new AbortController().signal);
  assert.equal(events.at(-1)!.type, "done");
  const input = (mock.state.bodies.at(-1) as unknown as { input: { type?: string; output?: string }[] }).input;
  return { events, told: input.find((x) => x.type === "function_call_output")!.output!, offer: events.find((e) => e.type === "offer") };
}
const state = async () => (await store.load(id)).data;

test("many requirements are changed in one go, or none are", async () => {
  const writes = async (work: () => Promise<unknown>) => { const { used } = await import("../lib/storage.ts"), from = used.writes; await work(); return used.writes - from; };
  assert.equal(await writes(() => use("update_finding", { audit_id: id, refs: ["A.7.1", "a.7.2", "Annex A.7.3"], verdict: "NA", comment: "Fully remote.", gap: null, recommendation: null })), 2, "one for the audit and one for the list of audits");
  let s = await state();
  assert.deepEqual(s.findings.filter((f) => f.verdict === "NA").map((f) => [f.ref, f.comment, f.source]), ["A.7.1", "A.7.2", "A.7.3"].map((r) => [r, "Fully remote.", "assistant"]));
  assert.equal(s.activity[0].text, "Changed A.7.1, A.7.2, A.7.3 to Not applicable");
  const bad = await use("update_finding", { audit_id: id, refs: ["A.7.4", "A.99.9"], verdict: "NA", comment: null, gap: null, recommendation: null });
  assert.match(bad.told, /No requirement A\.99\.9.*nothing was changed/);
  assert.equal((await state()).findings.find((f) => f.ref === "A.7.4")!.verdict, "PENDING");
  assert.equal(await writes(() => use("assign_action", { audit_id: id, refs: ["A.5.15", "A.5.18", "A.8.13"], owner: "Sam", due: "2027-02-01", fixed: null })), 1);
  s = await state();
  assert.equal(s.findings.filter((f) => f.action?.owner === "Sam" && f.action.due === "2027-02-01").length, 3);
  assert.match((await use("assign_action", { audit_id: id, refs: [], owner: "x", due: null, fixed: null })).told, /between 1 and 150/);
});
test("nothing is deleted until a person presses the button", async () => {
  const one = await use("offer_delete", { audit_id: id, file: "log" });
  assert.deepEqual([one.offer!.does, one.offer!.label], ["delete", "Access log.csv"]);
  assert.match(one.offer!.url, new RegExp(`^/api/audits/${id}/documents/[0-9a-f]{12}$`));
  assert.match((await use("offer_delete", { audit_id: id, file: "access" })).told, /Several files match: Access policy\.md, Access log\.csv/);
  assert.equal((await use("offer_delete", { audit_id: id, file: "" })).offer, undefined);
  const all = await use("offer_delete", { audit_id: id, file: null });
  assert.equal(all.offer!.url, `/api/audits/${id}`); assert.match(all.offer!.note, /4 files/);
  assert.equal((await state()).documents.length, 4);
  assert.match((await use("delete_audit", { audit_id: id })).told, /Unknown tool/);
});
test("downloads point at files that exist", async () => {
  for (const what of ["report", "actions", "requests", "copy"]) assert.match((await use("offer_download", { audit_id: id, what, file: null })).offer!.url, new RegExp(`^/api/audits/${id}/(report\\?|copy$)`));
  const sheet = (await use("offer_download", { audit_id: id, what: "answers", file: null })).offer!, doc = (await state()).documents.find((d) => d.kind === "questionnaire")!;
  assert.equal(sheet.url, `/api/audits/${id}/documents/${doc.id}?filled`);
  assert.match((await use("offer_download", { audit_id: "../../x", what: "report", file: null })).told, /no longer exists/);
});
test("files and questionnaires can be read", async () => {
  assert.match((await use("read_document", { audit_id: id, file: "access policy.md", from_part: null })).told, /reviewed every quarter[\s\S]*Parts 1 to 1 of 1/);
  const long = (await use("read_document", { audit_id: id, file: "long", from_part: 17 })).told;
  assert.match(long, /Parts 17 to 32 of \d+/); assert.ok(long.length < 80_000);
  assert.match((await use("read_document", { audit_id: id, file: "nope", from_part: null })).told, /The files are: Access policy\.md/);
  const q = JSON.parse((await use("read_questionnaire", { audit_id: id, only: null })).told);
  assert.deepEqual([q.total, q.questions[0].company_said, q.questions[1].status], [2, "Yes", "not assessed yet"]);
});
test("the audit can be renamed and the meetings filled in", async () => {
  await use("rename_audit", { audit_id: id, company: "Acme Group", audit_type: "Internal audit" });
  await use("record_meetings", { audit_id: id, attendees: [{ name: "Ann", designation: "CEO" }], opening: "all discussed", closing: null });
  const { audit } = await state();
  assert.deepEqual([audit.company, audit.auditType, audit.profile.attendees[0].name, audit.profile.openingTopics.length, audit.profile.closingTopics.length], ["Acme Group", "Internal audit", "Ann", 13, 0]);
  assert.equal((await store.listAudits())[0].company, "Acme Group");
});
test("every tool is described in the form the model accepts", async () => {
  await use("list_audits", {});
  const { tools } = mock.state.bodies.at(-1) as unknown as { tools: { name: string; strict: boolean; parameters: object }[] };
  const check = (n: Record<string, unknown>, at: string) => {
    for (const k of Object.keys(n)) assert.ok(["type", "properties", "required", "additionalProperties", "description", "enum", "items", "anyOf", "minimum", "maximum"].includes(k), `${at} uses ${k}`);
    if (n.type === "object") { assert.equal(n.additionalProperties, false, at); assert.deepEqual(n.required ?? [], Object.keys(n.properties as object), at); for (const [k, v] of Object.entries(n.properties as object)) check(v, `${at}.${k}`); }
    if (n.items) check(n.items as Record<string, unknown>, `${at}[]`);
    for (const x of (n.anyOf as Record<string, unknown>[]) ?? []) check(x, at);
  };
  for (const t of tools) { assert.equal(t.strict, true); check(t.parameters as Record<string, unknown>, t.name); }
});
test("a scan in a group is sent back to be read by itself, and the rest is kept", async () => {
  const other = (await store.createAudit({ framework: "iso27001", company: "Scans" })).id, png = { name: "scan.png", bytes: Buffer.from("x") };
  let asked = 0;
  const read = async () => { asked++; return { parts: [{ locator: "page 1", text: "Read from a scan." }], unsure: [] }; };
  const r = await store.addDocuments(other, [{ name: "a.txt", bytes: Buffer.from("Some words here.") }, png], "auto", read);
  assert.deepEqual([r[0].doc?.name, r[0].alone, r[1].doc, r[1].alone, r[1].error, asked], ["a.txt", undefined, undefined, true, undefined, 0]);
  assert.equal((await store.addDocuments(other, [png], "auto", read))[0].doc?.status, "ready");
  assert.deepEqual([(await store.load(other)).data.documents.length, asked], [2, 1]);
});
