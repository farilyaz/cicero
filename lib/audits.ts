import crypto from "node:crypto";
import path from "node:path";
import type { Chunk } from "./evidence.ts";
import { editionOf, newestDate, standings } from "./editions.ts";
import { getFramework, type Requirement } from "./frameworks/index.ts";
import { UserError } from "./llm.ts";
import { parseFile, type Part } from "./parse-files.ts";
import type { ParsedQuestion } from "./workbooks.ts";
import { storageLeft } from "./spend.ts";
import { readJson, remove, update, writeJson } from "./storage.ts";
import {
  type Audit, type AuditDetail, type AuditListItem, type Activity, type Doc, type Finding, type Profile, type Question, type Verdict,
  auditTypes, countVerdicts, emptyProfile, idleRun, profileFields, sameFailure, verdicts,
} from "./types.ts";

/** Everything about one audit except document text, kept in a single file so each change is one write. */
export type State = {
  audit: Omit<Audit, "logos">; findings: Finding[]; documents: Doc[]; questions: Question[]; activity: Activity[];
  logos: { body: string | null; company: string | null }; seq: number;
  /** Who is running the audit right now, and until when that claim holds. */
  lease: { owner: string; until: number; attempts: number };
  /** What comparing the company's tables showed. Each is stored as a part of the first file it is about. */
  comparisons?: { id: number; documentId: string; documents: string[]; locator: string; text: string }[];
  /** False until this run has compared the tables. */
  compared?: boolean;
  /** False until this run has settled where each failure is reported. */
  homed?: boolean;
  /** False until this run has looked for failures nobody reported. */
  swept?: boolean;
};

/** Part numbers from here up belong to comparisons, not to the file's own text. */
export const COMPARISONS = 9_900;
export const compared = (s: State): Chunk[] => (s.comparisons ?? []).flatMap((c) => {
  const doc = s.documents.find((d) => d.id === c.documentId);
  return doc ? [{ id: c.id, document_id: doc.id, name: doc.name, locator: c.locator, text: c.text }] : [];
});

const INDEX = "index.json";
const ID = /^[0-9a-f]{8}$/;
export const stateKey = (id: string) => { if (!ID.test(id)) throw new UserError("That audit no longer exists."); return `audits/${id}/state.json`; };
export const textKey = (id: string, doc: string) => `audits/${id}/text/${doc}.json`;
/** Where a file's text is kept. Files that were added together share one. */
export const textFile = (id: string, d: Pick<Doc, "id" | "pack">) => textKey(id, d.pack ?? d.id);
const now = () => new Date().toISOString();
const gone = () => new UserError("That audit no longer exists.");

export async function load(id: string) {
  const s = await readJson<State>(stateKey(id));
  if (!s) throw gone();
  return s;
}

export function note(s: State, actor: string, text: string) {
  s.activity.unshift({ id: ++s.seq, at: now(), actor, text });
  s.activity.length = Math.min(s.activity.length, 60);
}

/** All changes made outside a run go through here. A run is the only writer while it works. */
async function edit(id: string, change: (s: State) => void): Promise<State> {
  const r = await update<State>(stateKey(id), null, (s) => {
    if (s.audit.run.status === "running") throw new UserError("Wait for the audit to finish, or stop it, before making changes.");
    change(s);
    s.audit.updatedAt = now();
  });
  if (!r) throw gone();
  return r.data;
}

const summary = (s: State): AuditListItem => ({
  id: s.audit.id, company: s.audit.company, framework: s.audit.framework, auditType: s.audit.auditType,
  status: s.audit.run.status, counts: countVerdicts(s.findings), createdAt: s.audit.createdAt,
});
export const syncIndex = (s: State) => update<AuditListItem[]>(INDEX, [], (list) => {
  const i = list.findIndex((a) => a.id === s.audit.id);
  if (i >= 0) list[i] = summary(s); else list.unshift(summary(s));
});
export const listAudits = async () => (await readJson<AuditListItem[]>(INDEX))?.data ?? [];

export function detail(s: State): AuditDetail {
  const old = standings(s.documents);
  return { audit: { ...s.audit, logos: { body: !!s.logos.body, company: !!s.logos.company } }, findings: s.findings, documents: s.documents.map(({ edition: _, pack: __, ...d }) => ({ ...d, standing: old.get(d.id) })), questions: s.questions, activity: s.activity };
}
export const getDetail = async (id: string) => detail((await load(id)).data);

