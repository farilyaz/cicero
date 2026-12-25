/** Reads a saved email (.eml): who wrote to whom and when, and what it says. */
import { DAMAGED, Refused } from "./safe.ts";

export type Email = { from: string; to: string; cc: string; date: string; subject: string; text: string; html: string; attachments: string[] };
type Part = { type: string; params: Record<string, string>; headers: Map<string, string>; body: string };

const decoder = (charset = "utf-8") => { try { return new TextDecoder(charset); } catch { return new TextDecoder("windows-1252"); } };
const say = (bytes: Buffer, charset?: string) => {
  // Plenty of programs name the wrong character set, or none.
  if (!charset || /^(utf-?8|us-ascii)$/i.test(charset)) { try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); } }
  return decoder(charset).decode(bytes);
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
const unquote = (s: string) => Buffer.from(trimLines(s).replace(/=\r?\n/g, "").replace(/=([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1");

/** Words such as =?utf-8?Q?R=C3=A9sum=C3=A9?= in a heading. */
const words = (s: string) => {
  const joined = s.replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, "$1");
  // One letter can be spread over two neighbouring words, so those are decoded together.
  const done = joined.replace(/(?:=\?[^?]+\?[bq]\?[^?]*\?=)+/gi, (run) => {
    const all = [...run.matchAll(/=\?([^?*]+)[^?]*\?([bq])\?([^?]*)\?=/gi)].map((m) => ({ set: m[1], bytes: m[2].toLowerCase() === "b" ? Buffer.from(m[3], "base64") : unquote(m[3].replace(/_/g, " ").replace(/ /g, "=20")) }));
    return all.every((w) => w.set.toLowerCase() === all[0].set.toLowerCase()) ? say(Buffer.concat(all.map((w) => w.bytes)), all[0].set) : all.map((w) => say(w.bytes, w.set)).join("");
  });
  // Without such marks, letters beyond plain English are nearly always UTF-8.
  return (/[\x80-\xff]/.test(done) && done === joined && !/[^\x00-\xff]/.test(done) ? say(Buffer.from(done, "latin1")) : done).replace(/\s+/g, " ").trim();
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

const bodyOf = (p: Part) => {
  const how = (p.headers.get("content-transfer-encoding") ?? "").trim().toLowerCase();
  return say(how === "base64" ? Buffer.from(p.body, "base64") : how === "quoted-printable" ? unquote(p.body) : Buffer.from(p.body, "latin1"), p.params.charset);
};

export function readEmail(bytes: Buffer): Email {
  // One character for each byte, so nothing is lost before each part's own character set is known.
  const root = partOf(bytes.toString("latin1").replace(/^\s*From [^\n]*\n/, "").replace(/^\s+/, "")), h = (k: string) => words(root.headers.get(k) ?? "");
  if (!root.headers.has("from") && !root.headers.has("subject")) throw new Refused(DAMAGED);
  const out: Email = { from: h("from"), to: h("to"), cc: h("cc"), date: h("date"), subject: h("subject"), text: "", html: "", attachments: [] };
  const at = new Date(out.date);
  if (out.date && !Number.isNaN(+at)) {
    // The day as the sender saw it, not as it was in London.
    const zone = /([+-])(\d\d)(\d\d)\b/.exec(out.date), shift = zone ? (zone[1] === "-" ? -1 : 1) * (+zone[2] * 60 + +zone[3]) : 0;
    out.date = new Date(+at + shift * 60_000).toISOString().slice(0, 16).replace("T", " ");
  }
  const walk = (p: Part, depth: number) => {
    const name = words(p.params.filename ?? p.params.name ?? ""), attached = /^\s*attachment/i.test(p.headers.get("content-disposition") ?? "");
    if (p.type.startsWith("multipart/") && p.params.boundary && depth < 20) {
      const mark = `--${p.params.boundary}`, pieces = `\n${p.body}`.split(/\r?\n(?=--)/).reduce<string[]>((all, s) => { if (s.startsWith(mark) || s.startsWith(`\n${mark}`)) all.push(s); else if (all.length) all[all.length - 1] += `\n${s}`; return all; }, []);
      for (const s of pieces) { const rest = s.replace(/^\n/, "").slice(mark.length); if (!rest.startsWith("--")) walk(partOf(rest.replace(/^[ \t]*\r?\n/, "")), depth + 1); }
    } else if (p.type === "message/rfc822") {
      const inner = partOf(p.body); out.attachments.push(name || words(inner.headers.get("subject") ?? "") || "an email");
    } else if (attached || (name && !p.type.startsWith("text/"))) {
      // Logos in a signature are pictures inside the message, not something that was sent along.
      if (attached || !p.headers.has("content-id")) out.attachments.push(name || "a file without a name");
    } else if (p.type === "text/plain") out.text += (out.text ? "\n\n" : "") + bodyOf(p).trim();
    else if (p.type === "text/html") out.html += bodyOf(p);
  };
  walk(root, 0);
  return out;
}
