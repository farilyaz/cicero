import { BLANK, COUNTED, findTable, tally, type Row, type Table } from "./tables.ts";
import { split, type Part } from "./parse-files.ts";

/** A table as it stands on one slide or scanned page. */
export type Block = { page: number; rows: string[][] };
type Joined = Table & { from: number; to: number; unsure: boolean };

const plain = (row: string[]) => row.join("|").toLowerCase().replace(/\s/g, "");

/**
 * Joins tables that carry on over several slides or pages, with or without their headings again. Counted one by one, each
 * would pass for the whole register, and everything on the other pages would look missing.
 */
export function joinTables(blocks: Block[], unread: number[] = []): { tables: Joined[]; unsure: number[] } {
  const all: Joined[] = [], unsure = new Set<number>();
  for (const { page, rows } of blocks) {
    const width = Math.max(0, ...rows.map((r) => r.length));
    if (width < 3 || !rows.length) continue;
    const even = rows.every((r) => r.length === width);
    const add = (t: Joined, more: string[][]) => {
      for (const cells of more) t.rows.push({ n: t.rows.length + t.notes.length + 2, cells });
      t.to = page; t.unsure ||= !even;
    };
    // The same headings again: the same register, going on.
    const same = all.find((t) => rows.slice(0, 3).some((r) => plain(r) === plain(t.head)));
    if (same) { add(same, rows.slice(rows.findIndex((r) => plain(r) === plain(same.head)) + 1)); continue; }
    // No headings: the first row holds values that come back in the same column, there or in the table before.
    const last = all.at(-1), before = last && last.to >= page - 1 && last.head.length === width ? last : null;
    const values = [...rows.slice(1), ...(before?.rows.map((r) => r.cells) ?? [])];
    const data = rows[0].some((c, i) => c && values.some((r) => r[i] === c));
    if (data && before) { add(before, rows); continue; }
    const table = findTable(rows.map((cells, i) => ({ n: i + 1, cells })));
    if (!table) {
      // A few rows on their own may be the end of the table before, or a small table of another kind.
      if (before && !data) { before.unsure = true; unsure.add(page); }
      else if (data && rows.length >= 3) unsure.add(page);
      continue;
    }
    if (!even || (data && plain(table.head) === plain(rows[0]))) { unsure.add(page); if (before) before.unsure = true; }
    const at = rows.indexOf(table.head);
    all.push({ head: table.head, rows: rows.slice(at + 1).map((cells, i): Row => ({ n: i + 2, cells })), notes: [], from: page, to: page, unsure: unsure.has(page) });
  }
  for (const t of all) if (unread.some((p) => p >= t.from - 1 && p <= t.to + 1)) t.unsure = true;
  for (const t of all) if (t.unsure) unsure.add(t.from);
  return { tables: all.filter((t) => !t.unsure), unsure: [...unsure].sort((a, b) => a - b) };
}

/** The figures and rows of each table, ready to be counted and compared. `where` names the pages, `caution` goes above the figures. */
export function tableParts(tables: Joined[], where: (from: number, to: number) => string, caution = ""): Part[] {
  return tables.flatMap((t) => {
    const table = findTable([{ n: 1, cells: t.head }, ...t.rows]);
    if (!table) return [];
    return split(caution + tally(table), `${where(t.from, t.to)}, ${COUNTED}`).map((p, i): Part => (i ? p : { ...p, head: table.head, cells: table.rows.map((r) => [r.n, r.cells]) }));
  });
}

/** Tables in a transcript, where each row is a line with its cells between bars. */
export function scanBlocks(pages: { page: number; text: string }[]): Block[] {
  return pages.flatMap(({ page, text }) => {
    const out: Block[] = [];
    let rows: string[][] = [];
    const end = () => { if (rows.length) out.push({ page, rows }); rows = []; };
    for (const line of text.split("\n")) {
      const bare = line.trim().replace(/^\|\s?/, "").replace(/\s?\|$/, "");
      if (/^[\s|:-]+$/.test(bare) && bare.includes("-")) continue;
      if (!bare.includes("|")) { if (bare) end(); continue; }
      rows.push(bare.split("|").map((c) => c.trim()).map((c) => (c.toLowerCase() === BLANK ? "" : c)));
    }
    end();
    return out;
  });
}
