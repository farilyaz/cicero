import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { all, dataDir, get, run, transaction } from "./db.ts";
import { getFramework, type Requirement } from "./frameworks/index.ts";
import { extOf, parseFile } from "./parse-files.ts";
import { UserError } from "./llm.ts";
import {
  type Activity, type Audit, type AuditDetail, type AuditListItem, type Conclusion, type Doc, type Evidence, type Finding,
  type Profile, type Question, type Run, type Verdict, auditTypes, countVerdicts, emptyProfile, idleRun, profileFields, verdicts,
} from "./types.ts";

type Row = Record<string, string | number | null>;
const now = () => new Date().toISOString();
const live = globalThis as unknown as { __ciceroRuns?: Map<string, AbortController> };
/** Audits running in this process. A run marked running but missing here was cut off by a restart. */
export const running = (live.__ciceroRuns ??= new Map());

function toAudit(r: Row): Audit {
  const state = JSON.parse(r.run as string) as Run;
  if (state.status === "running" && !running.has(r.id as string)) state.status = "interrupted";
  return {
    id: r.id as string, framework: r.framework as string, auditType: r.audit_type as string, company: r.company as string,
    profile: { ...emptyProfile, ...JSON.parse(r.profile as string) }, run: state,
    conclusion: r.conclusion ? (JSON.parse(r.conclusion as string) as Conclusion) : null,
    createdAt: r.created_at as string, updatedAt: r.updated_at as string,
    logos: { body: !!r.logo_body, company: !!r.logo_company },
  };
}
const toFinding = (r: Row): Finding => ({
  id: r.id as number, auditId: r.audit_id as string, ref: r.ref as string, section: r.section as string, title: r.title as string,
  question: r.question as string, verdict: r.verdict as Verdict, comment: r.comment as string, gap: r.gap as string,
  recommendation: r.recommendation as string, evidence: JSON.parse(r.evidence as string) as Evidence[],
  source: r.source as Finding["source"], agentVerdict: r.agent_verdict as Verdict, updatedAt: r.updated_at as string,
});
const toDoc = (r: Row): Doc => ({
  id: r.id as string, auditId: r.audit_id as string, name: r.name as string, kind: r.kind as Doc["kind"], size: r.size as number,
  status: r.status as Doc["status"], error: r.error as string, pages: r.pages as number, chars: r.chars as number,
  docType: r.doc_type as string, summary: r.summary as string, createdAt: r.created_at as string, questions: (r.questions as number) ?? 0,
});
const toQuestion = (r: Row): Question => ({
  id: r.id as number, documentId: r.document_id as string, sheet: r.sheet as string, row: r.row as number, ref: r.ref as string,
  question: r.question as string, given: r.given as string, answer: r.answer as string, status: r.status as Question["status"],
  evidence: JSON.parse(r.evidence as string) as Evidence[],
});

export function getAudit(id: string): Audit {
  const row = get<Row>("SELECT * FROM audits WHERE id = ?", id);
  if (!row) throw new UserError("That audit no longer exists.");
  return toAudit(row);
}
export const getFindings = (id: string) => all<Row>("SELECT * FROM findings WHERE audit_id = ? ORDER BY id", id).map(toFinding);
export const getDocuments = (id: string) =>
  all<Row>("SELECT d.*, (SELECT count(*) FROM questions q WHERE q.document_id = d.id) questions FROM documents d WHERE audit_id = ? ORDER BY created_at, name", id).map(toDoc);
export const getQuestions = (id: string) => all<Row>("SELECT * FROM questions WHERE audit_id = ? ORDER BY id", id).map(toQuestion);
export const getActivity = (id: string, limit = 60) => all<Activity>("SELECT id, at, actor, text FROM activity WHERE audit_id = ? ORDER BY id DESC LIMIT ?", id, limit);

export const getDetail = (id: string): AuditDetail => ({
  audit: getAudit(id), findings: getFindings(id), documents: getDocuments(id), questions: getQuestions(id), activity: getActivity(id),
});

export function listAudits(): AuditListItem[] {
  return all<Row>("SELECT * FROM audits ORDER BY created_at DESC").map((r) => ({
    ...toAudit(r),
    counts: countVerdicts(all<{ verdict: Verdict }>("SELECT verdict FROM findings WHERE audit_id = ?", r.id)),
    documents: get<{ n: number }>("SELECT count(*) n FROM documents WHERE audit_id = ?", r.id)!.n,
  }));
}

export function log(auditId: string, actor: string, text: string) {
  run("INSERT INTO activity(audit_id, at, actor, text) VALUES(?,?,?,?)", auditId, now(), actor, text);
}
const touch = (id: string) => run("UPDATE audits SET updated_at = ? WHERE id = ?", now(), id);

