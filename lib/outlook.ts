/** Reads an email saved from Outlook (.msg). Such a file is a small disk of its own, with folders and streams. Runs on the server and in the browser. */
import { say, senderTime, toEml, type Email } from "./email.ts";
import { DAMAGED, Refused } from "./safe.ts";

type Bytes = Uint8Array<ArrayBuffer>;
export type Folder = { streams: Map<string, () => Bytes>; folders: Map<string, Folder> };
const END = 0xfffffff0, damaged = () => new Refused(DAMAGED);

/** Opens the disk. Every chain is followed at most once round, since a damaged one can point back at itself. */
export function openDisk(raw: Uint8Array): Folder {
  const data = new Uint8Array(raw), view = new DataView(data.buffer), sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (data.length < 512 || sig.some((b, i) => data[i] !== b)) throw damaged();
  const big = 1 << view.getUint16(30, true), small = 1 << view.getUint16(32, true), cutoff = view.getUint32(56, true);
  if ((big !== 512 && big !== 4096) || small !== 64) throw damaged();
  const sector = (n: number): Bytes => { const at = (n + 1) * big; if (at >= data.length) throw damaged(); return data.subarray(at, at + big) as Bytes; };
  const numbers = (b: Uint8Array) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return Array.from({ length: b.length >> 2 }, (_, i) => v.getUint32(i * 4, true)); };
  const most = Math.ceil(data.length / big);
  // The list of the sectors that hold the table which says, for each sector, which one comes next.
  const where = numbers(data.subarray(76, 512));
  for (let n = view.getUint32(68, true), i = 0; n < END; i++) { if (i > most) throw damaged(); const list = numbers(sector(n)); n = list.pop()!; where.push(...list); }
  const next: number[] = [];
  for (const n of where.filter((x) => x < END).slice(0, most)) for (const x of numbers(sector(n))) next.push(x);
  const join = (parts: Uint8Array[], size: number): Bytes => {
    const out = new Uint8Array(Math.min(size, parts.reduce((n, p) => n + p.length, 0)));
    let at = 0;
    for (const p of parts) { if (at >= out.length) break; out.set(p.subarray(0, out.length - at), at); at += p.length; }
    return out;
  };
  const chain = (first: number, table: number[], piece: (n: number) => Uint8Array, size = Infinity): Bytes => {
    const parts: Uint8Array[] = [];
    let got = 0;
    for (let n = first; n < END && got < size; n = table[n] ?? END) { if (parts.length > table.length) throw damaged(); const p = piece(n); parts.push(p); got += p.length; }
    return join(parts, size);
  };
  const list = chain(view.getUint32(48, true), next, sector), entry = new DataView(list.buffer), count = Math.min(list.length >> 7, 100_000);
  if (!count) throw damaged();
  const at = (i: number) => ({
    name: new TextDecoder("utf-16le").decode(list.subarray(i * 128, i * 128 + Math.min(62, Math.max(0, entry.getUint16(i * 128 + 64, true) - 2)))), type: list[i * 128 + 66],
    left: entry.getUint32(i * 128 + 68, true), right: entry.getUint32(i * 128 + 72, true), child: entry.getUint32(i * 128 + 76, true), start: entry.getUint32(i * 128 + 116, true), size: entry.getUint32(i * 128 + 120, true),
  });
  const root = at(0), smallNext = numbers(chain(view.getUint32(60, true), next, sector));
  let store: Bytes | null = null;
  const smallPiece = (n: number) => { store ??= chain(root.start, next, sector, root.size); if (n * small >= store.length) throw damaged(); return store.subarray(n * small, (n + 1) * small); };
  const seen = new Set<number>([0]);
  const open = (first: number): Folder => {
    const out: Folder = { streams: new Map(), folders: new Map() }, todo = [first];
    while (todo.length) {
      const i = todo.pop()!;
      if (i >= count || seen.has(i)) continue;
      seen.add(i);
      const e = at(i);
      todo.push(e.left, e.right);
      if (e.type === 1) out.folders.set(e.name, seen.size > 20_000 ? { streams: new Map(), folders: new Map() } : open(e.child));
      else if (e.type === 2) out.streams.set(e.name, () => (e.size < cutoff ? chain(e.start, smallNext, smallPiece, e.size) : chain(e.start, next, sector, e.size)));
    }
    return out;
  };
  try { return open(root.child); } catch (e) { if (e instanceof RangeError) throw damaged(); throw e; }
}

