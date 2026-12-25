/** Reads a saved email (.eml): who wrote to whom and when, what it says and what came with it. Runs on the server and in the browser. */
import { lettersOf } from "./letters.ts";
import { DAMAGED, Refused } from "./safe.ts";

export type Email = { from: string; to: string; cc: string; date: string; subject: string; text: string; html: string; attachments: string[]; /** The same attachments, unpacked only when read. */ files: { name: string; read: () => Uint8Array<ArrayBuffer> }[]; /** Attachments that are only named, such as a link to a shared folder. */ missing: string[]; /** The words are there, but in a form that is not read. */ wordless?: boolean };
type Part = { type: string; params: Record<string, string>; headers: Map<string, string>; body: string };

/** One character for each byte, and back. */
const chars = (b: Uint8Array) => { let out = ""; for (let i = 0; i < b.length; i += 8192) out += String.fromCharCode(...b.subarray(i, i + 8192)); return out; };
const bytesOf = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const from64 = (s: string) => { const clean = s.replace(/[^A-Za-z\d+/]/g, ""); return bytesOf(atob(clean.length % 4 === 1 ? clean.slice(0, -1) : clean)); };
const join = (all: Uint8Array[]) => { const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of all) { out.set(b, at); at += b.length; } return out; };

export const say = (bytes: Uint8Array, charset?: string) => {
  // Plenty of programs name the wrong character set, or none.
  if (!charset || /^(utf-?8|us-ascii)$/i.test(charset)) { try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return lettersOf(bytes); } }
  try { return lettersOf(bytes, charset); } catch { return lettersOf(bytes); }
};
/** Spaces at the end of a line are not part of the message. */
const trimLines = (s: string) => s.split("\n").map((l) => { let end = l.endsWith("\r") ? l.length - 1 : l.length; while (end && (l[end - 1] === " " || l[end - 1] === "\t")) end--; return l.slice(0, end); }).join("\n");
/** The settings behind a heading's value. A name in quotes can hold a semicolon itself. */
function settings(s: string): string[] {
  const out: string[] = [];
  let from = 0, quoted = false;
  for (let i = 0; i < s.length && out.length < 50; i++) if (s[i] === '"') quoted = !quoted; else if (s[i] === ";" && !quoted) { out.push(s.slice(from, i)); from = i + 1; }
  return [...out, s.slice(from)];
}
const unquote = (s: string) => bytesOf(trimLines(s).replace(/=\r?\n/g, "").replace(/=([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))));

/** Words such as =?utf-8?Q?R=C3=A9sum=C3=A9?= in a heading. */
const words = (s: string) => {
  const joined = s.replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, "$1");
  // One letter can be spread over two neighbouring words, so those are decoded together.
  const done = joined.replace(/(?:=\?[^?]+\?[bq]\?[^?]*\?=)+/gi, (run) => {
    const all = [...run.matchAll(/=\?([^?*]+)[^?]*\?([bq])\?([^?]*)\?=/gi)].map((m) => ({ set: m[1], bytes: m[2].toLowerCase() === "b" ? from64(m[3]) : unquote(m[3].replace(/_/g, " ").replace(/ /g, "=20")) }));
    return all.every((w) => w.set.toLowerCase() === all[0].set.toLowerCase()) ? say(join(all.map((w) => w.bytes)), all[0].set) : all.map((w) => say(w.bytes, w.set)).join("");
  });
  // Without such marks, letters beyond plain English are nearly always UTF-8.
  return (/[\x80-\xff]/.test(done) && done === joined && !/[^\x00-\xff]/.test(done) ? say(bytesOf(done)) : done).replace(/\s+/g, " ").trim();
};

