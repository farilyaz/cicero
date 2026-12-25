import { BLANK, findTable, type Row, type Table } from "./tables.ts";

/**
 * Rebuilds tables from the positions of words on a PDF page. A PDF keeps no rows or columns, so read as plain text an empty
 * cell vanishes and the next value slides into its place. When the layout is not clearly a table, the text is left alone.
 */

export type Item = { str: string; x: number; y: number; w: number; h: number; eol: boolean };
type Piece = { x: number; end: number; y: number; h: number; text: string; items: number[] };
type Line = { y: number; h: number; pieces: Piece[] };
type Span = { x: number; end: number };
type Open = { head: string[]; columns: Span[]; rows: Row[]; from: number; to: number; /** The table reached the bottom of its last page. */ ended: boolean; padded: boolean; /** Some rows may be missing or wrong, so it must not be counted. */ unsure: boolean };
export type PageTable = { table: Table; from: number; to: number };

/** Words on one baseline, split into pieces wherever the gap is wider than a space between words. */
function linesOf(items: Item[]): Line[] {
  const words = items.map((it, i) => ({ ...it, i })).filter((it) => it.str.trim() && it.h > 0).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; words: typeof words }[] = [];
  for (const w of words) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - w.y) <= Math.min(line.h, w.h) * 0.35) line.words.push(w); else lines.push({ y: w.y, h: w.h, words: [w] });
  }
  return lines.map(({ y, h, words }) => {
    const pieces: Piece[] = [];
    for (const w of words.sort((a, b) => a.x - b.x)) {
      const last = pieces.at(-1), gap = last ? w.x - last.end : 0;
      if (last && gap < w.h * 0.75) {
        last.text += (gap > w.h * 0.12 && !last.text.endsWith(" ") && !w.str.startsWith(" ") ? " " : "") + w.str;
        last.end = Math.max(last.end, w.x + w.w); last.items.push(w.i);
      } else pieces.push({ x: w.x, end: w.x + w.w, y, h: w.h, text: w.str, items: [w.i] });
    }
    return { y, h, pieces: pieces.map((p) => ({ ...p, text: p.text.trim() })) };
  });
}

const wording = (l: Line) => l.pieces.map((p) => p.text).join("|").replace(/page:?\s*\d+/gi, "page").replace(/\d+\s*(of|\/)\s*\d+/g, "");

