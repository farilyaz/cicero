import crypto from "node:crypto";
import { blank, detail, load, note, stateKey, syncIndex, textKey, textsOf, type State } from "./audits.ts";
import { newestDate } from "./editions.ts";
import { UserError } from "./llm.ts";
import { storageLeft } from "./spend.ts";
import { remove, writeJson } from "./storage.ts";
import { auditTypes, idleRun, type Profile } from "./types.ts";

/** Details that describe one visit, not the company. */
const visit = {
  auditDate: "", preparedDate: "", reviewedDate: "", nextAuditType: "", nextAuditDate: "",
  manDaysAdequate: "", changeEmployees: "", changeScope: "", changeOther: "", attendees: [], openingTopics: [], closingTopics: [],
} satisfies Partial<Profile>;

/** Starts a new audit from a finished one: same company, files and requirements, with every result open again. The old audit is only read. */
export async function followUp(id: string, actor = "You") {
  const { data: old } = await load(id);
  if (old.audit.run.status !== "done") throw new UserError("Finish this audit before starting a follow-up from it.");
  await storageLeft();
  const next = crypto.randomBytes(4).toString("hex"), pack = crypto.randomBytes(6).toString("hex"), at = new Date().toISOString();
  const filled = old.documents.filter((d) => d.chars), texts = await textsOf(id, filled);
  if (texts.some((t) => !t.length)) throw new UserError("Some of this audit’s files could not be read. Try again.");
  const { profile, framework, company, auditType } = old.audit, planned = profile.nextAuditType.trim().toLowerCase();
  const s: State = {
    audit: {
      id: next, framework, company, auditType: auditTypes.find((t) => t.toLowerCase() === planned) ?? auditType,
      profile: { ...profile, ...structuredClone(visit) }, run: { ...idleRun, previous: old.audit.run.finishedAt || undefined }, conclusion: null, createdAt: at, updatedAt: at,
    },
    findings: old.findings.map((f) => {
      const { id, ref, section, title, question, documentId, action } = f;
      // A person's decision that something does not apply still stands. Every other result has to be proven again.
      const ruledOut = f.verdict === "NA" && (f.source === "you" || f.source === "assistant");
      return { ...structuredClone(blank), id, auditId: next, ref, section, title, question, documentId, action, prior: f.verdict, ...(ruledOut ? { verdict: f.verdict, comment: f.comment, source: f.source, agentVerdict: f.agentVerdict, updatedAt: f.updatedAt } : {}) };
    }),
    // Files added before Cicero looked for dates get one now, so that old records stand out.
    documents: old.documents.map((d) => ({ ...d, auditId: next, pack: d.chars ? pack : undefined, newest: d.newest ?? (d.chars ? newestDate(d.name, texts[filled.indexOf(d)], d.createdAt || at) : undefined) })),
    questions: old.questions.map((q) => ({ ...q, answer: "", status: "", evidence: [] })),
    activity: [], logos: old.logos, seq: old.seq, lease: { owner: "", until: 0, attempts: 0 },
  };
  note(s, actor, `Started this follow-up from the ${old.audit.auditType.toLowerCase()} of ${(old.audit.run.finishedAt || old.audit.createdAt).slice(0, 10)}`);
  try {
    if (filled.length) await writeJson(textKey(next, pack), Object.fromEntries(filled.map((d, i) => [d.id, texts[i].map(({ locator, text, head, cells }) => ({ locator, text, head, cells }))])), null);
    await writeJson(stateKey(next), s, null);
  } catch (e) {
    await remove([stateKey(next), textKey(next, pack)]).catch(() => {});
    throw e;
  }
  await syncIndex(s);
  return detail(s).audit;
}
