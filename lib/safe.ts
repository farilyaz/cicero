/**
 * Checks made before a file is searched for its contents. Anyone can upload anything, and a search for "<a>…</a>" in a file
 * that never closes its tags takes hours. These checks read the file once, so they take no longer for a hostile file.
 */
import type JSZip from "jszip";

/** A reason written for the person who uploaded the file. Anything else that goes wrong comes from a library, in its own terms. */
export class Refused extends Error {}
export const DAMAGED = "This file is damaged or isn’t really the type its name says.";
const UNPACKED = 80_000_000;

/** Refuses a small file that unpacks into a huge one. Pictures are never unpacked, so they don't count. */
export function checkSize(zip: JSZip) {
  let total = 0;
  for (const f of Object.values(zip.files)) if (/\.(xml|rels|vml)$/i.test(f.name)) total += (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
  if (total > UNPACKED) throw new Refused("This file holds more than Cicero can read. Split it into smaller files.");
}

/** Where a tag ends. An attribute may hold ">", but never "<". */
function endOf(xml: string, at: number): number {
  for (let i = at + 1, quote = ""; i < xml.length; i++) {
    const c = xml[i];
    if (c === "<") return -1;
    if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c; else if (c === ">") return i;
  }
  return -1;
}

/** Returns the XML if every tag is closed in the right order, and refuses it otherwise. Office would not open such a file either. */
export function sound(xml: string): string {
  const open: string[] = [];
  for (let at = xml.indexOf("<"); at >= 0; ) {
    const skip = xml.startsWith("<!--", at) ? "-->" : xml.startsWith("<![CDATA[", at) ? "]]>" : xml.startsWith("<?", at) ? "?>" : ">", end = skip === ">" ? endOf(xml, at) : xml.indexOf(skip, at + 1);
    if (end < 0) throw new Refused(DAMAGED);
    if (skip === ">" && xml[at + 1] !== "!") {
      if (xml[at + 1] === "/") { if (open.pop() !== xml.slice(at + 2, end).trimEnd()) throw new Refused(DAMAGED); }
      else if (xml[end - 1] !== "/") { let to = at + 1; while (to < end && !/\s/.test(xml[to])) to++; open.push(xml.slice(at + 1, to)); }
    }
    at = xml.indexOf("<", end);
  }
  if (open.length) throw new Refused(DAMAGED);
  return xml;
}
