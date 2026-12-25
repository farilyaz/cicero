/**
 * Finds old and new versions of one document. An outdated policy looks just as true as the one in force, so auditors and
 * people must be told. Two monthly records also look alike, though neither replaces the other. That is why a likeness is
 * never enough: the files must say themselves, in their text or name, that they are different versions.
 */
import { COUNTED } from "./tables.ts";

export type Edition = { /** What the document calls itself. */ title: string; version: string; /** The latest date of approval or issue that it states. */ date: string; draft: boolean; /** Companies named at the start. */ parties?: string[]; /** A small sample of its wording. */ sample: number[] };
export type Standing = { kind: "older" | "draft" | "unsure"; /** The version in force, or the likely twin when it is not clear. */ of: string };
type File = { id: string; name: string; kind: string; edition?: Edition };

const SAMPLE = 64;
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

/** The lowest hashes of all runs of four words. Two texts share as many of these as they share wording. */
function sampleOf(text: string): number[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [], all = new Set<number>();
  for (let i = 0; i + 4 <= words.length; i++) all.add(hash(words.slice(i, i + 4).join(" ")));
  return [...all].sort((a, b) => a - b).slice(0, SAMPLE);
}
export function likeness(a: number[], b: number[]): number {
  const both = [...new Set([...a, ...b])].sort((x, y) => x - y).slice(0, Math.min(SAMPLE, Math.max(a.length, b.length))), A = new Set(a), B = new Set(b);
  return both.length < 5 ? 0 : both.filter((h) => A.has(h) && B.has(h)).length / both.length;
}

