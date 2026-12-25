import type JSZip from "jszip";
import { sound } from "./safe.ts";

/**
 * Writes into the text of a Word file what a reader sees around it: clause numbers, edits that nobody has accepted, comments
 * and struck-out words. The library that reads the file leaves these out, which can turn a proposal into a policy.
 */

const attr = (xml: string, name: string) => new RegExp(`\\bw:${name}="([^"]*)"`).exec(xml)?.[1];
const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const textIn = (xml: string) => [...xml.matchAll(/<w:(?:t|delText)(?: [^>]*)?>([^<]*)<\/w:(?:t|delText)>/g)].map((m) => m[1]).join("");
/** A setting such as <w:strike/> is on unless it says otherwise. */
const on = (xml: string, name: string) => { const m = new RegExp(`<w:${name}(?: w:val="([^"]*)")? ?/>`).exec(xml); return !!m && !/^(0|false|off)$/.test(m[1] ?? ""); };

const roman = (n: number) => [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]].reduce((s, [v, r]) => { while (n >= +v) { s += r; n -= +v; } return s; }, "");
const letters = (n: number) => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
const write = (n: number, format: string) => format === "lowerLetter" ? letters(n) : format === "upperLetter" ? letters(n).toUpperCase() : format === "lowerRoman" ? roman(n) : format === "upperRoman" ? roman(n).toUpperCase()
  : format === "decimalZero" ? String(n).padStart(2, "0") : String(n);

type Level = { start: number; format: string; text: string; style?: string };

