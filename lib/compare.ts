import { z } from "zod";
import type { Chunk } from "./evidence.ts";
import { COUNTED, count, dateReader, short, tally, type Row as Plain } from "./tables.ts";

/** The model chooses which rows to look for. This file does the looking, over every row, so no figure depends on a model. */

export type Row = Plain & { /** The tab or file a row of a combined list stands in. */ from?: string };
export type Sheet = { documentId: string; file: string; sheet: string; head: string[]; rows: Row[]; figures: string; /** The tables this one was put together from. */ parts?: Sheet[] };

/** Puts tables back together from the parts of a file they were stored in. */
export function sheetsIn(chunks: Chunk[]): Sheet[] {
  const out: Sheet[] = [];
  let open: Sheet | null = null;
  for (const c of chunks) {
    if (c.head) out.push((open = { documentId: c.document_id, file: c.name, sheet: c.locator.slice(0, -COUNTED.length - 2), head: c.head, rows: [], figures: c.text }));
    if (open && c.document_id === open.documentId && c.cells) for (const [n, cells] of c.cells) open.rows.push({ n, cells });
  }
  const tables = out.filter((s) => s.rows.length);
  return [...together(tables), ...tables];
}

/**
 * Lists kept in several tabs or files under the same headings, such as one for each month, as one list. The separate
 * tables stay too: tabs like "Staff" and "Leavers" share their headings and still mean different things.
 */
function together(tables: Sheet[]): Sheet[] {
  const alike = new Map<string, Sheet[]>();
  for (const t of tables) {
    const names = t.head.filter(Boolean).map(plain);
    if (names.length < 2 || new Set(names).size < names.length) continue;
    const k = [...names].sort().join("|"), g = alike.get(k);
    if (g) g.push(t); else alike.set(k, [t]);
  }
  return [...alike.values()].filter((g) => g.length > 1).map((parts) => {
    const [first] = parts, oneFile = parts.every((p) => p.documentId === first.documentId);
    const rows = parts.flatMap((p) => {
      const order = first.head.map((h) => (h ? p.head.findIndex((x) => x && plain(x) === plain(h)) : -1));
      return p.rows.map((r): Row => ({ n: r.n, cells: order.map((i) => r.cells[i] ?? ""), from: oneFile ? p.sheet : nameOf(p) }));
    });
    const list = parts.map((p) => (oneFile ? p.sheet : p.file)), names = list.length > 6 ? `${list.slice(0, 5).join(", ")} and ${list.length - 5} more` : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
    return {
      documentId: first.documentId, file: oneFile ? first.file : names, sheet: oneFile ? `${names} together` : "together", head: first.head, rows, parts,
      figures: `This is one list made of ${parts.length} tables with the same headings, which also follow one by one. Rows are numbered through here.\n${tally({ head: first.head, rows: rows.map((r, i) => ({ n: i + 2, cells: r.cells })), notes: [] })}`,
    };
  });
}
const nameOf = (s: Sheet) => `${s.file}, ${s.sheet}`;
const rowOf = (r: Row) => `${r.n}${r.from ? ` of ${r.from}` : ""}`;
const some = (rows: Row[], most = 12) => `row${rows.length === 1 ? "" : "s"} ${rows.slice(0, most).map(rowOf).join(", ")}${rows.length > most ? ` and ${count(rows.length - most)} more` : ""}`;

const side = z.enum(["a", "b"]);
export const Plan = z.object({
  pairs: z.array(z.object({ a: z.number().int(), b: z.number().int(), shared: z.string().describe("What both tables name, e.g. employees") })),
  checks: z.array(z.object({
    purpose: z.string().describe("What a failure would look like, in one sentence"),
    a: z.number().int().describe("Number of the table whose rows are listed"),
    b: z.number().int().nullable().describe("Number of the table to compare with, or null to check table a on its own"),
    match: z.array(z.object({ a: z.string(), b: z.string() })).describe("Columns that hold the same thing in both tables, such as a person's name. Empty when b is null"),
    find: z.enum(["rows_with_match", "rows_without_match"]),
    where: z.array(z.object({
      side, column: z.string(),
      is: z.enum(["blank", "filled", "one_of", "none_of", "before", "after", "below", "above", "more_days_after"]).describe("before and after compare dates, below and above compare numbers. more_days_after needs column2 and a number of days: column is more than that many days after column2, such as a fix that came too late"),
      values: z.array(z.string()).describe("For one_of and none_of, exact values from the figures. For the others one value, or audit_date"),
      column2: z.object({ side, column: z.string() }).nullable().describe("Compare with this column instead of a value"),
    })),
  })),
});
export type Check = z.infer<typeof Plan>["checks"][number];