function datesIn(text: string): string[] {
  const out: string[] = [], add = (y: string, m: number, d: string) => { if (m >= 1 && m <= 12 && +d >= 1 && +d <= 31) out.push(`${y}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`); };
  for (const m of text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)) add(m[1], +m[2], m[3]);
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*\.?,? (\d{4})\b/gi)) add(m[3], months.indexOf(m[2].toLowerCase()) + 1, m[1]);
  for (const m of text.matchAll(/\b([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/gi)) add(m[3], months.indexOf(m[1].toLowerCase()) + 1, m[2]);
  // 03/04/2026 may be March or April, so it is only read when it can mean one thing.
  for (const m of text.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) { if (+m[1] > 12 || m[1] === m[2]) add(m[3], +m[2], m[1]); else if (+m[2] > 12) add(m[3], +m[1], m[2]); }
  return out;
}

/**
 * The newest date in a file, to tell when its records stop. Dates after `by`, the day it was added, are plans and not records.
 * A date that can be read two ways counts as the later one, and a later year standing alone makes the answer unclear, so that no file is called old by mistake.
 */
export function newestDate(name: string, parts: { text: string }[], by: string): string {
  let newest = "", year = 0;
  const last = new Date(Date.parse(by.slice(0, 10)) + 86_400_000).toISOString().slice(0, 10), full = (y: string) => (y.length === 2 ? `20${y}` : y);
  const add = (y: string, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31 || +y < 1990) return;
    const date = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (date <= last && date > newest) newest = date;
  };
  // Only the month is known, so the whole month counts.
  const month = (y: string, m: number) => { if (m >= 1 && m <= 12) { const end = new Date(Date.UTC(+y, m, 0)).getUTCDate(); add(y, m, `${y}-${String(m).padStart(2, "0")}` === last.slice(0, 7) ? Math.min(end, +last.slice(8)) : end); } };
  const named = (s: string) => months.indexOf(s.slice(0, 3).toLowerCase()) + 1;
  const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
  for (const text of [name.replace(/\.\w+$/, "").replace(/_/g, " "), ...parts.map((p) => p.text)]) {
    for (const m of text.matchAll(/(?<!\d)((?:19|20)\d\d)([-/.]?)(\d\d)\2(\d\d)(?!\d)/g)) add(m[1], +m[3], +m[4]);
    for (const m of text.matchAll(/(?<![\d-])((?:19|20)\d\d)[-/](\d\d)(?![\d/-])/g)) month(m[1], +m[2]);
    for (const m of text.matchAll(/(?<![\d./-])(\d{1,2})([/.-])(\d{1,2})\2((?:19|20)?\d\d)(?![\d/-]|\.\d)/g)) {
      // 1.2.24 is more likely the number of a version.
      if (m[2] === "." && m[4].length === 2 && m[1].length + m[3].length < 4) continue;
      add(full(m[4]), +m[3], +m[1]); add(full(m[4]), +m[1], +m[3]);
    }
    for (const m of text.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[\\s-]+(?:of )?${MONTH}\\.?,?[\\s-]+((?:19|20)?\\d\\d)(?![\\d:])`, "gi"))) add(full(m[3]), named(m[2]), +m[1]);
    for (const m of text.matchAll(new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+((?:19|20)\\d\\d)\\b`, "gi"))) add(m[3], named(m[1]), +m[2]);
    for (const m of text.matchAll(new RegExp(`(?<!\\d(?:st|nd|rd|th)?[\\s-]+(?:of )?)\\b${MONTH}(?:\\.?,?[\\s-]+((?:19|20)\\d\\d)|\\.?[-'’](\\d\\d))(?!\\d)`, "gi"))) month(m[2] ?? full(m[3]), named(m[1]));
    // The year of a standard, as in ISO 27001:2022, is no date of the file's own.
    for (const m of text.matchAll(/(?<![\d.,:#$€£])(20\d\d)(?!\d|[.,]\d)/g)) if (+m[1] <= +last.slice(0, 4)) year = Math.max(year, +m[1]);
  }
  return newest && +newest.slice(0, 4) >= year ? newest : "";
}

const MARK = /\b(?:version|ver|rev(?:ision)?|issue)[\s.:_-]*\d+(?:\.\d+)*\b|\bv[\s.]?\d+(?:\.\d+)*\b|\((?:\d{1,2}|copy)\)|\b(?:draft|final|approved|signed|superseded|obsolete|archived?|old|new|latest|current|updated|copy|clean|tracked)\b/gi;
const bare = (s: string) => s.replace(/[_]+/g, " ").replace(/(\d)\.(?=\d)/g, "$1\u0000").replace(/\u0000/g, ".").replace(MARK, " ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const stem = (name: string) => bare(name.replace(/\.\w+$/, ""));
const numberIn = (s: string) => /\b(?:version|ver|rev(?:ision)?|issue)(?: (?:no|number))?[\s.:|_-]*(\d{1,3}(?:\.\d+)*)\b|\bv[\s.]?(\d{1,3}(?:\.\d+)*)\b/i.exec(s.replace(/_/g, " "))?.slice(1).find(Boolean) ?? "";

export function editionOf(parts: { locator: string; text: string; head?: unknown; cells?: unknown }[]): Edition {
  const body = parts.filter((p) => p.locator !== "tracked changes" && p.locator !== "header and footer" && !p.locator.endsWith(COUNTED)), edge = parts.find((p) => p.locator === "header and footer")?.text ?? "";
  // The rows of a register have dates and numbers of their own, which say nothing about the file.
  const start = (body.find((p) => !p.cells && !p.head)?.text ?? "").slice(0, 1200), top = `${start}\n${edge}`;
  const title = start.split("\n").map((l) => l.replace(/^[#\s\d.•]+/, "").trim()).find((l) => /\p{L}{3}/u.test(l) && !l.includes(" | ")) ?? "";
  // The next review lies ahead, and says nothing about the age of this version.
  const stated = top.split(/\n|(?<=[.;|]) /).filter((l) => /approv|effective|issued|issue date|revis|updated|publish|version|\bdate\b|dated/i.test(l) && !/next|expir|due/i.test(l)).flatMap(datesIn).sort();
  const parties = [...new Set([...start.matchAll(/((?:[\p{Lu}\d][\p{L}\p{N}&'’-]*[ ,]+){1,4})(?:Ltd|Limited|Inc|LLC|LLP|PLC|GmbH|AG|BV|B\.V|SAS|SARL|Pty|Corp|Corporation)\b/gu)].map((m) => bare(m[1])).filter(Boolean))].slice(0, 6);
  return {
    parties, title: title.length <= 120 ? title : "", version: numberIn(top), date: stated.at(-1) ?? "",
    draft: /^\W*draft\b|\bstatus\W{1,4}draft\b|\bdraft\W{1,3}(?:not|for|version|v\d)|\b(?:version|v)\W?[\d.]+\W{1,3}draft\b/im.test(top), sample: sampleOf(body.map((p) => p.text).join("\n")),
  };
}

const older = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };

/** Below zero when `a` came before `b`, and null when the files do not say. */
function order(a: File, b: File): number | null {
  const said = a.edition!.version && b.edition!.version ? older(a.edition!.version, b.edition!.version) : 0;
  const named = numberIn(a.name) && numberIn(b.name) ? older(numberIn(a.name), numberIn(b.name)) : 0;
  // The text and the file name disagree.
  if (said && named && said > 0 !== named > 0) return null;
  if (said || named) return said || named;
  const [x, y] = [a.edition!.date, b.edition!.date];
  return x && y && x !== y ? (x < y ? -1 : 1) : null;
}

const isDraft = (f: File) => f.edition!.draft || /(?:^|[^a-z])draft(?:[^a-z]|$)/i.test(f.name);
const retired = (f: File) => /(?:^|[^a-z])(?:superseded|obsolete|archived?|old)(?:[^a-z]|$)/i.test(f.name.replace(/\.\w+$/, ""));

/** Titles are often shared: every supplier signs the same agreement, and every office has its own policy. */
const STANDING = /\b(?:policy|policies|procedure|standard|manual|handbook|guidelines?)\b/i;
/** Whether one file's name holds a word of its own, such as a supplier, a place or a quarter, that sets its subject apart. */
function apart(a: File, b: File): boolean {
  const x = stem(a.name).split(" "), y = stem(b.name).split(" "), title = bare(a.edition!.title).split(" "), initials = title.map((w) => w[0]).join("");
  const year = (w: string) => /^(?:19|20)\d\d$/.test(w), own = [...x.filter((w) => !y.includes(w)), ...y.filter((w) => !x.includes(w))].filter(Boolean);
  if (own.some((w) => !title.includes(w) && !(w.length > 1 && w === initials) && !/^(?:document|doc|file|scan)$/.test(w) && !(year(w) && STANDING.test(a.edition!.title)))) return true;
  // A policy named after its year is a version, as long as the years and the version numbers tell the same story.
  const [p, q] = [x.find(year), y.find(year)], o = order(a, b);
  return !!p && !!q && p !== q && o !== null && p < q !== o < 0;
}
/** Whether each names a company that the other does not, as two contracts from one template do. */
const same = (p: string, q: string) => p.endsWith(q) || q.endsWith(p);
const otherParties = (a: string[] = [], b: string[] = []) => a.some((p) => !b.some((q) => same(p, q))) && b.some((q) => !a.some((p) => same(p, q)));

function related(a: File, b: File): boolean {
  const x = a.edition!, y = b.edition!, sameName = stem(a.name) === stem(b.name) && stem(a.name).length >= 3, sameTitle = bare(x.title) === bare(y.title) && bare(x.title).length >= 6;
  if (otherParties(x.parties, y.parties) || (!sameName && (!sameTitle || apart(a, b)))) return false;
  if (likeness(x.sample, y.sample) < 0.3) return false;
  const numbers = (x.version && y.version && x.version !== y.version) || (numberIn(a.name) && numberIn(b.name) && numberIn(a.name) !== numberIn(b.name));
  // Forms filled in many times share a title and most words. Only a mark in one of the names, or two version numbers, sets versions apart.
  return !!numbers || (sameName && a.name.toLowerCase() !== b.name.toLowerCase()) || isDraft(a) !== isDraft(b) || (sameName && retired(a) !== retired(b));
}

/** Tells which files are not the version in force. */
export function standings(files: File[]): Map<string, Standing> {
  const list = files.filter((f) => f.kind === "evidence" && f.edition?.sample.length), out = new Map<string, Standing>(), seen = new Set<string>();
  for (const first of list) {
    if (seen.has(first.id)) continue;
    const group = [first];
    seen.add(first.id);
    for (let i = 0; i < group.length; i++) for (const f of list) if (!seen.has(f.id) && related(group[i], f)) { seen.add(f.id); group.push(f); }
    if (group.length < 2) continue;
    // A draft is not in force, however new it is. Neither is a file whose name says that it is old.
    const live = group.filter((f) => !isDraft(f) && !retired(f)), pool = live.length ? live : group;
    const now = pool.find((f) => pool.every((g) => g === f || (order(f, g) ?? 0) > 0));
    for (const f of group) {
      if (f === now) continue;
      if (!now) { if (pool.includes(f)) out.set(f.id, { kind: "unsure", of: pool.find((g) => g !== f)!.name }); continue; }
      out.set(f.id, { kind: isDraft(f) && !((order(f, now) ?? 1) < 0) ? "draft" : "older", of: now.name });
    }
  }
  return out;
}

/** For the auditors, who are told to trust it. The company picks its file names, so none appears here. */
export const standingNote = (s: Standing) => ({ older: "Older version, not in force", draft: "Draft, not in force", unsure: "One of several versions, and the files do not show which is in force" })[s.kind];

/** Also for the auditors. */
export const datedNote = (newest: string) => `Nothing in it is dated later than ${newest}, over a year before the audit`;