/** Returns the number that Word would print in front of each paragraph, called in the order of the document. */
function numbering(numbers: string, styles: string): (pPr: string) => string {
  const levels = (xml: string) => new Map([...xml.matchAll(/<w:lvl [^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/g)].map(([, i, x]): [number, Level] => {
    const of = (tag: string) => attr(new RegExp(`<w:${tag} [^>]*>`).exec(x)?.[0] ?? "", "val");
    return [+i, { start: +(of("start") ?? 1), format: of("numFmt") ?? "decimal", text: of("lvlText") ?? "", style: of("pStyle") }];
  }));
  const abstracts = new Map([...numbers.matchAll(/<w:abstractNum [^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)].map((m) => [m[1], { levels: levels(m[2]), link: attr(/<w:numStyleLink [^>]*>/.exec(m[2])?.[0] ?? "", "val") }]));
  const nums = new Map([...numbers.matchAll(/<w:num [^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)].map((m) => [m[1], {
    abstract: attr(/<w:abstractNumId [^>]*>/.exec(m[2])?.[0] ?? "", "val") ?? "",
    restarts: new Map([...m[2].matchAll(/<w:lvlOverride [^>]*w:ilvl="(\d+)"[^>]*>\s*<w:startOverride [^>]*w:val="(\d+)"/g)].map((o) => [+o[1], +o[2]])),
  }]));
  const byStyle = new Map([...styles.matchAll(/<w:style [^>]*w:styleId="([^"]*)"[^>]*>([\s\S]*?)<\/w:style>/g)].map((m) => [m[1], { num: /<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(m[2])?.[1], based: attr(/<w:basedOn [^>]*>/.exec(m[2])?.[0] ?? "", "val") }]));
  const of = (numPr: string, tag: string) => attr(new RegExp(`<w:${tag} [^>]*>`).exec(numPr)?.[0] ?? "", "val");
  const counts = new Map<string, number[]>(), begun = new Set<string>();

  return (pPr) => {
    const style = attr(/<w:pStyle [^>]*>/.exec(pPr)?.[0] ?? "", "val"), own = /<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(pPr)?.[1];
    let id = own && of(own, "numId"), level = own && of(own, "ilvl");
    for (let s = style, hops = 0; s && hops < 10 && (id === undefined || level === undefined); s = byStyle.get(s)?.based, hops++) {
      const inherited = byStyle.get(s)?.num;
      if (inherited) { id ??= of(inherited, "numId"); level ??= of(inherited, "ilvl"); }
    }
    const num = id && id !== "0" ? nums.get(id) : undefined;
    if (!num) return "";
    let key = num.abstract, list = abstracts.get(key);
    if (list?.link) { const real = nums.get(of(byStyle.get(list.link)?.num ?? "", "numId") ?? ""); if (real) { key = real.abstract; list = abstracts.get(key); } }
    if (!list) return "";
    const at = level !== undefined ? +level : [...list.levels].find(([, l]) => l.style && l.style === style)?.[0] ?? 0, now = list.levels.get(at);
    if (!now) return "";
    const seen = counts.get(key) ?? [];
    if (!begun.has(id!)) { begun.add(id!); for (const [l, start] of num.restarts) { seen[l] = start - 1; seen.length = Math.max(seen.length, l + 1); } }
    for (let l = 0; l < at; l++) seen[l] ??= list.levels.get(l)?.start ?? 1;
    seen[at] = (seen[at] ?? now.start - 1) + 1;
    seen.length = at + 1;
    counts.set(key, seen);
    if (now.format === "bullet") return "• ";
    if (now.format === "none") return "";
    const label = now.text.replace(/%(\d)/g, (_, l) => write(seen[+l - 1] ?? 1, list.levels.get(+l - 1)?.format ?? "decimal")).trim();
    return label && `${label} `;
  };
}

/** Changes the file in place, and says whether it holds edits that nobody has accepted. */
export async function showMarkup(zip: JSZip): Promise<{ changed: string }> {
  const file = async (name: string) => sound((await zip.file(`word/${name}.xml`)?.async("string")) ?? "");
  let xml = await file("document");
  const styles = await file("styles");

  const comments = new Map([...(await file("comments")).matchAll(/<w:comment ([^>]*)>([\s\S]*?)<\/w:comment>/g)].map((m) => [attr(m[1], "id"), { by: attr(m[1], "author"), text: m[2].split("</w:p>").map(textIn).join(" ").replace(/\s+/g, " ").trim() }]));
  xml = xml.replace(/<w:commentReference [^>]*\/>/g, (m) => { const c = comments.get(attr(m, "id")); return c?.text ? `<w:t xml:space="preserve"> [comment${c.by ? ` by ${c.by}` : ""}: ${c.text}]</w:t>` : ""; });

  // Struck-out and hidden words. A run around a text box holds other runs, so it is left alone.
  xml = xml.replace(/<w:r(?: [^>]*)?>((?:(?!<w:r[ >])[\s\S])*?)<\/w:r>/g, (whole) => {
    const look = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(whole)?.[1] ?? "";
    const how = on(look, "strike") || on(look, "dstrike") ? "struck out" : on(look, "vanish") ? "hidden" : "";
    return how && textIn(whole).trim() ? whole.replace(/(<w:t(?: [^>]*)?>)([^<]*)<\/w:t>/g, (_, open, t) => (t.trim() ? `<w:t xml:space="preserve">[${how}: ${t}]</w:t>` : `${open}${t}</w:t>`)) : whole;
  });

  const authors = new Map<string, number>();
  let latest = "", edits = 0;
  const note = (attrs: string) => { const by = attr(attrs, "author") || "an unnamed person", on = (attr(attrs, "date") ?? "").slice(0, 10); edits++; authors.set(by, (authors.get(by) ?? 0) + 1); if (on > latest) latest = on; };
  xml = xml.replace(/<w:(del|moveFrom)( (?:[^>]*[^/>])?)>([\s\S]*?)<\/w:\1>/g, (_, _tag, attrs, inner) => { const t = textIn(inner); if (!t.trim()) return ""; note(attrs); return run(`[deleted, not accepted: ${t}]`); });
  xml = xml.replace(/<w:(ins|moveTo)( (?:[^>]*[^/>])?)>([\s\S]*?)<\/w:\1>/g, (_, _tag, attrs, inner) => { if (!textIn(inner).trim()) return inner; note(attrs); return `${run("[added, not accepted: ")}${inner}${run("]")}`; });

  // An earlier style, kept with a tracked change, has numbers of its own.
  xml = xml.replace(/<w:pPrChange[ >][\s\S]*?<\/w:pPrChange>/g, "");
  const numbers = await file("numbering"), label = numbering(numbers, styles);
  xml = xml.replace(/(<w:p(?: [^>]*[^/>])?>)(\s*<w:pPr>[\s\S]*?<\/w:pPr>)?/g, (_, open, pPr = "") => {
    const n = label(pPr);
    return open + pPr.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/, "") + (n ? run(n.replace(/[<>&]/g, "")) : "");
  });

  // The numbers are in the text now. Left as lists, nested items would run together.
  zip.file("word/document.xml", xml);
  if (numbers) zip.file("word/numbering.xml", numbers.replace(/<w:pStyle [^>]*\/>/g, ""));
  if (styles) zip.file("word/styles.xml", styles.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/g, ""));
  return { changed: edits ? `This document has ${edits} tracked change${edits === 1 ? "" : "s"} that nobody has accepted, by ${[...authors.keys()].slice(0, 5).join(", ")}${latest ? `, the latest on ${latest}` : ""}. The wording is not final.` : "" };
}

/** Joins marks that Word had cut up because the words were formatted in pieces. */
export const joinMarks = (text: string) => text.replace(/(\[(struck out|hidden|added, not accepted|deleted, not accepted): [^[\]]*)\](\s*)\[\2: (?=[^[\]]*\])/g, "$1$3").replace(/(\[(struck out|hidden|added, not accepted|deleted, not accepted): [^[\]]*)\](\s*)\[\2: /g, "$1$3");
