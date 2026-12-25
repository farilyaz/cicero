import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { readEmail } from "../lib/email.ts";
import { lettersOf } from "../lib/letters.ts";
import { parseFile } from "../lib/parse-files.ts";
import { fromFiles, unpack } from "../lib/unpack.ts";

const zip = async (files: Record<string, string | Uint8Array>) => { const z = new JSZip(); for (const [k, v] of Object.entries(files)) z.file(k, v); return z.generateAsync({ type: "uint8array" }); };
const drop = (name: string, body: string | Uint8Array) => fromFiles([new File([body as BlobPart], name)]);
const all = async (name: string, body: string) => (await parseFile(name, Buffer.from(body), "auto")).parts.map((p) => p.text).join("\n");

test("a ZIP file becomes its files, and what the system left behind is dropped", async () => {
  const inner = await zip({ "deep/Log.csv": "a,b\n1,2" });
  const r = await unpack(drop("Evidence.zip", await zip({ "2025/Policy.md": "old", "2026/Policy.md": "new", "__MACOSX/2026/._Policy.md": "x", ".DS_Store": "x", "2026/~$Plan.docx": "x", "Thumbs.db": "x", "clip.mp4": "x", "more.zip": inner, "old.doc": "x" })));
  assert.deepEqual(r.files.map((f) => f.name).sort(), ["2025 - Policy.md", "2026 - Policy.md", "Log.csv", "old.doc"]);
  assert.equal(await r.files.find((f) => f.name === "2026 - Policy.md")!.text(), "new");
  assert.deepEqual(r.problems, ["Cicero can’t read this type of file, so it was left out: clip.mp4."]);
});
test("ZIP files that cannot be opened say why", async () => {
  assert.match((await unpack(drop("x.zip", "not a zip"))).problems[0], /x\.zip: This ZIP file is damaged/);
  let z = await zip({ "a.md": "x" });
  for (let i = 0; i < 4; i++) z = await zip({ "in.zip": z });
  const deep = await unpack(drop("x.zip", z));
  assert.equal(deep.files.length, 0); assert.match(deep.problems[0], /Unpack this ZIP file first/);
  assert.match((await unpack(drop("x.zip", await zip({ ".DS_Store": "x" })))).problems[0], /No files were found/);
  assert.match((await unpack(drop("x.zip", await zip(Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`${i}.md`, "x"])))))).problems[0], /301 files/);
});
test("one huge file inside a small ZIP is never unpacked", async () => {
  const z = new JSZip(); z.file("big.txt", new Uint8Array(31 * 1024 * 1024)); z.file("ok.txt", "fine");
  const r = await unpack(drop("x.zip", await z.generateAsync({ type: "uint8array", compression: "DEFLATE" })));
  assert.deepEqual(r.files.map((f) => f.name), ["ok.txt"]); assert.match(r.problems[0], /big\.txt: Files must be smaller/);
});

const mail = `From: =?utf-8?Q?Zo=C3=AB_M=C3=BCller?= <z@example.com>\r\nTo: Ann <a@example.com>\r\nDate: Tue, 3 Feb 2026 23:30:00 -0500\r\nSubject: Access review\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="b1"\r\n\r\n--b1\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nI approve the review =\r\nof Q1.\r\n--b1\r\nContent-Type: application/pdf; name="Q1.pdf"\r\nContent-Disposition: attachment; filename="Q1.pdf"\r\n\r\nxx\r\n--b1--\r\n`;
test("an email keeps who, when and what, and its attachments are named", async () => {
  const p = await parseFile("a.eml", Buffer.from(mail), "auto");
  assert.equal(p.parts[0].text, "From: Zoë Müller <z@example.com>\nTo: Ann <a@example.com>\nSent: 2026-02-03 23:30\nSubject: Access review\nAttachments: Q1.pdf\n\nI approve the review of Q1.");
  assert.equal(p.note, "", "the page uploads the attachment by itself");
  assert.match((await parseFile("a.eml", Buffer.from(mail.replaceAll("Q1.pdf", "call.mp4")), "auto")).note!, /came with a file that Cicero can’t read: call\.mp4/);
  assert.throws(() => readEmail(Buffer.from("just some words")), /damaged/);
  await assert.rejects(parseFile("a.msg", Buffer.from("x"), "auto"), /damaged/);
});
test("a web page is read as a person sees it", async () => {
  const p = await parseFile("r.html", Buffer.from(`<!DOCTYPE html><html><head><title>T</title><style>p{color:red}</style></head><BODY><script>var a="<p>no</p>"</script><!-- secret --><h1>Access&nbsp;review</h1><div>Done by\n   Ann</div><div>Bo&rsquo;s team</div>
    <TABLE><thead><tr><TH>Name<th>Role<th>Reviewed<tbody><tr><td>Ann<td>Engineer<td>2026-01-05<tr><td>Bo<td>Analyst<td><tr><td>Cy<td>Manager<td>2026-02-05</table><p>End</p></body></html>`), "auto");
  const text = p.parts.map((x) => x.text).join("\n");
  assert.match(text, /^Access review\n+Done by Ann\n+Bo’s team/);
  assert.doesNotMatch(text, /secret|no<|color|var a/);
  assert.match(text, /Bo \| Analyst \| \(blank\)/);
  assert.match(text, /3 records/); assert.match(text, /End/);
});
test("a page in an older character set, and a file with tabs", async () => {
  const page = Buffer.concat([Buffer.from('<html><head><meta charset="iso-8859-2"></head><body><p>Pawe'), Buffer.from([0xb3]), Buffer.from("</p></body></html>")]);
  assert.equal((await parseFile("a.htm", page, "auto")).parts[0].text, "Paweł");
  assert.match(await all("a.tsv", "Name\tRole\tSite\nAnn\tEngineer\tLeeds, UK\nBo\tAnalyst\tYork\n"), /Ann \| Engineer \| Leeds, UK/);
});
test("versions of one name in two folders keep their folder's name", async () => {
  const { files } = await unpack(await drop("in.zip", await zip({ "Acme/Agreement v1.txt": "a", "Beta/Agreement v2.txt": "b", "Policies/Access v1.txt": "c", "Policies/Access v2.txt": "d" })));
  assert.deepEqual(files.map((f) => f.name).sort(), ["Access v1.txt", "Access v2.txt", "Acme - Agreement v1.txt", "Beta - Agreement v2.txt"]);
});