function addRequirements(s: State, list: Requirement[], documentId?: string) {
  for (const r of list) s.findings.push({ ...blank, id: ++s.seq, auditId: s.audit.id, ...r, documentId });
}
export const blank = { verdict: "PENDING", agentVerdict: "PENDING", comment: "", gap: "", recommendation: "", evidence: [], source: "", updatedAt: "", checked: false } satisfies Partial<Finding>;

export async function createAudit(o: { framework: string; company: string; auditType?: string; leaveOut?: string[]; profile?: Partial<Profile> }, actor = "You") {
  const f = getFramework(o.framework);
  if (!f) throw new UserError("Unknown standard.");
  const company = String(o.company ?? "").trim().slice(0, 200);
  if (!company) throw new UserError("Enter the company name.");
  await storageLeft();
  const out = (f.optional ?? []).filter((x) => o.leaveOut?.includes(x.key));
  const at = now();
  const s: State = {
    audit: {
      id: crypto.randomBytes(4).toString("hex"), framework: f.id, auditType: o.auditType && auditTypes.includes(o.auditType) ? o.auditType : auditTypes[0],
      company, profile: { ...emptyProfile, ...cleanProfile(o.profile ?? {}) }, run: idleRun, conclusion: null, createdAt: at, updatedAt: at,
    },
    findings: [], documents: [], questions: [], activity: [], logos: { body: null, company: null }, seq: 0, lease: { owner: "", until: 0, attempts: 0 },
  };
  addRequirements(s, f.requirements.filter((r) => !out.some((x) => x.test(r))));
  note(s, actor, `Created the ${f.short} audit for ${company}`);
  await writeJson(stateKey(s.audit.id), s, null);
  await syncIndex(s);
  return detail(s).audit;
}

function cleanProfile(p: Partial<Profile>): Partial<Profile> {
  const out: Partial<Profile> = {};
  for (const [key] of profileFields) if (typeof p[key] === "string") out[key] = p[key].trim().slice(0, 4000);
  if (Array.isArray(p.attendees)) out.attendees = p.attendees.slice(0, 60).map((a) => ({ name: String(a.name ?? "").slice(0, 120), designation: String(a.designation ?? "").slice(0, 160) }));
  for (const key of ["openingTopics", "closingTopics"] as const) if (Array.isArray(p[key])) out[key] = p[key].map(String).slice(0, 40);
  return out;
}

export function setProfile(s: State, p: Partial<Profile>, autofill = false) {
  const old = s.audit.profile, patch = cleanProfile(p);
  s.audit.profile = {
    ...old, ...patch,
    autofilled: autofill ? [...new Set([...old.autofilled, ...Object.keys(patch)])] : old.autofilled.filter((k) => !(k in patch) || patch[k as "scope"] === old[k as "scope"]),
  };
}

export async function updateAudit(id: string, o: { company?: string; auditType?: string; profile?: Partial<Profile> }, actor = "You") {
  let renamed = false;
  const s = await edit(id, (s) => {
    const company = o.company?.trim().slice(0, 200) || s.audit.company;
    const type = o.auditType && auditTypes.includes(o.auditType) ? o.auditType : s.audit.auditType;
    renamed = company !== s.audit.company || type !== s.audit.auditType;
    Object.assign(s.audit, { company, auditType: type });
    setProfile(s, o.profile ?? {});
    note(s, actor, "Updated report details");
  });
  if (renamed) await syncIndex(s);
}

export async function deleteAudit(id: string) {
  const { data: s } = await load(id);
  await remove([stateKey(id), ...new Set(s.documents.map((d) => textFile(id, d)))]);
  await update<AuditListItem[]>(INDEX, [], (list) => { list.splice(0, list.length, ...list.filter((a) => a.id !== id)); });
}

export type FindingChange = { verdict?: Verdict; comment?: string; gap?: string; recommendation?: string };
export const updateFinding = (id: string, findingId: number, o: FindingChange, source: "you" | "assistant") => updateFindings(id, [findingId], o, source);

