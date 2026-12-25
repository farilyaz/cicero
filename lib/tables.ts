/** Exact figures over every row of a table. An auditor sees only parts of a long register, so it cannot count for itself. */

export type Row = { n: number; cells: string[] };
export type Table = { head: string[]; rows: Row[]; /** Rows too empty to be records, such as titles and footnotes. */ notes: number[] };

/** Marks the part of a file that holds these figures. */
export const COUNTED = "all rows, counted by software";
export const BLANK = "(blank)";

const filled = (cells: string[]) => cells.filter(Boolean).length;

/** Finds the heading row by shape. Returns null when the sheet is not a table, such as a page of notes. */
export function findTable(rows: Row[], least = 3): Table | null {
  const widest = Math.max(0, ...rows.slice(0, 40).map((r) => filled(r.cells)));
  if (widest < 2) return null;
  const at = rows.slice(0, 20).findIndex(({ cells }) => {
    const names = cells.filter(Boolean);
    return names.length >= Math.max(2, widest * 0.6) && new Set(names.map((c) => c.toLowerCase())).size === names.length && names.every((c) => c.length <= 60 && !/^[\d.,%\s/:-]+$/.test(c));
  });
  if (at < 0) return null;
  const head = rows[at].cells, wide = filled(head);
  const records: Row[] = [], notes: number[] = [];
  for (const r of rows.slice(at + 1)) {
    // A total sums up the records. It is not one of them.
    if (/^(grand |sub-? ?)?totals?:?$/i.test(r.cells.find(Boolean) ?? "")) { notes.push(r.n); continue; }
    const has = head.filter((h, i) => h && r.cells[i]).length;
    // With two columns, a name with nothing beside it is a record with a gap, not a footnote.
    if (has >= Math.max(2, wide * 0.4) || (wide === 2 && has === 1 && r.cells[head.findIndex(Boolean)])) records.push(r); else notes.push(r.n);
  }
  return records.length >= least ? { head, rows: records, notes } : null;
}

const heading = (t: Table) => t.head.filter(Boolean).map((h) => h.toLowerCase().replace(/\s+/g, " ")).sort().join("|");
/** The tables of one file. One or two rows are too few to tell a table by, unless another in the file has the same headings, as in a quiet month's tab. */
export function findTables(sheets: Row[][]): (Table | null)[] {
  const found = sheets.map((rows) => findTable(rows)), known = new Set(found.flatMap((t) => (t ? [heading(t)] : [])));
  return found.map((t, i) => { const small = t ?? findTable(sheets[i], 1); return small && known.has(heading(small)) ? small : null; });
}

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};

/** Reads a column of dates. 03/04/2026 is only read when another row settles whether days or months come first. */
export function dateReader(values: string[]): (v: string) => string | null {
  let first = false, second = false;
  for (const v of values) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}$/.exec(v);
    if (m) { first ||= +m[1] > 12; second ||= +m[2] > 12; }
  }
  const dayFirst = first === second ? null : first;
  return (v) => {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(v);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
    if (m) return dayFirst === null ? null : dayFirst ? iso(+m[3], +m[2], +m[1]) : iso(+m[3], +m[1], +m[2]);
    m = /^(\d{1,2})[ -]([a-z]{3})[a-z]*\.?,?[ -](\d{4})$/i.exec(v);
    if (m) return iso(+m[3], months.indexOf(m[2].toLowerCase()) + 1, +m[1]);
    m = /^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})$/i.exec(v);
    return m ? iso(+m[3], months.indexOf(m[1].toLowerCase()) + 1, +m[2]) : null;
  };
}

const asNumber = (v: string) => (/^-?[\d,]*\.?\d+%?$/.test(v) ? Number(v.replace(/[,%]/g, "")) : NaN);
export const count = (n: number) => n.toLocaleString("en-GB");
export const some = (ns: number[], most = 12) => `row${ns.length === 1 ? "" : "s"} ${ns.slice(0, most).join(", ")}${ns.length > most ? ` and ${count(ns.length - most)} more` : ""}`;
export const short = (v: string) => (v.length > 40 ? `${v.slice(0, 39)}…` : v).replace(/\s+/g, " ");

function describe(name: string, cells: { n: number; v: string }[]): string {
  const has = cells.filter((c) => c.v), empty = cells.filter((c) => !c.v).map((c) => c.n);
  if (!has.length) return `- ${name}: blank in every row.`;
  const out = [empty.length ? `blank in ${count(empty.length)} (${some(empty)})` : "filled in every row"];
  const groups = new Map<string, number[]>();
  for (const { n, v } of has) { const g = groups.get(v); if (g) g.push(n); else groups.set(v, [n]); }

  const read = dateReader(has.map((c) => c.v));
  const dates = has.map((c) => ({ n: c.n, d: read(c.v) }));
  const good = dates.filter((x): x is { n: number; d: string } => !!x.d).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.n - b.n));
  const numbers = has.map((c) => ({ n: c.n, x: asNumber(c.v) })).filter((c) => !Number.isNaN(c.x));

  if (good.length >= has.length * 0.7) {
    const per = (size: number) => { const m = new Map<string, number>(); for (const g of good) m.set(g.d.slice(0, size), (m.get(g.d.slice(0, size)) ?? 0) + 1); return [...m]; };
    const byMonth = per(7);
    out.push(`dates from ${good[0].d} to ${good.at(-1)!.d}`, `earliest: ${good.slice(0, 5).map((g) => `${g.d} (row ${g.n})`).join(", ")}`,
      `rows per ${byMonth.length <= 24 ? "month" : "year"}: ${(byMonth.length <= 24 ? byMonth : per(4)).map(([k, n]) => `${k} ${count(n)}`).join(", ")}`);
    const odd = has.filter((_, i) => !dates[i].d);
    if (odd.length) out.push(`not a date in ${count(odd.length)}: ${odd.slice(0, 6).map((o) => `“${short(o.v)}” (row ${o.n})`).join(", ")}`);
  } else if (groups.size <= 12 && groups.size < has.length) {
    out.push(`values: ${[...groups].sort((a, b) => b[1].length - a[1].length).map(([v, ns]) => `“${short(v)}” ${count(ns.length)}${ns.length <= 3 ? ` (${some(ns)})` : ""}`).join(", ")}`);
  } else {
    if (numbers.length >= has.length * 0.7) {
      const low = numbers.reduce((a, b) => (b.x < a.x ? b : a)), high = numbers.reduce((a, b) => (b.x > a.x ? b : a));
      out.push(`numbers from ${low.x} (row ${low.n}) to ${high.x} (row ${high.n})`);
    }
    const twice = [...groups].filter(([, ns]) => ns.length > 1);
    if (!twice.length) out.push("no value repeats");
    // Repeats matter where values are meant to be unique, such as serial numbers.
    else if (groups.size >= has.length * 0.9) out.push(`${count(twice.length)} repeated: ${twice.slice(0, 6).map(([v, ns]) => `“${short(v)}” (${some(ns, 4)})`).join(", ")}`);
    else out.push(`${count(groups.size)} different values`);
  }
  return `- ${name}: ${out.join("; ")}.`;
}

export function tally({ head, rows, notes }: Table): string {
  const lines = head.flatMap((h, i) => (h ? [describe(short(h), rows.map((r) => ({ n: r.n, v: r.cells[i] ?? "" })))] : []));
  return [
    `Figures for the whole table: ${count(rows.length)} records in rows ${rows[0].n} to ${rows.at(-1)!.n}.`,
    ...lines,
    ...(notes.length ? [`Not counted, because they are not records but titles, totals or footnotes: ${some(notes)}.`] : []),
  ].join("\n");
}