const every = Uint8Array.from({ length: 256 }, (_, i) => i), b64 = (b: Uint8Array | string) => Buffer.from(b).toString("base64").replace(/.{76}/g, "$&\r\n");
type Attached = { name: string; body: Uint8Array | string; type?: string; more?: string };
const letter = (subject: string, files: Attached[], html = "") => `From: a@example.com\r\nSubject: ${subject}\r\nContent-Type: multipart/mixed; boundary="b"\r\n\r\n--b\r\nContent-Type: text/${html ? "html" : "plain"}\r\n\r\n${html || "Approved."}\r\n${files.map((f) => `--b\r\nContent-Type: ${f.type ?? "application/octet-stream"}\r\n${f.type === "message/rfc822" ? `\r\n${f.body}` : `Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${f.name}"\r\n${f.more ?? ""}\r\n${b64(f.body)}`}\r\n`).join("")}--b--\r\n`;
test("files attached to an email are read too, down to the last byte", async () => {
  const r = await unpack(drop("Approval.eml", letter("Approval", [{ name: "Policy.pdf", body: every }, { name: "../../evil.txt", body: "x" }, { name: "clip.mp4", body: "x" }, { name: "smime.p7s", body: "x" }])));
  assert.deepEqual(r.files.map((f) => f.name), ["Approval.eml", "Policy.pdf", "evil.txt"]);
  assert.deepEqual(new Uint8Array(await r.files[1].arrayBuffer()), every);
  assert.deepEqual(r.problems, ["Cicero can’t read this type of file, so it was left out: clip.mp4."]);
});
test("a file that travels with every reply is kept once", async () => {
  const policy = { name: "Policy.pdf", body: every };
  const r = await unpack(drop("mail.zip", await zip({ "one.eml": letter("One", [policy]), "two.eml": letter("Two", [policy, { name: "Log.csv", body: "a,b" }]), "Our policy.pdf": every })));
  assert.deepEqual(r.files.map((f) => f.name).sort(), ["Log.csv", "Our policy.pdf", "one.eml", "two.eml"]);
  const two = await unpack(drop("mail.zip", await zip({ "one.eml": letter("One", [policy]), "two.eml": letter("Two", [{ name: "Policy.pdf", body: "another" }]) })));
  assert.deepEqual(two.files.map((f) => f.name).sort(), ["one - Policy.pdf", "one.eml", "two - Policy.pdf", "two.eml"]);
});
test("a forwarded email and a ZIP file in an email are opened, but not without end", async () => {
  const inner = letter("Old thread", [{ name: "Record.txt", body: "kept" }]).replaceAll("--b", "--c").replace('"b"', '"c"');
  const r = await unpack(drop("fw.eml", letter("Fw", [{ name: "", type: "message/rfc822", body: inner }, { name: "logs.zip", body: await zip({ "Log.txt": "log" }) }])));
  assert.deepEqual(r.files.map((f) => f.name).sort(), ["Log.txt", "Old thread.eml", "Record.txt", "fw.eml"]);
  let deep = letter("0", [{ name: "end.txt", body: "x" }]);
  for (let i = 1; i < 9; i++) deep = letter(`${i}`, [{ name: `${i}.eml`, body: deep }]);
  assert.ok((await unpack(drop("deep.eml", deep))).files.length < 6);
  assert.deepEqual((await unpack(drop("bad.eml", "no headings here"))).files.map((f) => f.name), ["bad.eml"]);
});
test("logos in a signature are not taken for evidence", async () => {
  const logo = { name: "image001.png", body: every, type: "image/png", more: "Content-ID: <image001.png@01>\r\n" };
  const r = await unpack(drop("a.eml", letter("Hi", [logo, { ...logo, name: "screenshot.png", more: "Content-ID: <other@01>\r\n" }], '<p>Hi</p><img src="cid:image001.png@01">')));
  assert.deepEqual(r.files.map((f) => f.name), ["a.eml", "screenshot.png"]);
});
test("letters from older versions of Windows are not lost", async () => {
  const bytes = Buffer.concat([Buffer.from("Name,Fee\nO"), Buffer.from([0x92]), Buffer.from("Neil,"), Buffer.from([0x80]), Buffer.from("200 "), Buffer.from([0x96]), Buffer.from(" J"), Buffer.from([0xfc]), Buffer.from("rgen\n")]);
  assert.match((await parseFile("fees.csv", bytes, "auto")).parts.map((p) => p.text).join("\n"), /O’Neil \| €200 – Jürgen/);
  assert.match((await parseFile("a.html", Buffer.concat([Buffer.from('<meta charset="iso-8859-1"><p>It'), Buffer.from([0x92]), Buffer.from("s signed</p>")]), "auto")).parts[0].text, /It’s signed/);
  assert.deepEqual(["windows-1250", "windows-1251", "windows-1253", "windows-1254", "windows-1257"].map((c) => lettersOf(Uint8Array.of(0x80, 0x93), c)), ["€“", "Ђ“", "€“", "€“", "€“"]);
});
