import { BLANK, findTable, type Row, type Table } from "./tables.ts";

/**
 * Rebuilds tables from the positions of words on a PDF page. A PDF keeps no rows or columns, so read as plain text an empty
 * cell vanishes and the next value slides into its place. When the layout is not clearly a table, the text is left alone.
 */

export type Item = { str: string; x: number; y: number; w: number; h: number; eol: boolean };
type Word = { x: number; end: number; text: string; item: number };
type Piece = { x: number; end: number; y: number; h: number; text: string; items: number[]; words: Word[] };
type Line = { y: number; h: number; pieces: Piece[] };
type Span = { x: number; end: number };
type Open = { head: string[]; columns: Span[]; rows: Row[]; from: number; to: number; /** The table reached the bottom of its last page. */ ended: boolean; padded: boolean; lead: number[]; /** Some rows may be missing or wrong, so it must not be counted. */ unsure: boolean };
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
        last.end = Math.max(last.end, w.x + w.w); last.items.push(w.i); last.words.push({ x: w.x, end: w.x + w.w, text: w.str, item: w.i });
      } else pieces.push({ x: w.x, end: w.x + w.w, y, h: w.h, text: w.str, items: [w.i], words: [{ x: w.x, end: w.x + w.w, text: w.str, item: w.i }] });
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

/** Columns can stand so close that two cells read as one piece. It is cut where a word starts exactly at a later column. */
function cut(line: Line, columns: Span[]): Line {
  return { ...line, pieces: line.pieces.flatMap((p) => {
    const parts: Word[][] = [[]];
    p.words.forEach((w, i) => {
      if (i && w.x - p.words[i - 1].end > p.h * 0.4 && columns.some((c) => Math.abs(c.x - w.x) < 1.5 && c.x > parts.at(-1)![0].x + 1)) parts.push([]);
      parts.at(-1)!.push(w);
    });
    if (parts.length === 1) return [p];
    return parts.map((ws) => ({ ...p, x: ws[0].x, end: ws.at(-1)!.end, items: ws.map((w) => w.item), words: ws,
      text: ws.reduce((t, w, i) => t + (i && w.x - ws[i - 1].end > p.h * 0.12 && !t.endsWith(" ") && !w.text.startsWith(" ") ? " " : "") + w.text, "").trim() }));
  }) };
}

