import crypto from "node:crypto";
import path from "node:path";
import type { Chunk } from "./evidence.ts";
import { editionOf, standings } from "./editions.ts";
import { getFramework, type Requirement } from "./frameworks/index.ts";
import { UserError } from "./llm.ts";
import { parseFile, type Part } from "./parse-files.ts";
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
  return { audit: { ...s.audit, logos: { body: !!s.logos.body, company: !!s.logos.company } }, findings: s.findings, documents: s.documents.map(({ edition: _, ...d }) => ({ ...d, standing: old.get(d.id) })), questions: s.questions, activity: s.activity };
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
  await remove([stateKey(id), ...s.documents.map((d) => textKey(id, d.id))]);
  await update<AuditListItem[]>(INDEX, [], (list) => { list.splice(0, list.length, ...list.filter((a) => a.id !== id)); });
}

export async function updateFinding(id: string, findingId: number, o: { verdict?: Verdict; comment?: string; gap?: string; recommendation?: string }, source: "you" | "assistant") {
  if (o.verdict && !(o.verdict in verdicts)) throw new UserError("Unknown verdict.");
  let changed = false;
  const s = await edit(id, (s) => {
    const f = s.findings.find((x) => x.id === findingId);
    if (!f) throw new UserError("That requirement no longer exists.");
    const before = f.verdict;
    f.verdict = o.verdict ?? f.verdict;
    for (const k of ["comment", "gap", "recommendation"] as const) if (typeof o[k] === "string") f[k] = o[k].trim().slice(0, 4000);
    f.source = f.verdict === "PENDING" ? "" : source;
    f.updatedAt = now();
    changed = before !== f.verdict;
    note(s, source === "you" ? "You" : "Assistant", changed ? `Changed ${f.ref} from ${verdicts[before].label} to ${verdicts[f.verdict].label}` : `Edited ${f.ref}`);
  });
  if (changed) await syncIndex(s);
}

/** Saves who will close a gap. This is separate from the verdict, which only evidence or a reviewer changes. */
export async function setAction(id: string, findingId: number, o: { owner?: string; due?: string; fixed?: boolean }, actor = "You") {
  if (o.due && (!/^\d{4}-\d\d-\d\d$/.test(o.due) || Number.isNaN(Date.parse(o.due)))) throw new UserError("Enter the due date as year-month-day.");
  await edit(id, (s) => {
    const f = s.findings.find((x) => x.id === findingId);
    if (!f) throw new UserError("That requirement no longer exists.");
    const old = f.action ?? { owner: "", due: "", fixedOn: "" };
    const next = {
      owner: typeof o.owner === "string" ? o.owner.trim().slice(0, 120) : old.owner, due: typeof o.due === "string" ? o.due : old.due,
      fixedOn: typeof o.fixed === "boolean" ? (o.fixed ? old.fixedOn || now().slice(0, 10) : "") : old.fixedOn,
    };
    // One problem has one fix, so every requirement it breaks gets the same owner and date.
    const all = [f, ...sameFailure(f, s.findings)];
    for (const x of all) x.action = next.owner || next.due || next.fixedOn ? { ...next } : undefined;
    const refs = all.map((x) => x.ref).join(", ");
    note(s, actor, next.fixedOn && !old.fixedOn ? `Marked ${refs} as fixed` : !f.action ? `Cleared the action for ${refs}` : `Assigned ${refs}${next.owner ? ` to ${next.owner}` : ""}${next.due ? `, due ${next.due}` : ""}`);
  });
}

/** Reads the file, keeps its text and lets the file itself go. */
export async function addDocument(id: string, name: string, bytes: Buffer, kind: "auto" | "evidence" | "questionnaire", transcribe: (name: string, bytes: Buffer, pages: number[]) => Promise<{ parts: Part[]; unsure: number[] }>): Promise<Doc> {
  const { data: before } = await load(id);
  if (before.audit.run.status === "running") throw new UserError("Wait for the audit to finish, or stop it, before adding files.");
  await storageLeft();
  const hash = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 32);
  const twin = before.documents.find((d) => d.hash === hash && d.status === "ready");
  if (twin) throw new UserError(`This is the same file as ${twin.name}, which is already here.`);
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
  const doc: Doc = {
    id: docId, auditId: id, no: 0, name: safe, hash, kind: parsed.kind, size: bytes.length, status: chars || parsed.questions.length ? "ready" : "failed",
    error: chars || parsed.questions.length ? [
      parsed.note ?? "",
      missed.length ? `No text could be read on page ${missed.join(", ")}. If it matters, upload a clearer copy.` : "",
      unsure.length ? `A table on ${place} ${unsure.slice(0, 12).join(", ")}${unsure.length > 12 ? " and others" : ""} was read as plain text, because its rows could not be told apart for certain. To have every row checked, upload it as an Excel file.` : "",
    ].filter(Boolean).join(" ") : parsed.scanned.length ? "This scan could not be read. Try a clearer copy." : "No text found in this file.", pages: parsed.pages, chars, docType: "", summary: "", createdAt: now(), questions: parsed.questions.length,
    edition: parsed.kind === "evidence" && parts.length && !/\.eml$/i.test(safe) ? editionOf(parts) : undefined,
  };
  // Each part is numbered within its file.
  if (parts.length > COMPARISONS) throw new UserError("This file holds more text than Cicero can read. Split it into smaller files.");
  if (parts.length) await writeJson(textKey(id, docId), parts, null);
  try {
    await edit(id, (s) => {
      doc.no = ++s.seq;
      s.documents.push(doc);
      for (const q of parsed.questions) s.questions.push({ id: ++s.seq, documentId: docId, ...q, answer: "", status: "", evidence: [] });
      if (s.audit.framework === "custom" && parsed.kind === "questionnaire")
        addRequirements(s, parsed.questions.map((q, i) => ({ ref: q.ref || `Q${i + 1}`, section: q.sheet, title: q.question.length > 90 ? q.question.slice(0, 87) + "…" : q.question, question: q.question })), docId);
      note(s, "You", `Added ${safe}${parsed.questions.length ? ` with ${parsed.questions.length} questions` : ""}`);
    });
  } catch (e) { await remove([textKey(id, docId)]); throw e; }
  return doc;
}

export async function removeDocument(id: string, docId: string) {
  await edit(id, (s) => {
    const doc = s.documents.find((d) => d.id === docId);
    if (!doc) throw new UserError("That file no longer exists.");
    s.documents = s.documents.filter((d) => d.id !== docId);
    s.questions = s.questions.filter((q) => q.documentId !== docId);
    s.findings = s.findings.filter((f) => f.documentId !== docId);
    s.comparisons = s.comparisons?.filter((c) => !c.documents.includes(docId));
    note(s, "You", `Removed ${doc.name}`);
  });
  await remove([textKey(id, docId)]);
}

/** Document text never changes after upload, so these reads can use the cache. */
export async function documentText(id: string, doc: Doc): Promise<Chunk[]> {
  if (!doc.chars) return [];
  const r = await readJson<Part[]>(textKey(id, doc.id), false);
  // Auditing without a file that should be there would look like a real result.
  if (!r) throw new UserError(`The stored text of ${doc.name} is missing. Remove that file and upload it again.`);
  return r.data.map((c, i) => ({ ...c, id: doc.no * 10_000 + i, document_id: doc.id, name: doc.name }));
}
export const allText = async (s: State) => [...(await Promise.all(s.documents.map((d) => documentText(s.audit.id, d)))).flat(), ...compared(s)];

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
