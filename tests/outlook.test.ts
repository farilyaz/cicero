import assert from "node:assert/strict";
import { test } from "node:test";
import { openDisk, readOutlook } from "../lib/outlook.ts";
import { parseFile } from "../lib/parse-files.ts";
import { Refused } from "../lib/safe.ts";
import { fromFiles, unpack } from "../lib/unpack.ts";
import { disk, props, wide, type Tree } from "./outlook-file.ts";

const every = Buffer.from(Uint8Array.from({ length: 256 }, (_, i) => i)), s = (id: string) => `__substg1.0_${id}`;
const sent = new Date("2026-02-04T04:30:00Z");
const attach = (name: string, data: Buffer | null, more: Tree = {}, flags = {}): Tree => ({ "__properties_version1.0": props(8, { "37050003": data ? 1 : 7, ...flags }), [s("3707001F")]: wide(name), ...(data ? { [s("37010102")]: data } : {}), ...more });
const email = (more: Tree = {}, head = 32): Tree => ({
  "__properties_version1.0": props(head, { "00390040": sent, "3ffd0003": 1252 }), [s("0037001F")]: wide("Policy approved – Zoë"), [s("0C1A001F")]: wide("Ann Li"), [s("0C1F001F")]: wide("/O=EXCH/CN=ANN"), [s("5D01001F")]: wide("ann@example.com"),
  [s("0E04001F")]: wide("Bo; Çem\0"), [s("1000001F")]: wide("I approve the policy.\r\nAnn"), ...more,
});
const file = (name: string, t: Tree) => fromFiles([new File([new Uint8Array(disk(t))], name)]);
const text = async (t: Tree) => (await parseFile("a.msg", disk(t), "auto"));

test("an Outlook email gives who, when and what", async () => {
  const p = await text(email());
  assert.equal(p.parts[0].text, "From: Ann Li <ann@example.com>\nTo: Bo; Çem\nSent: 2026-02-04 04:30 UTC\nSubject: Policy approved – Zoë\n\nI approve the policy.\nAnn");
  assert.equal(p.note, "");
  // With the original headings, the day is the sender's own.
  assert.match((await text(email({ [s("007D001F")]: wide("From: x\r\nDate: Tue, 3 Feb 2026 23:30:00 -0500\r\n") }))).parts[0].text, /Sent: 2026-02-03 23:30\n/);
});
test("older emails with narrow letters, and those with only a web page", async () => {
  const old = email({ [s("1000001E")]: Buffer.from("Genehmigt f\xfcr \x80200", "latin1") }); delete old[s("1000001F")];
  assert.match((await text(old)).parts[0].text, /Genehmigt für €200/);
  const web = email({ [s("10130102")]: Buffer.from("<p>Approved</p><p>Ann</p>") }); delete web[s("1000001F")];
  assert.match((await text(web)).parts[0].text, /Approved\s+Ann/);
  const rich = email({ [s("10090102")]: Buffer.from("x") }); delete rich[s("1000001F")];
  assert.match((await text(rich)).note!, /words of this email could not be read/);
});
test("attachments of every size come out whole, and logos stay behind", async () => {
  const large = Buffer.concat(Array.from({ length: 40_000 }, (_, i) => Buffer.concat([every, Buffer.from([i & 255])]))); // over 109 table sectors
  const t = email({
    "__attach_version1.0_#00000000": attach("Policy.pdf", every), "__attach_version1.0_#00000001": attach("Log.csv", large),
    "__attach_version1.0_#00000002": attach("logo.png", every, { [s("3712001F")]: wide("logo@01") }), "__attach_version1.0_#00000003": attach("hidden.png", every, {}, { "7ffe000b": true }),
    "__attach_version1.0_#00000004": attach("Shared plan.docx", null), [s("10130102")]: Buffer.from('<img src="cid:logo@01">'),
  });
  const r = await unpack(file("Approval.msg", t));
  assert.deepEqual(r.files.map((f) => f.name), ["Approval.msg", "Policy.pdf", "Log.csv"]);
  assert.ok(Buffer.from(await r.files[1].arrayBuffer()).equals(every)); assert.ok(Buffer.from(await r.files[2].arrayBuffer()).equals(large));
  assert.match((await text(t)).note!, /can’t read: Shared plan\.docx/);
});
test("an email inside an email is taken out with its own files", async () => {
  const inner = email({ "__attach_version1.0_#00000000": attach("Prüfung (2).txt", Buffer.from("kept")) }, 24);
  const r = await unpack(file("Fw.msg", email({ "__attach_version1.0_#00000000": { "__properties_version1.0": props(8, { "37050003": 5 }), [s("3001001F")]: wide("Policy approved"), [s("3701000D")]: inner } })));
  assert.deepEqual(r.files.map((f) => f.name), ["Fw.msg", "Policy approved.eml", "Prüfung (2).txt"]);
  assert.equal(await r.files[2].text(), "kept");
  assert.equal((await parseFile("a.eml", Buffer.from(await r.files[1].arrayBuffer()), "auto")).parts[0].text, "From: Ann Li <ann@example.com>\nTo: Bo; Çem\nSent: 2026-02-04 04:30\nSubject: Policy approved – Zoë\nAttachments: Prüfung (2).txt\n\nI approve the policy.\nAnn");
});
test("damaged files are refused plainly and never go round in circles", () => {
  const good = disk(email({ "__attach_version1.0_#00000000": attach("a.bin", Buffer.alloc(9000, 7)) }));
  let seed = 5, read = 0, refused = 0;
  const r = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const started = Date.now();
  for (let i = 0; i < 3000; i++) {
    const b = Buffer.from(i % 5 ? good : good.subarray(0, r(good.length)));
    for (let k = 0; k <= r(6) && b.length > 8; k++) { const at = 8 + r(b.length - 8); if (r(2)) b[at] = r(256); else if (at + 4 <= b.length) b.writeUInt32LE(r(40), at); }
    try { readOutlook(b).files.forEach((f) => f.read()); read++; } catch (e) { assert.ok(e instanceof Refused, `${i}: ${e}`); refused++; }
  }
  assert.ok(read > 100 && refused > 100, `${read} read, ${refused} refused`); assert.ok(Date.now() - started < 30_000);
  assert.throws(() => openDisk(Buffer.from("not a disk")), Refused);
});