function insertRequirements(auditId: string, list: Requirement[], documentId: string | null) {
  for (const r of list)
    run("INSERT INTO findings(audit_id, document_id, ref, section, title, question) VALUES(?,?,?,?,?,?)", auditId, documentId, r.ref, r.section, r.title, r.question);
}

export function createAudit(o: { framework: string; company: string; auditType?: string; leaveOut?: string[]; profile?: Partial<Profile> }, actor = "You"): Audit {
  const f = getFramework(o.framework);
  if (!f) throw new UserError("Unknown standard.");
  const company = o.company?.trim();
  if (!company) throw new UserError("Enter the company name.");
  const out = (f.optional ?? []).filter((x) => o.leaveOut?.includes(x.key));
  const id = crypto.randomUUID().slice(0, 8);
  const at = now();
  transaction(() => {
    run("INSERT INTO audits(id, framework, audit_type, company, profile, run, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?)",
      id, f.id, o.auditType && auditTypes.includes(o.auditType) ? o.auditType : auditTypes[0], company.slice(0, 200),
      JSON.stringify({ ...emptyProfile, ...cleanProfile(o.profile ?? {}) }), JSON.stringify(idleRun), at, at);
    insertRequirements(id, f.requirements.filter((r) => !out.some((x) => x.test(r))), null);
    log(id, actor, `Created the ${f.short} audit for ${company}`);
  });
  return getAudit(id);
}

function cleanProfile(p: Partial<Profile>): Partial<Profile> {
  const out: Partial<Profile> = {};
  for (const [key] of profileFields) if (typeof p[key] === "string") out[key] = p[key].trim().slice(0, 4000);
  if (Array.isArray(p.attendees)) out.attendees = p.attendees.slice(0, 60).map((a) => ({ name: String(a.name ?? "").slice(0, 120), designation: String(a.designation ?? "").slice(0, 160) }));
  for (const key of ["openingTopics", "closingTopics"] as const) if (Array.isArray(p[key])) out[key] = p[key].map(String).slice(0, 40);
  return out;
}

export function updateAudit(id: string, o: { company?: string; auditType?: string; profile?: Partial<Profile> }, autofill = false) {
  const audit = getAudit(id);
  const patch = cleanProfile(o.profile ?? {});
  const profile = { ...audit.profile, ...patch };
  profile.autofilled = autofill
    ? [...new Set([...audit.profile.autofilled, ...Object.keys(patch)])]
    : audit.profile.autofilled.filter((k) => !(k in patch) || patch[k as "scope"] === audit.profile[k as "scope"]);
  const type = o.auditType && auditTypes.includes(o.auditType) ? o.auditType : audit.auditType;
  run("UPDATE audits SET company = ?, audit_type = ?, profile = ?, updated_at = ? WHERE id = ?", o.company?.trim().slice(0, 200) || audit.company, type, JSON.stringify(profile), now(), id);
  return getAudit(id);
}

export function deleteAudit(id: string) {
  getAudit(id);
  running.get(id)?.abort();
  run("DELETE FROM audits WHERE id = ?", id);
  fs.rmSync(path.join(dataDir, "files", id), { recursive: true, force: true });
}

export const saveRun = (id: string, r: Run) => run("UPDATE audits SET run = ?, updated_at = ? WHERE id = ?", JSON.stringify(r), now(), id);
export const saveConclusion = (id: string, c: Conclusion | null) => run("UPDATE audits SET conclusion = ? WHERE id = ?", c && JSON.stringify(c), id);

export function updateFinding(auditId: string, findingId: number, o: { verdict?: Verdict; comment?: string; gap?: string; recommendation?: string }, source: "you" | "assistant") {
  const row = get<Row>("SELECT * FROM findings WHERE id = ? AND audit_id = ?", findingId, auditId);
  if (!row) throw new UserError("That requirement no longer exists.");
  const f = toFinding(row);
  if (o.verdict && !(o.verdict in verdicts)) throw new UserError("Unknown verdict.");
  const text = (v: string | undefined, old: string) => (typeof v === "string" ? v.trim().slice(0, 4000) : old);
  const verdict = o.verdict ?? f.verdict;
  run("UPDATE findings SET verdict = ?, comment = ?, gap = ?, recommendation = ?, source = ?, updated_at = ? WHERE id = ?",
    verdict, text(o.comment, f.comment), text(o.gap, f.gap), text(o.recommendation, f.recommendation), verdict === "PENDING" ? "" : source, now(), findingId);
  const actor = source === "you" ? "You" : "Assistant";
  log(auditId, actor, verdict !== f.verdict ? `Changed ${f.ref} from ${verdicts[f.verdict].label} to ${verdicts[verdict].label}` : `Edited ${f.ref}`);
  touch(auditId);
}