/** Makes the same change to every one of these requirements, or to none, with a single write. */
export async function updateFindings(id: string, findingIds: number[], o: FindingChange, source: "you" | "assistant") {
  if (o.verdict && !Object.hasOwn(verdicts, o.verdict)) throw new UserError("Unknown verdict.");
  let changed = false;
  const s = await edit(id, (s) => {
    const list = findingIds.map((n) => { const f = s.findings.find((x) => x.id === n); if (!f) throw new UserError("That requirement no longer exists."); return f; });
    const moved = list.filter((f) => o.verdict && f.verdict !== o.verdict).map((f) => f.ref), from = list[0]?.verdict;
    for (const f of list) {
      f.verdict = o.verdict ?? f.verdict;
      for (const k of ["comment", "gap", "recommendation"] as const) if (typeof o[k] === "string") f[k] = o[k].trim().slice(0, 4000);
      f.source = f.verdict === "PENDING" ? "" : source;
      f.updatedAt = now();
    }
    changed = moved.length > 0;
    const named = (refs: string[]) => `${refs.slice(0, 8).join(", ")}${refs.length > 8 ? ` and ${refs.length - 8} more` : ""}`;
    note(s, source === "you" ? "You" : "Assistant", !changed ? `Edited ${named(list.map((f) => f.ref))}` : list.length === 1 ? `Changed ${moved[0]} from ${verdicts[from].label} to ${verdicts[o.verdict!].label}` : `Changed ${named(moved)} to ${verdicts[o.verdict!].label}`);
  });
  if (changed) await syncIndex(s);
}

/** Saves who will close a gap. This is separate from the verdict, which only evidence or a reviewer changes. */
export const setAction = (id: string, findingId: number, o: { owner?: string; due?: string; fixed?: boolean }, actor = "You") => setActions(id, [findingId], o, actor);
export async function setActions(id: string, findingIds: number[], o: { owner?: string; due?: string; fixed?: boolean }, actor = "You") {
  if (o.due && (!/^\d{4}-\d\d-\d\d$/.test(o.due) || Number.isNaN(Date.parse(o.due)))) throw new UserError("Enter the due date as year-month-day.");
  await edit(id, (s) => {
    const settled = new Set<number>();
    for (const n of findingIds) {
      const f = s.findings.find((x) => x.id === n);
      if (!f) throw new UserError("That requirement no longer exists.");
      if (settled.has(n)) continue;
      const old = f.action ?? { owner: "", due: "", fixedOn: "" };
      const next = {
        owner: typeof o.owner === "string" ? o.owner.trim().slice(0, 120) : old.owner, due: typeof o.due === "string" ? o.due : old.due,
        fixedOn: typeof o.fixed === "boolean" ? (o.fixed ? old.fixedOn || now().slice(0, 10) : "") : old.fixedOn,
      };
      // One problem has one fix, so every requirement it breaks gets the same owner and date.
      const all = [f, ...sameFailure(f, s.findings)];
      for (const x of all) { x.action = next.owner || next.due || next.fixedOn ? { ...next } : undefined; settled.add(x.id); }
      const refs = all.map((x) => x.ref).join(", ");
      note(s, actor, next.fixedOn && !old.fixedOn ? `Marked ${refs} as fixed` : !f.action ? `Cleared the action for ${refs}` : `Assigned ${refs}${next.owner ? ` to ${next.owner}` : ""}${next.due ? `, due ${next.due}` : ""}`);
    }
  });
}

/** Reads the file, keeps its text and lets the file itself go. */
type Transcribe = (name: string, bytes: Buffer, pages: number[]) => Promise<{ parts: Part[]; unsure: number[] }>;
type Upload = { name: string; bytes: Buffer };
type Read = { doc: Doc; parts: Part[]; questions: ParsedQuestion[] };
export type Added = { name: string; doc?: Doc; error?: string; /** Has scanned pages, so it must be sent again by itself. */ alone?: boolean };
class Alone extends Error {}