const asian: Record<number, string> = { 932: "shift_jis", 936: "gbk", 949: "euc-kr", 950: "big5", 20127: "us-ascii", 65001: "utf-8" };
const charset = (page: number) => asian[page] ?? (page >= 28591 && page <= 28606 ? `iso-8859-${page - 28590}` : page === 874 || (page >= 1250 && page <= 1258) ? `windows-${page}` : undefined);

/** Outlook numbers the things it knows about an email. `head` is the size of what comes before the short values. */
function reader(f: Folder, head: number, page = 0) {
  const short = new Map<string, DataView>(), raw = f.streams.get("__properties_version1.0")?.();
  if (raw) for (let i = head; i + 16 <= raw.length; i += 16) { const v = new DataView(raw.buffer, i, 16); short.set((v.getUint32(0, true)).toString(16).padStart(8, "0"), v); }
  const bytes = (id: string) => f.streams.get(`__substg1.0_${id}0102`)?.(), number = (id: string) => short.get(`${id}0003`)?.getUint32(8, true) ?? 0;
  const pages = page || number("3ffd") || number("3fde");
  return {
    page: pages, bytes, number, flag: (id: string) => !!((short.get(`${id}000b`)?.getUint16(8, true)) ?? 0),
    text: (id: string) => {
      const wide = f.streams.get(`__substg1.0_${id}001F`)?.(), narrow = wide ? undefined : f.streams.get(`__substg1.0_${id}001E`)?.();
      return (wide ? new TextDecoder("utf-16le").decode(wide) : narrow ? say(narrow, charset(pages)) : "").replace(/\0+$/, "");
    },
    // Counted in steps of a ten-millionth of a second since 1601.
    time: (id: string) => { const v = short.get(`${id}0040`), ms = v ? (v.getUint32(12, true) * 4294967296 + v.getUint32(8, true)) / 10_000 - 11_644_473_600_000 : 0; return ms > 0 && ms < 4e12 ? new Date(ms) : null; },
  };
}

function message(f: Folder, head: number, depth: number): Email & { sent: string } {
  const p = reader(f, head), headers = p.text("007D"), line = (s: string) => s.replace(/\s+/g, " ").trim();
  const address = [p.text("5D01"), p.text("0C1F"), p.text("0065")].find((a) => a.includes("@")) ?? "", name = line(p.text("0C1A") || p.text("0042"));
  const at = p.time("0039") ?? p.time("0E06"), sent = /^date:\s*(.+)$/im.exec(headers)?.[1].trim() ?? (at ? at.toUTCString().replace("GMT", "+0000") : "");
  const web = p.bytes("1013"), html = web ? say(web, charset(p.number("3fde") || p.page)) : p.text("1013");
  const out = {
    from: address && !name.includes(address) ? `${name} <${address}>`.trim() : name, to: line(p.text("0E04")), cc: line(p.text("0E03")), sent,
    date: headers && /^date:/im.test(headers) ? senderTime(sent) : at ? `${at.toISOString().slice(0, 16).replace("T", " ")} UTC` : "",
    subject: line(p.text("0037")), text: p.text("1000").replace(/\r\n?/g, "\n").trim(), html, attachments: [], files: [], missing: [],
  } as Email & { sent: string };
  out.wordless = !out.text && !html && f.streams.has("__substg1.0_10090102");
  if (!out.from && !out.subject && !out.text && !html) throw damaged();
  for (const [key, a] of f.folders) {
    if (!key.startsWith("__attach_version1.0_")) continue;
    const q = reader(a, 8, p.page), inner = a.folders.get("__substg1.0_3701000D"), cid = q.text("3712").replace(/[<>\s]/g, "");
    if (q.flag("7ffe") || (cid && html.includes(`cid:${cid}`))) continue; // logos and other pictures inside the message
    let name = line(q.text("3707") || q.text("3704") || q.text("3001")) || "a file without a name";
    if (inner?.streams.has("__properties_version1.0") && depth < 4) {
      name = name.replace(/(?:\.(?:msg|eml))?$/i, ".eml");
      out.files.push({ name, read: () => { const m = message(inner, 24, depth + 1); return toEml(m, m.sent); } });
    } else {
      const read = a.streams.get("__substg1.0_37010102");
      if (read) out.files.push({ name, read }); else out.missing.push(name);
    }
    out.attachments.push(name);
  }
  return out;
}

export const readOutlook = (bytes: Uint8Array): Email => message(openDisk(bytes), 32, 0);