/** Where columns start, going by several of the lines below. */
function starts(lines: Line[]): Span[] {
  const all = lines.flatMap((l) => l.pieces.flatMap((p) => p.words.filter((w, i) => !i || w.x - p.words[i - 1].end > p.h * 0.4).map((w) => w.x)));
  return all.filter((x, i) => all.findIndex((y) => Math.abs(y - x) < 1) === i && all.filter((y) => Math.abs(y - x) < 1).length >= 3).map((x) => ({ x, end: x }));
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

/**
 * Joins two lines of one cell. A hyphen at the end of a line may belong there (SRV-12, follow-up) or may only split a word.
 * It is dropped only when the document has the whole word elsewhere.
 */
export function join(a: string, b: string, known: Set<string>): string {
  if (!a || !b) return a || b;
  const start = /(?:^|[^\p{L}\p{N}])([\p{L}\p{N}]+)-$/u.exec(a)?.[1], rest = /^[\p{L}\p{N}]+/u.exec(b)?.[0];
  if (!/[\p{L}\p{N}]-$/u.test(a) || !rest || /^(and|or|to)$/i.test(rest)) return `${a} ${b}`;
  return start && /^\p{Ll}/u.test(rest) && known.has((start + rest).toLowerCase()) ? a.slice(0, -1) + b : a + b;
}

/**
 * Rows that stand close together, or whose cells are centred, as on web pages, or stand on the bottom line, as in Excel. The lines of each column are grouped
 * into cells first. Those are rows only if every cell lines up with its neighbours in the same way, with no exception.
 */
function aligned(body: { line: Line; cols: number[] }[], width: number, known: Set<string>): { rows: string[][]; lead: number[] } | null {
  const h = body[0].line.h, cols = Array.from({ length: width }, () => [] as { y: number; text: string }[]);
  for (const b of body) b.line.pieces.forEach((p, n) => cols[b.cols[n]].push({ y: b.line.y, text: p.text }));
  const pitch = Math.min(...cols.flatMap((c) => c.slice(1).map((l, i) => c[i].y - l.y)));
  if (!(pitch < h * 1.4)) return null;
  const cells = cols.flatMap((lines, col) => {
    const out: { col: number; top: number; bottom: number; text: string; lines: number }[] = [];
    lines.forEach((l, i) => {
      const last = out.at(-1);
      if (last && lines[i - 1].y - l.y <= pitch + h * 0.08) { last.bottom = l.y; last.lines++; last.text = join(last.text, l.text, known); } else out.push({ col, top: l.y, bottom: l.y, text: l.text, lines: 1 });
    });
    return out;
  });
  for (const how of ["top", "bottom", "middle"] as const) {
    const at = (c: (typeof cells)[number]) => (how === "top" ? c.top : how === "bottom" ? c.bottom : (c.top + c.bottom) / 2);
    const rows: (typeof cells)[] = [];
    for (const c of [...cells].sort((a, b) => at(b) - at(a))) { const row = rows.at(-1); if (row && at(row[0]) - at(c) < h * 0.12) row.push(c); else rows.push([c]); }
    const fine = rows.length >= 3 && rows.every((row, i) => new Set(row.map((c) => c.col)).size === row.length && row.some((c) => c.col === 0) && row.length >= Math.max(2, width * 0.4)
      && (!i || Math.min(...rows[i - 1].map((c) => c.bottom)) > Math.max(...row.map((c) => c.top)) + h * 0.5));
    if (fine) return { rows: rows.map((row) => Array.from({ length: width }, (_, i) => row.find((c) => c.col === i)?.text ?? "")), lead: rows.map((row) => row.find((c) => c.col === 0)!.lines) };
  }
  return null;
}

/** Follows a table down the page from line `at`. `spaced` says how its rows stood on the page before, and `on` that it began there. */
function follow(lines: Line[], at: number, columns: Span[], known: Set<string>, spaced = false, on = false) {
  const spans = columns.map((c) => ({ ...c }));
  const body: { line: Line; cols: number[] }[] = [];
  let i = at;
  for (; i < lines.length; i++) {
    const line = cut(lines[i], columns), gap = i > at ? lines[i - 1].y - line.y : 0;
    if (gap > line.h * 5) break;
    const cols = place(line, spans);
    if (!cols) break;
    line.pieces.forEach((p, k) => { const s = spans[cols[k]]; s.x = Math.min(s.x, p.x); s.end = Math.max(s.end, p.end); });
    body.push({ line, cols });
  }
  if (!body.length) return null;

  // Lines of one wrapped cell sit close together. Rows stand further apart, unless every row is a single line.
  const gaps = body.slice(1).map((b, k) => (body[k].line.y - b.line.y) / b.line.h);
  const close = gaps.filter((g) => g < 1.4), tight = close.length, padded = spaced || gaps.some((g) => g >= 1.5);
  const full = body.filter((b) => b.cols.length >= columns.length / 2).length / body.length;
  if (!padded || !tight) {
    // Newspaper columns look like single-line rows too, but their text fills the width of each column.
    const wide = body.flatMap((b) => b.line.pieces.map((p, k) => (p.end - p.x) / (spans[b.cols[k]].end - spans[b.cols[k]].x))).filter((r) => r > 0.85).length;
    const pieces = body.reduce((n, b) => n + b.cols.length, 0), text = body.reduce((n, b) => n + b.line.pieces.reduce((m, p) => m + p.text.length, 0), 0);
    if (wide / pieces > 0.7 && text / pieces > 22) return null;
  }
  // How many lines the first cell of each row has.
  // Two different spacings among close lines mean that some of them are separate rows.
  let rows: string[][] = [], lead: number[] = [], level = !padded || !tight || Math.max(...close) - Math.min(...close) < 0.1;
  body.forEach((b, k) => {
    const first = !k || !padded || gaps[k - 1] >= 1.4;
    if (first) { rows.push(columns.map(() => "")); lead.push(0); }
    if (b.cols.includes(0)) lead[lead.length - 1]++;
    const row = rows.at(-1)!;
    // Every cell of a row starts on its first line. One that starts lower means the rows were cut in the wrong places.
    if (!first && b.cols.some((c) => !row[c])) level = false;
    b.line.pieces.forEach((p, n) => { const c = b.cols[n]; row[c] = join(row[c], p.text, known); });
  });
  // Paragraphs inside a cell can stand as far apart as rows do. Then many "rows" come out nearly empty, and none can be trusted.
  const thin = rows.filter((r) => r.filter(Boolean).length < Math.max(2, columns.length * 0.5)).length;
  // A "row" with little in it and nothing in its first column is the rest of the row above.
  // At the top of a page it may be the rest of a row that began on the page before.
  const loose = rows.slice(on ? 1 : 0).some((r) => !r[0] && r.filter(Boolean).length < Math.max(2, columns.length * 0.5));
  // Rows of a single line each stand evenly. Uneven ones mean that some cell wrapped.
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1], uneven = !padded && gaps.some((g) => Math.abs(g - usual) > usual * 0.08);
  // Rows go on below, but in a shape that does not fit. The part above is then not the whole table.
  const after = lines[i], cutOff = !!after && after.pieces.length >= 2 && lines[i - 1].y - after.y <= Math.max(...gaps, 1.4) * after.h * 1.05;
  let clear = (padded || full >= 0.8) && level && !loose && !uneven && !cutOff && thin <= Math.max(1, rows.length * 0.1);
  if (!clear && !cutOff) {
    const other = aligned(body, columns.length, known);
    if (other) { ({ rows, lead } = other); clear = true; }
  }
  // Enough in every column to be a table, whether or not its rows can be told apart.
  const looks = body.length >= 5 && columns.every((_, c) => body.filter((b) => b.cols.includes(c)).length >= 3);
  return { rows, columns: spans, next: i, lines: body.map((b) => b.line), padded, lead, looks, clear };
}

