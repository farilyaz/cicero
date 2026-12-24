import { all } from "./db.ts";
import type { Evidence } from "./types.ts";

export type Chunk = { id: number; document_id: string; locator: string; text: string; name: string };

const cols = "c.id, c.document_id, c.locator, c.text, d.name";
export const allChunks = (auditId: string) =>
  all<Chunk>(`SELECT ${cols} FROM chunks c JOIN documents d ON d.id = c.document_id WHERE c.audit_id = ? ORDER BY d.created_at, d.id, c.id`, auditId);

const stop = new Set("a an and any are as at be been by can do does for from has have how if in into is it its of on or that the their them there these they this to was were what when where which who with within organization organisation established defined documented implemented maintained determined relevant information".split(" "));

export function terms(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !stop.has(w)))];
}

export function search(auditId: string, query: string, limit = 8): Chunk[] {
  const words = terms(query).slice(0, 40);
  if (!words.length) return [];
  return all<Chunk>(
    `SELECT ${cols} FROM chunks_fts f JOIN chunks c ON c.id = f.rowid JOIN documents d ON d.id = c.document_id
     WHERE chunks_fts MATCH ? AND c.audit_id = ? ORDER BY bm25(chunks_fts) LIMIT ?`,
    words.map((w) => `"${w}"`).join(" OR "), auditId, limit);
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

// Closing tags are defused so a document cannot end its own wrapper and pose as instructions.
export const renderChunks = (chunks: Chunk[]) =>
  chunks.map((c) => `<source id="${c.id}" file="${c.name.replace(/["<>]/g, "")}" at="${c.locator.replace(/["<>]/g, "")}">\n${c.text.replace(/<(\/?)source/gi, "‹$1source")}\n</source>`).join("\n");
