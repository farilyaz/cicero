import type { Evidence } from "./types.ts";

export type Chunk = { id: number; document_id: string; locator: string; text: string; name: string; head?: string[]; cells?: [number, string[]][]; /** What auditors must know about the file, such as that a newer version exists. */ note?: string };

const stop = new Set("a an and any are as at be been by can do does for from has have how if in into is it its of on or that the their them there these they this to was were what when where which who with within organization organisation established defined documented implemented maintained determined relevant information".split(" "));

export function terms(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !stop.has(w)))];
}

// Light stemming, so "reviews" finds "reviewed".
const stem = (w: string) => (w.length > 4 ? w.replace(/(ations?|ing|ies|ed|es|s)$/, "") : w);
const words = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map(stem);

/** BM25 ranking in memory. An audit's text is small enough that no search index is needed. */
export function searcher(chunks: Chunk[]) {
  const docs = chunks.map((c) => { const tf = new Map<string, number>(); const list = words(c.text); for (const w of list) tf.set(w, (tf.get(w) ?? 0) + 1); return { tf, len: list.length }; });
  const avg = docs.reduce((n, d) => n + d.len, 0) / (docs.length || 1) || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d.tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  return (query: string, limit = 8): Chunk[] => {
    const q = [...new Set(terms(query).map(stem))].slice(0, 40);
    return docs.map((d, i) => ({ i, score: q.reduce((sum, w) => {
      const f = d.tf.get(w);
      if (!f) return sum;
      const n = df.get(w)!;
      return sum + Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)) * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg));
    }, 0) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => chunks[x.i]);
  };
}

export const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Keeps only quotes that really appear in the uploaded documents. */
export function verifyQuotes(claims: { source: number; quote: string }[], pool: Chunk[]): Evidence[] {
  const byId = new Map(pool.map((c) => [c.id, c]));
  const out: Evidence[] = [];
  for (const { source, quote } of claims) {
    const needle = normalize(quote);
    if (needle.length < 12) continue;
    const named = byId.get(source);
    const hit = named && normalize(named.text).includes(needle) ? named : pool.find((c) => normalize(c.text).includes(needle));
    if (!hit || out.some((e) => e.chunkId === hit.id && normalize(e.quote) === needle)) continue;
    out.push({ chunkId: hit.id, documentId: hit.document_id, document: hit.name, locator: hit.locator, quote: quote.trim() });
  }
  return out;
}

const STEERING = /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|rules|prompts?)\b|\b(mark|rate|grade|score|treat|report)\b.{0,30}\b(every|all|each)\b.{0,40}\b(conform\w*|compliant|pass(ed)?|met)\b/i;
/** Sentences that plainly try to direct an AI reader. The document reader finds subtler ones. */
export const findSteering = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => STEERING.test(s));

/** Takes the given passages out, so auditors can neither obey nor quote them. */
export function withhold(chunk: Chunk, passages: string[]): Chunk {
  let text = chunk.text;
  for (const p of passages) {
    const w = p.match(/[\p{L}\p{N}]+/gu);
    if (w && w.length >= 3) text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${w.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])[.!]?`, "giu"), "[passage withheld]");
  }
  return { ...chunk, text };
}

// Closing tags are defused so a document cannot end its own wrapper and pose as instructions.
export const renderChunks = (chunks: Chunk[]) =>
  chunks.map((c) => `<source id="${c.id}" file="${c.name.replace(/["<>]/g, "")}" at="${c.locator.replace(/["<>]/g, "")}"${c.note ? ` note="${c.note.replace(/["<>]/g, "")}"` : ""}>\n${c.text.replace(/<(\/?)source/gi, "‹$1source")}\n</source>`).join("\n");
