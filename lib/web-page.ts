/** Brings a web page into the plain form that Word files are turned into, so the same code can read both. */

/** Their contents are not shown to a reader. */
const unseen = new Set(["script", "style", "head", "noscript", "template", "svg", "iframe", "textarea"]);
/** Each of these starts a line of its own. */
const lines = new Set(["div", "section", "article", "header", "footer", "main", "nav", "dt", "dd", "blockquote", "caption", "option", "label", "button", "figcaption", "address", "pre", "p"]);
const kept = new Set(["li", "h1", "h2", "h3", "h4", "h5", "h6"]);

export function tidy(page: string): string {
  const out: string[] = [], tables: { row: boolean; cell: "" | "td" | "th" }[] = [], low = page.toLowerCase();
  // Tags are looked for from left to right, once. When one search finds nothing, the same search later cannot either.
  const none = new Set<string>(), find = (what: string, from: number) => { if (none.has(what)) return -1; const i = low.indexOf(what, from); if (i < 0) none.add(what); return i; };
  let pre = 0, at = 0;
  const text = (t: string) => { if (t) out.push(pre ? t.replace(/\r?\n/g, "<br/>").replace(/\s+/g, " ") : t.replace(/\s+/g, " ")); };
  const endCell = () => { const t = tables.at(-1); if (t?.cell) { out.push(`</${t.cell}>`); t.cell = ""; } };
  const endRow = () => { const t = tables.at(-1); endCell(); if (t?.row) { out.push("</tr>"); t.row = false; } };
  while (at < page.length) {
    const lt = page.indexOf("<", at);
    if (lt < 0) { text(page.slice(at)); break; }
    text(page.slice(at, lt));
    if (low.startsWith("<!--", lt)) { const end = find("-->", lt + 4); if (end < 0) break; at = end + 3; continue; }
    const after = low[lt + 1] ?? "", end = /[a-z/!?]/.test(after) ? find(">", lt) : -1;
    if (end < 0) { out.push("&lt;"); at = lt + 1; continue; }
    at = end + 1;
    if (after === "!" || after === "?") continue;
    const close = after === "/", from = lt + (close ? 2 : 1);
    let to = from; while (to < end && /[a-z0-9-]/.test(low[to])) to++;
    const tag = low.slice(from, to), rest = page.slice(to, end).slice(0, 500).replace(/[<>]/g, " ");
    if (!close && unseen.has(tag)) {
      if (page[end - 1] === "/") continue;
      const stop = find(`</${tag}`, end); if (stop < 0) break;
      const past = page.indexOf(">", stop); if (past < 0) break;
      at = past + 1; continue;
    }
    if (tag === "table") {
      if (!close) { tables.push({ row: false, cell: "" }); out.push("<table>"); } else if (tables.length) { endRow(); tables.pop(); out.push("</table>"); }
    } else if (tag === "tr") { const t = tables.at(-1); endRow(); if (t && !close) { out.push("<tr>"); t.row = true; } }
    else if (tag === "td" || tag === "th") {
      const t = tables.at(-1); endCell();
      if (t && !close) { if (!t.row) { out.push("<tr>"); t.row = true; } out.push(`<${tag}${rest}>`); t.cell = tag; } else if (!t) out.push(" ");
    } else if (tag === "input") { if (/type\s*=\s*["']?checkbox/i.test(rest)) out.push(`<input type="checkbox"${/\bchecked\b/i.test(rest) ? " checked" : ""}>`); }
    else if (lines.has(tag)) { if (tag === "pre") pre = Math.max(0, pre + (close ? -1 : 1)); if (close) out.push("</p>"); else if (tag === "pre") out.push("<p>"); }
    else if (tag === "br") out.push("<br/>");
    else if (kept.has(tag)) out.push(`<${close ? "/" : ""}${tag}>`);
  }
  while (tables.length) { endRow(); tables.pop(); out.push("</table>"); }
  return out.join("");
}