function partOf(raw: string): Part {
  const gap = /\r?\n\r?\n/.exec(raw), top = gap ? raw.slice(0, gap.index) : raw, headers = new Map<string, string>();
  for (const line of top.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) { const m = /^([\w-]+):\s*(.*)$/.exec(line); if (m && !headers.has(m[1].toLowerCase())) headers.set(m[1].toLowerCase(), m[2]); }
  const [type, ...rest] = settings((headers.get("content-type") ?? "text/plain").slice(0, 5000)), params: Record<string, string> = {};
  for (const p of [...rest, ...settings((headers.get("content-disposition") ?? "").slice(0, 5000)).slice(1)]) {
    const m = /^\s*([\w-]+)(\*(?:\d+\*?)?)?\s*=\s*"?([\s\S]*?)"?\s*$/.exec(p);
    if (!m) continue;
    // Long names are cut into numbered pieces, and may name their character set first.
    let v = m[3];
    if (m[2]?.endsWith("*")) { v = v.replace(/^[\w-]*'[^']*'/, ""); try { v = decodeURIComponent(v); } catch { /* kept as written */ } }
    params[m[1].toLowerCase()] = /^\*[1-9]/.test(m[2] ?? "") ? (params[m[1].toLowerCase()] ?? "") + v : v;
  }
  return { type: type.trim().toLowerCase(), params, headers, body: gap ? raw.slice(gap.index + gap[0].length) : "" };
}

const contentOf = (p: Part) => {
  const how = (p.headers.get("content-transfer-encoding") ?? "").trim().toLowerCase();
  return how === "base64" ? from64(p.body) : how === "quoted-printable" ? unquote(p.body) : bytesOf(p.body);
};
const bodyOf = (p: Part) => say(contentOf(p), p.params.charset);

/** The day as the sender saw it, not as it was in London. */
export function senderTime(date: string): string {
  const at = new Date(date), zone = /([+-])(\d\d)(\d\d)\b/.exec(date), shift = zone ? (zone[1] === "-" ? -1 : 1) * (+zone[2] * 60 + +zone[3]) : 0;
  return !date || Number.isNaN(+at) ? date : new Date(+at + shift * 60_000).toISOString().slice(0, 16).replace("T", " ");
}

/** Writes an email out as a file of its own, for one that was found inside another. */
export function toEml(m: Email, sent: string): Uint8Array<ArrayBuffer> {
  const pack = (b: Uint8Array) => btoa(chars(b)).replace(/.{76}/g, "$&\r\n"), utf = (s: string) => new TextEncoder().encode(s), mark = "cicero-part";
  const head = (k: string, v: string) => (v ? `${k}: ${/^[\x20-\x7e]*$/.test(v) ? v : `=?utf-8?B?${btoa(chars(utf(v)))}?=`}\r\n` : "");
  const part = (type: string, body: Uint8Array, more = "") => `--${mark}\r\nContent-Type: ${type}\r\nContent-Transfer-Encoding: base64\r\n${more}\r\n${pack(body)}\r\n`;
  return bytesOf(`From: ${head("", m.from).slice(2) || "\r\n"}${head("To", m.to)}${head("Cc", m.cc)}${head("Date", sent)}${head("Subject", m.subject)}Content-Type: multipart/mixed; boundary="${mark}"\r\n\r\n${m.text ? part("text/plain; charset=utf-8", utf(m.text)) : m.html ? part("text/html; charset=utf-8", utf(m.html)) : ""}${m.files.map((f) => part("application/octet-stream", f.read(), `Content-Disposition: attachment; filename*=utf-8''${encodeURIComponent(f.name.replace(/[\ud800-\udfff]/g, ""))}\r\n`)).join("")}--${mark}--\r\n`);
}

export function readEmail(bytes: Uint8Array): Email {
  // One character for each byte, so nothing is lost before each part's own character set is known.
  const root = partOf(chars(bytes).replace(/^\s*From [^\n]*\n/, "").replace(/^\s+/, "")), h = (k: string) => words(root.headers.get(k) ?? "");
  if (!root.headers.has("from") && !root.headers.has("subject")) throw new Refused(DAMAGED);
  const out: Email = { from: h("from"), to: h("to"), cc: h("cc"), date: h("date"), subject: h("subject"), text: "", html: "", attachments: [], files: [], missing: [] }, found: { name: string; part: Part; cid: string }[] = [];
  out.date = senderTime(out.date);
  const walk = (p: Part, depth: number) => {
    const name = words(p.params.filename ?? p.params.name ?? ""), attached = /^\s*attachment/i.test(p.headers.get("content-disposition") ?? "");
    if (p.type.startsWith("multipart/") && p.params.boundary && depth < 20) {
      const mark = `--${p.params.boundary}`, pieces = `\n${p.body}`.split(/\r?\n(?=--)/).reduce<string[]>((all, s) => { if (s.startsWith(mark) || s.startsWith(`\n${mark}`)) all.push(s); else if (all.length) all[all.length - 1] += `\n${s}`; return all; }, []);
      for (const s of pieces) { const rest = s.replace(/^\n/, "").slice(mark.length); if (!rest.startsWith("--")) walk(partOf(rest.replace(/^[ \t]*\r?\n/, "")), depth + 1); }
    } else if (p.type === "message/rfc822") {
      const inner = partOf(p.body); found.push({ name: (name || words(inner.headers.get("subject") ?? "") || "an email").replace(/(?:\.eml)?$/i, ".eml"), part: p, cid: "" });
    } else if (attached || (name && !p.type.startsWith("text/"))) {
      // Logos in a signature are pictures inside the message, not something that was sent along.
      const cid = p.type.startsWith("image/") ? (p.headers.get("content-id") ?? "").replace(/[<>\s]/g, "") : "";
      if (attached || !p.headers.has("content-id")) found.push({ name: name || "a file without a name", part: p, cid });
    } else if (p.type === "text/plain") out.text += (out.text ? "\n\n" : "") + bodyOf(p).trim();
    else if (p.type === "text/html") out.html += bodyOf(p);
  };
  walk(root, 0);
  for (const { name, part, cid } of found) {
    if (cid && out.html.includes(`cid:${cid}`)) continue; // Outlook sends the logos in a signature as attachments
    out.attachments.push(name); out.files.push({ name, read: () => contentOf(part) });
  }
  return out;
}
