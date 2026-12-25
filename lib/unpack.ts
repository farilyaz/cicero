/** Turns what a person drops on the page, such as a folder or a ZIP file, into single files. Runs in the browser. */

import { readEmail } from "./email.ts";
import { readOutlook } from "./outlook.ts";
import { stem } from "./editions.ts";

export const accepted = ["pdf", "docx", "xlsx", "xlsm", "csv", "tsv", "txt", "md", "pptx", "eml", "msg", "html", "htm", "png", "jpg", "jpeg", "webp"];
/** Types with a message of their own, which says what to save the file as. */
const explained = ["doc", "xls", "ppt"];
const MOST = 300, LARGEST = 30 * 1024 * 1024, TOTAL = 500 * 1024 * 1024;

type Found = { path: string; size: number; read: () => Promise<Blob>; /** Came with an email. */ attached?: boolean };
export type Unpacked = { files: File[]; /** Files left out, in words for the person. */ problems: string[] };

const base = (path: string) => path.split("/").pop()!;
const ext = (path: string) => (base(path).includes(".") ? base(path).split(".").pop()!.toLowerCase() : "");
/** Files that Windows, macOS and Office leave behind. Nobody means to send them. */
const litter = (path: string) => path.split("/").some((p) => p.startsWith(".") || p.startsWith("~$") || p === "__MACOSX") || /^(thumbs\.db|desktop\.ini|smime\.p7s|winmail\.dat)$/i.test(base(path));
const some = (names: string[]) => `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`;

async function open(zip: Blob, at: string, depth: number, problems: string[]): Promise<Found[]> {
  const { default: JSZip } = await import("jszip");
  let z;
  try { z = await JSZip.loadAsync(await zip.arrayBuffer()); } catch (e) {
    problems.push(`${base(at)}: ${/encrypt/i.test(String(e)) ? "This ZIP file has a password. Unpack it, then upload the files." : "This ZIP file is damaged."}`);
    return [];
  }
  const inside = Object.values(z.files).filter((f) => !f.dir).map((f): Found => ({
    path: `${at.replace(/\.zip$/i, "")}/${f.name.replace(/\\/g, "/")}`,
    // The size is checked before unpacking, since a small ZIP can hold a huge file.
    size: (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0, read: () => f.async("blob"),
  }));
  return spread(inside, depth + 1, problems);
}

/** An email often only says "approved", while the file attached to it is what was approved. */
async function attachments(f: Found): Promise<Found[]> {
  try {
    return (ext(f.path) === "msg" ? readOutlook : readEmail)(new Uint8Array(await (await f.read()).arrayBuffer())).files.map(({ name, read }) => {
      const bytes = read();
      return { path: `${f.path.replace(/\.(eml|msg)$/i, "")}/${name.replace(/[\\/]/g, "-").replace(/^[.\s-]+/, "") || "file"}`, size: bytes.length, read: async () => new Blob([bytes]), attached: true };
    });
  } catch { return []; } // the server says what is wrong with the email itself
}

async function spread(found: Found[], depth: number, problems: string[]): Promise<Found[]> {
  const out: Found[] = [];
  for (const f of found) {
    if (litter(f.path)) continue;
    if (ext(f.path) === "eml" || ext(f.path) === "msg") {
      out.push(f);
      if (f.size <= LARGEST && depth <= 2) out.push(...await spread(await attachments(f), depth + 1, problems));
      continue;
    }
    if (ext(f.path) !== "zip") { out.push(f); continue; }
    if (depth > 2 || f.size > TOTAL) { problems.push(`${base(f.path)}: Unpack this ZIP file first, then upload the files.`); continue; }
    out.push(...await open(await f.read(), f.path, depth, problems));
  }
  return out;
}

export async function unpack(found: Found[]): Promise<Unpacked> {
  const problems: string[] = [], all = await spread(found, 0, problems), files: File[] = [];
  const readable = all.filter((f) => accepted.includes(ext(f.path)) || explained.includes(ext(f.path))), other = all.filter((f) => !readable.includes(f));
  if (other.length) problems.push(`Cicero can’t read ${other.length === 1 ? "this type of file" : "these types of file"}, so ${other.length === 1 ? "it was" : "they were"} left out: ${some(other.map((f) => base(f.path)))}.`);
  if (readable.length > MOST) return { files: [], problems: [...problems, `That is ${readable.length} files. Upload at most ${MOST} at a time.`] };
  if (readable.reduce((n, f) => n + f.size, 0) > TOTAL) return { files: [], problems: [...problems, "Those files are larger than 500 MB together. Upload them in smaller groups."] };
  if (!readable.length && !problems.length) problems.push("No files were found in there.");
  // "Agreement v1" and "Agreement v2" in two folders may be with two suppliers, so a version number does not make a name its own.
  const key = (path: string) => stem(base(path)) || base(path).toLowerCase(), folderOf = (path: string) => path.split("/").slice(0, -1).join("/"), seen = new Map<string, Set<string>>();
  for (const f of readable) if (!f.attached) seen.set(key(f.path), (seen.get(key(f.path)) ?? new Set()).add(folderOf(f.path)));
  /** The same file often travels with every reply, and may be here in its own right. */
  const sizes = new Map<number, Uint8Array[]>();
  const twice = async (b: Blob) => {
    const bytes = new Uint8Array(await b.arrayBuffer()), others = sizes.get(b.size) ?? [], same = others.some((o) => o.every((x, i) => x === bytes[i]));
    if (!same) sizes.set(b.size, [...others, bytes]);
    return same;
  };
  const mailed = new Set(readable.filter((f) => f.attached).map((f) => f.size));
  for (const f of [...readable.filter((x) => !x.attached), ...readable.filter((x) => x.attached)]) {
    if (f.size > LARGEST) { problems.push(`${base(f.path)}: Files must be smaller than 30 MB.`); continue; }
    // Two folders can each hold a "Report.pdf". The folder's name tells them apart.
    const folder = f.path.split("/").slice(-2, -1)[0], shared = f.attached ? readable.some((x) => x !== f && base(x.path).toLowerCase() === base(f.path).toLowerCase()) : seen.get(key(f.path))!.size > 1, name = shared && folder ? `${folder} - ${base(f.path)}` : base(f.path);
    try { const body = await f.read(); if (mailed.has(body.size) && (await twice(body)) && f.attached) continue; files.push(new File([body], name)); } catch { problems.push(`${base(f.path)}: This file could not be unpacked.`); }
  }
  return { files, problems };
}

export const fromFiles = (files: File[]): Found[] => files.map((f) => ({ path: f.webkitRelativePath || f.name, size: f.size, read: async () => f }));

/** Must be called while the drop is being handled. After that the browser forgets what was dropped. */
export function fromDrop(data: DataTransfer): Promise<Found[]> {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter((e) => e != null), plain = [...data.files];
  if (!entries.some((e) => e.isDirectory)) return Promise.resolve(fromFiles(plain));
  const walk = async (e: FileSystemEntry): Promise<Found[]> => {
    if (e.isFile) { const f = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)); return [{ path: e.fullPath.replace(/^\//, ""), size: f.size, read: async () => f }]; }
    const reader = (e as FileSystemDirectoryEntry).createReader(), out: Found[] = [];
    // A folder is handed over in batches, and the last one is empty.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) return out;
      for (const b of batch) out.push(...await walk(b));
    }
  };
  return Promise.all(entries.map(walk)).then((all) => all.flat());
}