async function readUpload(id: string, { name, bytes }: Upload, hash: string, kind: "auto" | "evidence" | "questionnaire", transcribe: Transcribe): Promise<Read> {
  const safe = path.basename(name).slice(0, 200) || "file";
  const parsed = await parseFile(safe, bytes, kind);
  // A scan that came back as nothing but [illegible] marks was not read.
  const read = parsed.scanned.length ? await transcribe(safe, bytes, parsed.scanned) : { parts: [], unsure: [] };
  const unsure = [...(parsed.unsure ?? []), ...read.unsure].sort((a, b) => a - b), place = /\.pptx$/i.test(safe) ? "slide" : "page";
  const scans = read.parts.filter((p) => /[\p{L}\p{N}]/u.test(p.text.replace(/\[illegible\]/gi, "")));
  const pageOf = (p: Part) => Number(/\d+/.exec(p.locator)?.[0] ?? 0);
  const parts = scans.length ? [...parsed.parts, ...scans].sort((a, b) => pageOf(a) - pageOf(b)) : parsed.parts;
  const missed = parsed.scanned.filter((n) => !scans.some((p) => pageOf(p) === n));
  const docId = crypto.randomBytes(6).toString("hex");
  const chars = parts.reduce((n, p) => n + p.text.length, 0);
  const added = now();
  const doc: Doc = {
    newest: chars ? newestDate(safe, parts, added) : undefined,
    id: docId, auditId: id, no: 0, name: safe, hash, kind: parsed.kind, size: bytes.length, status: chars || parsed.questions.length ? "ready" : "failed",
    error: chars || parsed.questions.length ? [
      parsed.note ?? "",
      missed.length ? `No text could be read on page ${missed.join(", ")}. If it matters, upload a clearer copy.` : "",
      unsure.length ? `A table on ${place} ${unsure.slice(0, 12).join(", ")}${unsure.length > 12 ? " and others" : ""} was read as plain text, because its rows could not be told apart for certain. To have every row checked, upload it as an Excel file.` : "",
    ].filter(Boolean).join(" ") : parsed.scanned.length ? "This scan could not be read. Try a clearer copy." : "No text found in this file.", pages: parsed.pages, chars, docType: "", summary: "", createdAt: added, questions: parsed.questions.length,
    edition: parsed.kind === "evidence" && parts.length && !/\.(eml|msg)$/i.test(safe) ? editionOf(parts) : undefined,
  };
  // Each part is numbered within its file.
  if (parts.length > COMPARISONS) throw new UserError("This file holds more text than Cicero can read. Split it into smaller files.");
  return { doc, parts, questions: parsed.questions };
}

/** Adds files together, so that a folder of them costs two storage writes and not two for each. One bad file does not stop the others. */
export async function addDocuments(id: string, files: Upload[], kind: "auto" | "evidence" | "questionnaire", transcribe: Transcribe): Promise<Added[]> {
  const { data: before } = await load(id);
  if (before.audit.run.status === "running") throw new UserError("Wait for the audit to finish, or stop it, before adding files.");
  await storageLeft();
  const out: Added[] = files.map((f) => ({ name: f.name })), read: (Read | undefined)[] = [], hashes = new Map<string, string>();
  for (const d of before.documents) if (d.hash && d.status === "ready") hashes.set(d.hash, d.name);
  const todo = files.map((f, i) => {
    const hash = crypto.createHash("sha256").update(f.bytes).digest("hex").slice(0, 32), twin = hashes.get(hash);
    if (twin) out[i].error = `This is the same file as ${twin}, which is already here.`; else hashes.set(hash, f.name);
    return { f, i, hash };
  }).filter(({ i }) => !out[i].error);
  // AI reads scans slowly. Several in one request could run out of time, and then every file in it would be lost.
  const reader: Transcribe = files.length > 1 ? async () => { throw new Alone(); } : transcribe;
  await Promise.all(Array.from({ length: Math.min(3, todo.length) }, async () => {
    for (let t; (t = todo.shift()); ) {
      try { read[t.i] = await readUpload(id, t.f, t.hash, kind, reader); } catch (e) {
        if (e instanceof Alone) { out[t.i].alone = true; continue; }
        if (!(e instanceof UserError)) console.error("[cicero] could not read a file:", e instanceof Error ? e.message : e);
        out[t.i].error = e instanceof Error ? e.message : "This file could not be read.";
      }
    }
  }));
  const good = read.filter((r) => r !== undefined), texts = good.filter((r) => r.parts.length);
  if (!good.length) return out;
  const pack = crypto.randomBytes(6).toString("hex");
  for (const { doc } of texts) doc.pack = pack;
  if (texts.length) await writeJson(textKey(id, pack), Object.fromEntries(texts.map((r) => [r.doc.id, r.parts])), null);
  try {
    await edit(id, (s) => {
      for (const { doc, questions } of good) {
        doc.no = ++s.seq;
        s.documents.push(doc);
        for (const q of questions) s.questions.push({ id: ++s.seq, documentId: doc.id, ...q, answer: "", status: "", evidence: [] });
        if (s.audit.framework === "custom" && doc.kind === "questionnaire")
          addRequirements(s, questions.map((q, i) => ({ ref: q.ref || `Q${i + 1}`, section: q.sheet, title: q.question.length > 90 ? q.question.slice(0, 87) + "…" : q.question, question: q.question })), doc.id);
        if (good.length <= 5) note(s, "You", `Added ${doc.name}${questions.length ? ` with ${questions.length} questions` : ""}`);
      }
      if (good.length > 5) note(s, "You", `Added ${good.length} files: ${good.slice(0, 3).map((r) => r.doc.name).join(", ")} and ${good.length - 3} more`);
    });
  } catch (e) { if (texts.length) await remove([textKey(id, pack)]); throw e; }
  read.forEach((r, i) => { if (r) out[i].doc = r.doc; });
  return out;
}