export function saveAgentFinding(findingId: number, o: { verdict: Verdict; comment: string; gap: string; recommendation: string; evidence: Evidence[] }) {
  // The source check stops a run from overwriting a change made while it was working.
  run(`UPDATE findings SET verdict = ?, agent_verdict = ?, comment = ?, gap = ?, recommendation = ?, evidence = ?, source = 'agent', updated_at = ?
       WHERE id = ? AND source NOT IN ('you','assistant')`,
    o.verdict, o.verdict, o.comment, o.gap, o.recommendation, JSON.stringify(o.evidence), now(), findingId);
}

export async function addDocument(auditId: string, name: string, bytes: Buffer, kind: "auto" | "evidence" | "questionnaire"): Promise<Doc> {
  const audit = getAudit(auditId);
  if (running.has(auditId)) throw new UserError("Wait for the audit to finish, or stop it, before adding files.");
  const id = crypto.randomUUID().slice(0, 12);
  const safe = path.basename(name).slice(0, 200) || "file";
  const custom = audit.framework === "custom";
  const parsed = await parseFile(safe, bytes, kind);
  const dir = path.join(dataDir, "files", auditId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Stored under a generated name, so an uploaded file name never becomes a path.
  const file = path.join(dir, `${id}.${extOf(safe).replace(/[^a-z0-9]/g, "")}`);
  fs.writeFileSync(file, bytes, { mode: 0o600 });
  transaction(() => {
    const chars = parsed.parts.reduce((n, p) => n + p.text.length, 0);
    const empty = !parsed.needsOcr && !chars && !parsed.questions.length;
    run("INSERT INTO documents(id, audit_id, name, kind, size, path, status, error, pages, chars, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
      id, auditId, safe, parsed.kind, bytes.length, file, empty ? "failed" : parsed.needsOcr ? "needs_ocr" : "ready", empty ? "No text found in this file." : "", parsed.pages, chars, now());
    saveChunks(auditId, id, parsed.needsOcr ? [] : parsed.parts);
    for (const q of parsed.questions)
      run("INSERT INTO questions(audit_id, document_id, sheet, row, answer_col, ref, question, given) VALUES(?,?,?,?,?,?,?,?)", auditId, id, q.sheet, q.row, q.answerCol, q.ref, q.question, q.given);
    if (custom && parsed.kind === "questionnaire")
      insertRequirements(auditId, parsed.questions.map((q, i) => ({ ref: q.ref || `Q${i + 1}`, section: q.sheet, title: q.question.length > 90 ? q.question.slice(0, 87) + "…" : q.question, question: q.question })), id);
    log(auditId, "You", `Added ${safe}${parsed.questions.length ? ` with ${parsed.questions.length} questions` : ""}`);
    touch(auditId);
  });
  return getDocuments(auditId).find((d) => d.id === id)!;
}

export function saveChunks(auditId: string, documentId: string, parts: { locator: string; text: string }[]) {
  for (const p of parts) run("INSERT INTO chunks(audit_id, document_id, locator, text) VALUES(?,?,?,?)", auditId, documentId, p.locator, p.text);
}

export function removeDocument(auditId: string, documentId: string) {
  if (running.has(auditId)) throw new UserError("Wait for the audit to finish, or stop it, before removing files.");
  const row = get<Row>("SELECT name, path FROM documents WHERE id = ? AND audit_id = ?", documentId, auditId);
  if (!row) throw new UserError("That file no longer exists.");
  transaction(() => {
    run("DELETE FROM findings WHERE document_id = ? AND audit_id = ?", documentId, auditId);
    run("DELETE FROM documents WHERE id = ?", documentId);
    log(auditId, "You", `Removed ${row.name}`);
    touch(auditId);
  });
  fs.rmSync(row.path as string, { force: true });
}

export function documentFile(auditId: string, documentId: string) {
  const row = get<Row>("SELECT name, path FROM documents WHERE id = ? AND audit_id = ?", documentId, auditId);
  if (!row) throw new UserError("That file no longer exists.");
  return { name: row.name as string, path: row.path as string };
}

export function saveLogo(auditId: string, which: "body" | "company", bytes: Buffer | null) {
  getAudit(auditId);
  const col = which === "body" ? "logo_body" : "logo_company";
  let uri: string | null = null;
  if (bytes) {
    const type = bytes.subarray(0, 4).toString("hex") === "89504e47" ? "image/png" : bytes.subarray(0, 2).toString("hex") === "ffd8" ? "image/jpeg" : null;
    if (!type) throw new UserError("Logos must be PNG or JPEG images.");
    if (bytes.length > 2_000_000) throw new UserError("Logos must be smaller than 2 MB.");
    uri = `data:${type};base64,${bytes.toString("base64")}`;
  }
  run(`UPDATE audits SET ${col} = ?, updated_at = ? WHERE id = ?`, uri, now(), auditId);
}
export const getLogos = (auditId: string) =>
  get<{ body: string | null; company: string | null }>("SELECT logo_body body, logo_company company FROM audits WHERE id = ?", auditId)!;