const plain = (v: string) => v.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** "Smith, Ann" and "Ann Smith" are the same person. */
const keyOf = (v: string) => { const m = /^([^,]+),([^,]+)$/.exec(v); return plain(m ? `${m[2]} ${m[1]}` : v); };
const number = (v: string) => (/^-?[\d,]*\.?\d+\s*%?$/.test(v) ? Number(v.replace(/[,%\s]/g, "")) : NaN);
const words = { blank: "is blank", filled: "is filled in", one_of: "is", none_of: "is not", before: "is before", after: "is after", below: "is below", above: "is above", more_days_after: "is more than" };

/** Returns a plain description of what was compared and found, or null when the check makes no sense for these tables. */
export function compare(check: Check, sheets: Sheet[], auditDate: string): string | null {
  const a = sheets[check.a - 1], b = check.b === null ? null : sheets[check.b - 1];
  if (!a || (check.b !== null && (!b || !check.match.length)) || (!b && !check.where.length) || (a === b) || (b && (a.parts?.includes(b) || b.parts?.includes(a)))) return null;
  const at = (s: Sheet, column: string) => s.head.findIndex((h) => h && plain(h) === plain(column));
  const sheetOf = (x: "a" | "b") => (x === "a" ? a : b);

  const readers = new Map<string, ReturnType<typeof dateReader>>();
  const date = (s: Sheet, i: number, v: string) => {
    const k = `${s === a}${i}`;
    if (!readers.has(k)) readers.set(k, dateReader(s.rows.map((r) => r.cells[i] ?? "").filter(Boolean)));
    return readers.get(k)!(v);
  };

  const unread = new Set<Row>();
  type Test = { both: boolean; text: string; holds: (ra: Row, rb: Row | null) => boolean };
  const tests: Test[] = [];
  for (const w of check.where) {
    const s = sheetOf(w.side), i = s ? at(s, w.column) : -1;
    if (!s || i < 0) return null;
    const s2 = w.column2 ? sheetOf(w.column2.side) : null, j = w.column2 && s2 ? at(s2, w.column2.column) : -1;
    if (w.column2 && j < 0) return null;
    const label = (x: Sheet, n: number) => `${b ? `${x.file}: ` : ""}${short(x.head[n])}`;
    const compares = !["blank", "filled", "one_of", "none_of"].includes(w.is), late = w.is === "more_days_after", dated = late || w.is === "before" || w.is === "after";
    const value = w.values[0] === "audit_date" ? auditDate : w.values[0] ?? "";
    if ((w.is === "one_of" || w.is === "none_of") && !w.values.length) return null;
    const days = late ? number(value) : 0;
    if (late && (!s2 || Number.isNaN(days))) return null;
    const fixed = dated ? dateReader([value])(value) : number(value);
    if (compares && !s2 && (fixed === null || Number.isNaN(fixed))) return null;
    const list = new Set(w.values.map(plain));
    tests.push({
      both: w.side === "b" || w.column2?.side === "b",
      text: `${label(s, i)} ${words[w.is]}${late ? ` ${days} days after ${label(s2!, j)}` : s2 ? ` ${label(s2, j)}` : compares ? ` ${value}` : w.is === "one_of" || w.is === "none_of" ? ` ${w.values.map((v) => `“${short(v)}”`).join(" or ")}` : ""}`,
      holds: (ra, rb) => {
        const row = w.side === "a" ? ra : rb!, v = row.cells[i] ?? "";
        if (w.is === "blank") return !v;
        if (!v) return false;
        if (w.is === "filled") return true;
        if (!compares) return list.has(plain(v)) === (w.is === "one_of");
        const other = s2 ? (w.column2!.side === "a" ? ra : rb!).cells[j] ?? "" : "";
        if (s2 && !other) return false;
        const x = dated ? date(s, i, v) : number(v), y = s2 ? (dated ? date(s2, j, other) : number(other)) : fixed;
        if (x === null || y === null || Number.isNaN(x) || Number.isNaN(y)) { unread.add(ra); return false; }
        if (late) return (Date.parse(x as string) - Date.parse(y as string)) / 86_400_000 > days;
        return w.is === "before" || w.is === "below" ? x < y : x > y;
      },
    });
  }
  const alone = tests.filter((t) => !t.both), paired = tests.filter((t) => t.both);
  const inA = a.rows.filter((r) => alone.every((t) => t.holds(r, null)));

  const show = (s: Sheet, r: Row) => s.head.map((h, i) => (h ? `${short(h)}: ${short(r.cells[i] ?? "") || "(blank)"}` : "")).filter(Boolean).slice(0, 10).join("; ");
  const name = nameOf;
  const lines: string[] = [];
  const list = (found: { a: Row; b?: Row; else?: string }[]) => {
    for (const f of found.slice(0, 25)) lines.push(`- Row ${rowOf(f.a)}: ${show(a, f.a)}${f.b ? ` ↔ ${b!.file} row ${rowOf(f.b)}: ${show(b!, f.b)}` : ""}${f.else ? ` (but it is in ${f.else})` : ""}`);
    if (found.length > 25) lines.push(`- Also ${some(found.slice(25).map((f) => f.a), 30)}.`);
  };

  if (!b) {
    lines.push(`Every row of ${name(a)} was checked for: ${alone.map((t) => t.text).join(" and ")}. ${count(inA.length)} of ${count(a.rows.length)} rows fit.`);
    list(inA.map((r) => ({ a: r })));
  } else {
    const keys = check.match.map((m) => [at(a, m.a), at(b, m.b)]);
    if (keys.some(([x, y]) => x < 0 || y < 0)) return null;
    const key = (r: Row, end: 0 | 1) => { const k = keys.map((p) => keyOf(r.cells[p[end]] ?? "")); return k.every(Boolean) ? k.join("\n") : ""; };
    const index = new Map<string, Row[]>();
    for (const r of b.rows) { const k = key(r, 1); if (!k) continue; const g = index.get(k); if (g) g.push(r); else index.set(k, [r]); }
    // Tables that share no value at all name things differently. "No match" would then be a false comfort.
    if (!a.rows.some((r) => index.has(key(r, 0)))) return null;

    const usable = inA.filter((r) => key(r, 0)), known = usable.filter((r) => index.has(key(r, 0))).length;
    const pairs = usable.map((r) => ({ a: r, b: index.get(key(r, 0))?.find((x) => paired.every((t) => t.holds(r, x))) }));
    const found = check.find === "rows_with_match" ? pairs.filter((p) => p.b) : pairs.filter((p) => !p.b).map((p) => ({ a: p.a }));
    const by = check.match.map((m) => (plain(m.a) === plain(m.b) ? m.a : `${m.a} = ${m.b}`)).join(" and ");
    lines.push(`Every row of ${name(a)} was compared with every row of ${name(b)}, matching on ${by}.`,
      `Looked at: ${alone.length ? `the ${count(inA.length)} of ${count(a.rows.length)} rows where ${alone.map((t) => t.text).join(" and ")}` : `all ${count(a.rows.length)} rows`}. ${count(known)} of them appear in ${b.file} at all.`,
      `Result: ${count(found.length)} ${found.length === 1 ? "row has" : "rows have"} ${check.find === "rows_with_match" ? "a" : "no"} matching row${paired.length ? ` where ${paired.map((t) => t.text).join(" and ")}` : ""}.`);
    if (inA.length > usable.length) lines.push(`${count(inA.length - usable.length)} rows have nothing in the matching column and could not be compared.`);
    // Missing from one month's tab is not missing from the list.
    const kin = sheets.find((s) => s.parts?.includes(b))?.parts!.filter((p) => p !== b && p !== a) ?? [];
    const elsewhere = check.find === "rows_with_match" ? [] : found.filter((f) => {
      const k = key(f.a, 0);
      for (const p of kin) {
        const cols = check.match.map((m) => at(p, m.b)), hit = p.rows.find((r) => cols.map((i) => keyOf(r.cells[i] ?? "")).join("\n") === k);
        if (hit) { (f as { else?: string }).else = `${p.documentId === b.documentId ? p.sheet : nameOf(p)}, row ${hit.n}`; return true; }
      }
      return false;
    });
    if (elsewhere.length) lines.push(`${count(elsewhere.length)} of these ${elsewhere.length === 1 ? "is" : "are"} in another table with the same headings. If those tables are parts of one list, such as one for each month, ${elsewhere.length === 1 ? "it is" : "they are"} not missing.`);
    list([...found.filter((f) => !elsewhere.includes(f)), ...elsewhere]);
  }
  if (unread.size) lines.push(`Not compared, because a date or number could not be read: ${some([...unread])}.`);
  return lines.join("\n");
}

/** Whether a comparison turned up any rows. */
export const hits = (text: string) => /^- (Row|Also)/m.test(text);

/** What the model is told about each table: its columns, figures and first rows. */
export const outline = (sheets: Sheet[]) => sheets.map((s, i) =>
  `<table number="${i + 1}" file="${s.file.replace(/["<>]/g, "")}" sheet="${s.sheet.replace(/["<>]/g, "")}">\n${s.figures.replace(/<(\/?)(table|source)/gi, "‹$1$2")}\nFirst rows:\n${s.rows.slice(0, 3).map((r) => s.head.map((h, k) => (h ? short(r.cells[k] ?? "") || "(blank)" : "")).filter(Boolean).join(" | ")).join("\n").replace(/<(\/?)(table|source)/gi, "‹$1$2")}\n</table>`).join("\n");