export async function addDocument(id: string, name: string, bytes: Buffer, kind: "auto" | "evidence" | "questionnaire", transcribe: Transcribe): Promise<Doc> {
  const [r] = await addDocuments(id, [{ name, bytes }], kind, transcribe);
  if (!r.doc) throw new UserError(r.error!);
  return r.doc;
}

export async function removeDocument(id: string, docId: string) {
  let key = "";
  const left = await edit(id, (s) => {
    const doc = s.documents.find((d) => d.id === docId);
    if (!doc) throw new UserError("That file no longer exists.");
    key = textFile(id, doc);
    s.documents = s.documents.filter((d) => d.id !== docId);
    s.questions = s.questions.filter((q) => q.documentId !== docId);
    s.findings = s.findings.filter((f) => f.documentId !== docId);
    s.comparisons = s.comparisons?.filter((c) => !c.documents.includes(docId));
    note(s, "You", `Removed ${doc.name}`);
  });
  // Files that were added together share one file of text.
  if (!left.documents.some((d) => textFile(id, d) === key)) await remove([key]);
}

/** Document text never changes after upload, so these reads can use the cache. */
export async function textsOf(id: string, docs: Doc[]): Promise<Chunk[][]> {
  const files = new Map<string, Promise<{ data: Part[] | Record<string, Part[]> } | null>>();
  for (const d of docs) if (d.chars && !files.has(textFile(id, d))) files.set(textFile(id, d), readJson(textFile(id, d), false));
  return Promise.all(docs.map(async (doc) => {
    if (!doc.chars) return [];
    const data = (await files.get(textFile(id, doc)))?.data, parts = Array.isArray(data) ? data : data?.[doc.id];
    // Auditing without a file that should be there would look like a real result.
    if (!parts) throw new UserError(`The stored text of ${doc.name} is missing. Remove that file and upload it again.`);
    return parts.map((c, i) => ({ ...c, id: doc.no * 10_000 + i, document_id: doc.id, name: doc.name }));
  }));
}
export const documentText = async (id: string, doc: Doc): Promise<Chunk[]> => (await textsOf(id, [doc]))[0];
export const allText = async (s: State) => [...(await textsOf(s.audit.id, s.documents)).flat(), ...compared(s)];

export async function saveLogo(id: string, which: "body" | "company", bytes: Buffer | null) {
  let uri: string | null = null;
  if (bytes) {
    const type = bytes.subarray(0, 4).toString("hex") === "89504e47" ? "image/png" : bytes.subarray(0, 2).toString("hex") === "ffd8" ? "image/jpeg" : null;
    if (!type) throw new UserError("Logos must be PNG or JPEG images.");
    if (bytes.length > 500_000) throw new UserError("Logos must be smaller than 500 KB.");
    uri = `data:${type};base64,${bytes.toString("base64")}`;
  }
  await edit(id, (s) => { s.logos[which] = uri; });
}