const same = (a: string[], b: string[]) => a.join("|").toLowerCase().replace(/\s/g, "") === b.join("|").toLowerCase().replace(/\s/g, "");
const flat = (t: string) => t.replace(/\s+/g, " ").trim();

/** Page text with its tables written out one row per line, and the tables themselves. A table may run over several pages. */
export function readTables(pages: Item[][], plain: string[]): { text: string[]; tables: PageTable[]; /** Pages where a table starts that could not be read with certainty. */ unsure: number[] } {
  const done: Open[] = [], text = [...plain], torn: number[] = [];
  let open: Open | null = null;

  const known = new Set(pages.flatMap((p) => p.flatMap((it) => it.str.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])));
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
      if (last && got.padded && !rows[0][0]) rows.shift()!.forEach((c, i) => { last.cells[i] = flat(join(last.cells[i], c, known)); });
      rows.forEach((cells) => table.rows.push({ n: table.rows.length + 2, cells }));
      table.to = page; table.columns = got.columns; table.ended = got.next >= lines.length; table.padded = got.padded; table.lead.push(...got.lead);
      at = got.next;
    };
    // A table that ran to the bottom of the last page may carry on here, with or without its headings again.
    if ((open?.ended || open?.unsure) && open.to === page - 1 && lines.length) {
      const top = cut(lines[0], open.columns), head = same(top.pieces.map((p) => flat(p.text)), open.head), got = place(cut(lines[head ? 1 : 0] ?? lines[0], open.columns), open.columns) ? follow(lines, head ? 1 : 0, open.columns, known, open.padded, true) : null;
      // Half a row, cut off by the end of the page, lacks its first cell. Where first cells wrap too, each half can look like a
      // whole row, so two short first cells on either side of the break are not certain.
      if (got && open.lead.length) { const most = Math.max(...open.lead, ...got.lead); if (open.lead.at(-1)! < most && got.lead[0] && got.lead[0] < most) open.unsure = true; }
      if (got?.clear && !open.unsure) add(open, got, head ? top : null);
      else if (got && open.unsure) { open.to = page; open.ended = got.next >= lines.length; at = got.next; }
      else if (got || head || lines[0].pieces.length >= 2) { open.unsure = true; open.to = page; open.ended = !got || got.next >= lines.length; at = got?.next ?? 1; }
    }
    while (at < lines.length) {
      const line = cut(lines[at], starts(lines.slice(at + 1, at + 13))), names = line.pieces.map((p) => flat(p.text));
      // A line close under another one is the middle of a wrapped cell, not a row of headings.
      const inside = at > 0 && lines[at - 1].y - line.y < Math.max(line.h, lines[at - 1].h) * 1.4;
      if (names.length < 3 || inside) { at++; continue; }
      // More rows in the same columns after something else: the table above may not have ended where it seemed to.
      if (open?.to === page && names.length >= open.head.length - 1 && !same(names, open.head) && place(line, open.columns) && open.rows.some((r) => r.cells.some((c, i) => c && names[i] === c))) { open.unsure = true; at++; continue; }
      const got = at + 1 < lines.length ? follow(lines, at + 1, line.pieces.map((p) => ({ x: p.x, end: p.end })), known) : null;
      // The same shape test that spreadsheets pass: real headings, and enough rows that look like records.
      const fits = got && names.every((n) => n.length <= 60) && findTable([{ n: 1, cells: names }, ...got.rows.map((cells, i) => ({ n: i + 2, cells }))])?.head === names;
      if (got && !got.clear && names.every((n) => n.length <= 60)) {
        // Remembered, so that its next page is not taken for a whole table of its own.
        open = { head: names, columns: got.columns, rows: [], from: page, to: page, ended: got.next >= lines.length, padded: got.padded, lead: got.lead, unsure: true };
        if (fits || got.looks) torn.push(page + 1);
        at = got.next; continue;
      }
      if (!got || !fits) { at++; continue; }
      // A heading does not come back as a value beneath itself. A row of data at the top of a page does.
      if (got.rows.some((r) => r.some((c, i) => c && flat(c) === names[i]))) { at = got.next; continue; }
      open = { head: names, columns: got.columns, rows: [], from: page, to: page, ended: false, padded: false, lead: [], unsure: false };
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