/** Leaves out the headers and footers that repeat from page to page, which would otherwise look like rows. */
function bodies(pages: Line[][]): Line[][] {
  const seen = new Map<string, number>(), key = (l: Line) => `${Math.round(l.y)} ${wording(l)}`;
  for (const p of pages) for (const k of new Set(p.map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
  return pages.map((lines) => {
    const again = (l: Line) => (seen.get(key(l)) ?? 0) > 1;
    let from = 0, to = lines.length;
    // A whole page that comes twice is not a header.
    if (lines.every(again)) return lines;
    // A repeated heading row of a table sits right above its rows. A page header stands apart.
    for (let i = 0; i < Math.min(5, lines.length - 1) && again(lines[i]); i++) if (lines[i].y - lines[i + 1].y > lines[i].h * 2.2) from = i + 1;
    for (let i = lines.length - 1; i > Math.max(from, lines.length - 6) && again(lines[i]); i--) if (lines[i - 1].y - lines[i].y > lines[i].h * 2.2) to = i;
    return lines.slice(from, to);
  });
}

/** Puts each piece of a line in its column. Returns null when a piece runs across two columns, as a sentence would. */
function place(line: Line, columns: Span[]): number[] | null {
  const out: number[] = [];
  for (const p of line.pieces) {
    const over = columns.flatMap((c, i) => (p.x < c.end - 1 && p.end > c.x + 1 ? [i] : []));
    if (over.length > 1) return null;
    let at = over[0];
    if (at === undefined) {
      const far = columns.map((c) => Math.max(c.x - p.end, p.x - c.end));
      at = far.indexOf(Math.min(...far));
      if (far[at] > 60) return null;
    }
    if (out.includes(at)) return null;
    out.push(at);
  }
  return out;
}

/** Follows a table down the page from line `at`. `spaced` says how its rows stood on the page before. */
function follow(lines: Line[], at: number, columns: Span[], spaced = false) {
  const spans = columns.map((c) => ({ ...c }));
  const body: { line: Line; cols: number[] }[] = [];
  let i = at;
  for (; i < lines.length; i++) {
    const line = lines[i], gap = i > at ? lines[i - 1].y - line.y : 0;
    if (gap > line.h * 5) break;
    const cols = place(line, spans);
    if (!cols) break;
    line.pieces.forEach((p, k) => { const s = spans[cols[k]]; s.x = Math.min(s.x, p.x); s.end = Math.max(s.end, p.end); });
    body.push({ line, cols });
  }
  if (!body.length) return null;

  // Lines of one wrapped cell sit close together. Rows stand further apart, unless every row is a single line.
  const gaps = body.slice(1).map((b, k) => (body[k].line.y - b.line.y) / b.line.h);
  const tight = gaps.filter((g) => g < 1.4).length, padded = spaced || gaps.some((g) => g >= 1.5);
  const full = body.filter((b) => b.cols.length >= columns.length / 2).length / body.length;
  if (!padded || !tight) {
    // Newspaper columns look like single-line rows too, but their text fills the width of each column.
    const wide = body.flatMap((b) => b.line.pieces.map((p, k) => (p.end - p.x) / (spans[b.cols[k]].end - spans[b.cols[k]].x))).filter((r) => r > 0.85).length;
    const pieces = body.reduce((n, b) => n + b.cols.length, 0), text = body.reduce((n, b) => n + b.line.pieces.reduce((m, p) => m + p.text.length, 0), 0);
    if (wide / pieces > 0.7 && text / pieces > 22) return null;
  }
  const rows: string[][] = [];
  body.forEach((b, k) => {
    if (!k || !padded || gaps[k - 1] >= 1.4) rows.push(columns.map(() => ""));
    const row = rows.at(-1)!;
    b.line.pieces.forEach((p, n) => { const c = b.cols[n]; row[c] = row[c] ? `${row[c]} ${p.text}` : p.text; });
  });
  // Paragraphs inside a cell can stand as far apart as rows do. Then many "rows" come out nearly empty, and none can be trusted.
  const thin = rows.filter((r) => r.filter(Boolean).length < Math.max(2, columns.length * 0.5)).length;
  // A "row" with little in it and nothing in its first column is the rest of the row above.
  const loose = rows.slice(1).some((r) => !r[0] && r.filter(Boolean).length < Math.max(2, columns.length * 0.5));
  // Rows of a single line each stand evenly. Uneven ones mean that some cell wrapped.
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1], uneven = !padded && gaps.some((g) => Math.abs(g - usual) > usual * 0.08);
  return { rows, columns: spans, next: i, lines: body.map((b) => b.line), padded, clear: (padded || full >= 0.8) && !loose && !uneven && thin <= Math.max(1, rows.length * 0.1) };
}

const same = (a: string[], b: string[]) => a.join("|").toLowerCase().replace(/\s/g, "") === b.join("|").toLowerCase().replace(/\s/g, "");
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

/** Page text with its tables written out one row per line, and the tables themselves. A table may run over several pages. */
export function readTables(pages: Item[][], plain: string[]): { text: string[]; tables: PageTable[]; /** Pages where a table starts that could not be read with certainty. */ unsure: number[] } {
  const done: Open[] = [], text = [...plain], torn: number[] = [];
  let open: Open | null = null;

  const body = bodies(pages.map(linesOf));
  pages.forEach((items, page) => {
    const lines = body[page], found: { first: number; items: Set<number>; out: string[] }[] = [];
    let at = 0;
    const add = (table: Open, got: NonNullable<ReturnType<typeof follow>>, head: Line | null) => {
      const rows = got.rows.map((cells) => cells.map(flat)), last = table.rows.at(-1), used = [...(head ? [head] : []), ...got.lines].flatMap((l) => l.pieces.flatMap((p) => p.items));
      const least = Math.max(2, table.head.length * 0.4);
      found.push({
        first: Math.min(...used), items: new Set(used),
        out: [table.head.join(" | "), ...rows.map((cells) => (cells.filter(Boolean).length >= least ? cells.map((c) => c || BLANK) : cells.filter(Boolean)).join(" | "))],
      });
      // A row cut in two by the page break goes on without its first cell.
      if (last && got.padded && !rows[0][0]) rows.shift()!.forEach((c, i) => { last.cells[i] = flat(`${last.cells[i]} ${c}`); });
      rows.forEach((cells) => table.rows.push({ n: table.rows.length + 2, cells }));
      table.to = page; table.columns = got.columns; table.ended = got.next >= lines.length; table.padded = got.padded;
      at = got.next;
    };
    // A table that ran to the bottom of the last page may carry on here, with or without its headings again.
    if (open?.ended && open.to === page - 1 && lines.length) {
      const head = same(lines[0].pieces.map((p) => flat(p.text)), open.head), got = place(lines[head ? 1 : 0] ?? lines[0], open.columns) ? follow(lines, head ? 1 : 0, open.columns, open.padded) : null;
      if (got?.clear && !open.unsure) add(open, got, head ? lines[0] : null);
      else if (got && open.unsure) { open.to = page; open.ended = got.next >= lines.length; at = got.next; }
      else if (got || head || lines[0].pieces.length >= 2) { open.unsure = true; at = got?.next ?? 1; }
    }
    while (at < lines.length) {
      const line = lines[at], names = line.pieces.map((p) => flat(p.text));
      // A line close under another one is the middle of a wrapped cell, not a row of headings.
      const inside = at > 0 && lines[at - 1].y - line.y < Math.max(line.h, lines[at - 1].h) * 1.4;
      if (names.length < 3 || inside) { at++; continue; }
      // More rows in the same columns after something else: the table above may not have ended where it seemed to.
      if (open?.to === page && names.length >= open.head.length - 1 && !same(names, open.head) && place(line, open.columns) && open.rows.some((r) => r.cells.some((c, i) => c && names[i] === c))) { open.unsure = true; at++; continue; }
      const got = at + 1 < lines.length ? follow(lines, at + 1, line.pieces.map((p) => ({ x: p.x, end: p.end }))) : null;
      // The same shape test that spreadsheets pass: real headings, and enough rows that look like records.
      const fits = got && names.every((n) => n.length <= 60) && findTable([{ n: 1, cells: names }, ...got.rows.map((cells, i) => ({ n: i + 2, cells }))])?.head === names;
      if (got && !got.clear && names.every((n) => n.length <= 60)) {
        // Remembered, so that its next page is not taken for a whole table of its own.
        open = { head: names, columns: got.columns, rows: [], from: page, to: page, ended: got.next >= lines.length, padded: got.padded, unsure: true };
        if (fits) torn.push(page + 1);
        at = got.next; continue;
      }
      if (!got || !fits) { at++; continue; }
      // A heading does not come back as a value beneath itself. A row of data at the top of a page does.
      if (got.rows.some((r) => r.some((c, i) => c && flat(c) === names[i]))) { at = got.next; continue; }
      open = { head: names, columns: got.columns, rows: [], from: page, to: page, ended: false, padded: false, unsure: false };
      done.push(open);
      add(open, got, line);
    }
    if (!found.length) return;
    // Everything outside the tables keeps the order the file has it in.
    let out = "";
    items.forEach((it, i) => {
      const t = found.find((f) => f.items.has(i));
      if (t) { if (i === t.first) out += `\n${t.out.join("\n")}\n`; return; }
      out += it.str + (it.eol ? "\n" : "");
    });
    text[page] = out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  });

  return {
    text, unsure: [...new Set([...torn, ...done.filter((t) => t.unsure).map((t) => t.from + 1)])].sort((a, b) => a - b),
    tables: done.filter((t) => !t.unsure).flatMap((t) => { const table = findTable([{ n: 1, cells: t.head }, ...t.rows]); return table ? [{ table, from: t.from + 1, to: t.to + 1 }] : []; }),
  };
}
