import assert from "node:assert/strict";
import { test } from "node:test";
import { join, readTables, type Item } from "../lib/pdf-tables.ts";

const X = [50, 200, 300, 420];
/** One line of a page: text at each column, 10 points high. */
const line = (y: number, cells: string[], xs = X): Item[] => cells.flatMap((str, i) => (str ? [{ str, x: xs[i], y, w: str.length * 5, h: 10, eol: i === cells.length - 1 }] : []));
const page = (rows: string[][], top = 700, step = 18) => rows.flatMap((r, i) => line(top - i * step, r));
const read = (pages: Item[][]) => readTables(pages, pages.map((p) => p.map((i) => i.str + (i.eol ? "\n" : "")).join("")));
const HEAD = ["Supplier", "Risk", "Signed", "Reviewed"];
const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [`Firm ${from + i}`, "Low", from + i === 4 ? "" : "2025-02-10", `2026-01-${10 + i}`]);

test("an empty cell in a PDF table stays in its own column", () => {
  const r = read([page([HEAD, ...rows(1, 6)])]);
  assert.match(r.text[0], /Firm 4 \| Low \| \(blank\) \| 2026-01-13/);
  assert.deepEqual(r.tables[0].table.rows[3].cells, ["Firm 4", "Low", "", "2026-01-13"]);
});

test("a table that runs over pages is one table, without the page headers and footers", () => {
  const furniture = (n: number) => [...line(800, ["Acme Ltd", "Confidential", `Page ${n} of 2`]), ...line(30, ["Acme Ltd", "Internal", "Security"])];
  const r = read([[...page([HEAD, ...rows(1, 6)]), ...furniture(1)], [...page([HEAD, ...rows(7, 12)]), ...furniture(2)]]);
  assert.equal(r.tables.length, 1);
  assert.deepEqual([r.tables[0].from, r.tables[0].to, r.tables[0].table.rows.length], [1, 2, 12]);
  assert.match(r.text[1], /Confidential/);
});

test("a wrapped cell is one value, not two rows", () => {
  const items = [HEAD, ...rows(1, 4)].flatMap((r, i) => [...line(700 - i * 30, r), ...(i ? line(688 - i * 30, ["Holdings", "", "", ""]) : [])]);
  assert.deepEqual(read([items]).tables[0].table.rows.map((r) => r.cells[0]), ["Firm 1 Holdings", "Firm 2 Holdings", "Firm 3 Holdings", "Firm 4 Holdings"]);
});

test("a table that cannot be read with certainty is not counted, on any of its pages", () => {
  // A second paragraph inside a cell stands as far away as the next row does.
  const torn = [HEAD, ...rows(1, 3), ["", "", "", "See note"], ...rows(5, 7)];
  const r = read([page(torn), page([HEAD, ...rows(8, 14)])]);
  assert.equal(r.tables.length, 0);
  assert.deepEqual(r.unsure, [1]);
  assert.match(r.text[0], /See note/); assert.match(r.text[1], /Firm 14/);
});

test("ordinary text and newspaper columns are left exactly as they were", () => {
  const prose = Array.from({ length: 20 }, (_, i) => line(700 - i * 12, ["Access is given to people who need it for work and is reviewed."])).flat();
  const news = Array.from({ length: 20 }, (_, i) => line(700 - i * 12, ["Every owner reviews access", "Each manager checks access", "All staff report incidents"], [50, 210, 370])).flat();
  const r = read([prose, news]);
  assert.deepEqual([r.tables.length, r.unsure.length], [0, 0]);
  assert.equal(r.text[0], prose.map((i) => i.str + "\n").join(""));
  assert.equal(r.text[1], news.map((i) => i.str + (i.eol ? "\n" : "")).join(""));
});

test("a page of rows without headings is not given a row of data as its headings", () => {
  const r = read([page(rows(20, 30))]);
  assert.equal(r.tables.length, 0);
  assert.match(r.text[0], /Firm 20/);
});

/** Lays out cells the way browsers and Excel do: every column wraps on its own and is placed within its row. */
function laid(rows: string[][][], how: "top" | "middle" | "bottom", x = [50, 130, 300]): Item[] {
  let y = 700; const out: Item[] = [];
  for (const row of rows) {
    const most = Math.max(...row.map((c) => c.length));
    row.forEach((lines, c) => lines.forEach((str, i) => {
      const down = how === "top" ? i : how === "bottom" ? most - lines.length + i : (most - lines.length) / 2 + i;
      out.push({ str, x: x[c], y: y - down * 11, w: str.length * 5, h: 10, eol: true });
    }));
    y -= most * 11 + 5;
  }
  return out;
}
const head = [["Item"], ["Notes"], ["Owner"]];
const some = [[["Laptop 1"], ["kept in the", "server room", "at night"], ["Ann"]], [["Laptop 2"], ["shared by", "two people"], ["Bo"]], [["Laptop 3"], ["on loan"], []], [["Laptop 4"], ["has no lock", "on it"], ["Cy"]]];

test("cells may be centred or stand on the bottom line of their row", () => {
  for (const how of ["top", "middle", "bottom"] as const) {
    const { tables } = readTables([laid([head, ...some], how)], [""]);
    assert.deepEqual(tables[0]?.table.rows.map((r) => r.cells), [["Laptop 1", "kept in the server room at night", "Ann"], ["Laptop 2", "shared by two people", "Bo"], ["Laptop 3", "on loan", ""], ["Laptop 4", "has no lock on it", "Cy"]], how);
  }
});

test("columns that stand close together stay apart", () => {
  const rows = [["Item", "Amount", "Risk"], ["Laptop 1", "10", "Low"], ["Laptop 22", "1,200", "High"], ["Laptop 3", "", "Low"], ["Laptop 44", "9", "High"]];
  const items = rows.flatMap((r, i) => r.map((str, c) => ({ str, x: [50, 100, 135][c], y: 700 - i * 18, w: str.length * 5, h: 10, eol: false })));
  assert.deepEqual(readTables([items], [""]).tables[0]?.table.rows.map((r) => r.cells), rows.slice(1));
});

test("a row cut in two by the page break, first cell and all, is not counted as two", () => {
  const row = (n: number) => [["Laptop", `${n}`], ["in the", "office"], ["Ann", "Smith"]], all = laid([head, ...[1, 2, 3, 4, 5, 6, 7].map(row)], "top");
  const first = all.filter((i) => i.y > 625), rest = all.filter((i) => i.y <= 625).map((i) => ({ ...i, y: i.y + 75 }));
  const { tables, unsure } = readTables([first, rest], ["", ""]);
  assert.equal(tables.length, 0); assert.deepEqual(unsure, [1]);
});

test("a word split at the end of a line is put together again", () => {
  const known = new Set(["nobody", "follow", "up"]);
  assert.equal(join("because no-", "body came", known), "because nobody came");
  assert.equal(join("a follow-", "up visit", known), "a follow-up visit");
  assert.equal(join("SRV-", "12", known), "SRV-12");
  assert.equal(join("pre-", "and post-checks", known), "pre- and post-checks");
  assert.equal(join("end -", "start", known), "end - start");
});
