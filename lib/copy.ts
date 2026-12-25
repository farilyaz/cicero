import crypto from "node:crypto";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { z } from "zod";
import { detail, load, note, stateKey, syncIndex, textKey, textsOf, type State } from "./audits.ts";
import { getFramework } from "./frameworks/index.ts";
import { UserError } from "./llm.ts";
import { storageLeft } from "./spend.ts";
import { remove, writeJson } from "./storage.ts";
import { emptyProfile, profileFields, stageKeys, verdicts, type Verdict } from "./types.ts";

/** Vercel refuses requests and responses over 4.5 MB. */
const LIMIT = 4_000_000, UNPACKED = 60_000_000;

// A copy is an ordinary file that anyone can edit, so nothing in it is trusted. Unknown fields are dropped.
const text = (max = 20_000) => z.string().max(max);
const num = z.number().int().min(0).max(1_000_000_000);
const at = z.string().regex(/^(\d{4}-\d\d-\d\dT[\d:.]+Z)?$/);
const day = z.string().regex(/^(\d{4}-\d\d-\d\d)?$/);
const docId = z.string().regex(/^[0-9a-f]{12}$/);
const verdict = z.enum(Object.keys(verdicts) as [Verdict, ...Verdict[]]);
/** Only embedded images. A web address here would make the server fetch it when it draws the report. */
const logo = z.string().max(700_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/).nullable();
const evidence = z.array(z.object({ chunkId: z.number().int().min(0), documentId: docId, document: text(300), locator: text(300), quote: text() })).max(200);
const graded = { verdict, comment: text(), gap: text(), recommendation: text(), evidence };

const Copy = z.object({
  cicero: z.literal(1),
  state: z.object({
    audit: z.object({
      framework: text(40), auditType: text(100), company: z.string().trim().min(1).max(200),
      profile: z.object({
        ...(Object.fromEntries(profileFields.map(([k]) => [k, text(4000).default("")])) as Record<(typeof profileFields)[number][0], z.ZodDefault<z.ZodString>>),
        attendees: z.array(z.object({ name: text(120), designation: text(160) })).max(60).default([]),
        openingTopics: z.array(text(400)).max(40).default([]), closingTopics: z.array(text(400)).max(40).default([]),
        autofilled: z.array(text(40)).max(60).default([]),
      }),
      run: z.object({
        status: z.enum(["idle", "running", "done", "stopped", "failed"]), startedAt: at, finishedAt: at, error: text(2000), previous: at.optional(),
        stages: z.array(z.object({ key: z.enum(stageKeys), status: z.enum(["waiting", "working", "done", "skipped"]), done: num, total: num })).max(stageKeys.length),
        usage: z.object({ input: num, cached: num, output: num, cost: z.number().min(0), calls: num }),
      }),
      conclusion: z.object({ summary: text(), strengths: z.array(text()).max(40), priorities: z.array(text()).max(40) }).nullable(),
      requests: z.array(z.object({ item: text(500), detail: text(), findings: z.array(num).max(2000) })).max(2000).optional(),
      createdAt: at, updatedAt: at,
    }),
    findings: z.array(z.object({
      id: num, ref: text(200), section: text(500), title: text(1000), question: text(), ...graded,
      source: z.enum(["", "agent", "you", "assistant"]), agentVerdict: verdict, updatedAt: at, checked: z.boolean().optional(),
      action: z.object({ owner: text(120), due: day, fixedOn: day }).optional(), prior: verdict.optional(), home: num.optional(),
      failed: z.object(graded).optional(), documentId: docId.optional(),
    })).max(5000),
    documents: z.array(z.object({
      id: docId, no: num, name: text(300), kind: z.enum(["evidence", "questionnaire"]), size: num, status: z.enum(["ready", "failed"]), error: text(2000),
      pages: num, chars: num, docType: text(200), summary: text(), createdAt: at, questions: num, steering: z.array(text()).max(50).optional(), hash: text(64).optional(), newest: day.optional(),
      edition: z.object({ title: text(200), version: text(40), date: text(10), draft: z.boolean(), parties: z.array(text(200)).max(6).optional(), sample: z.array(z.number().int().min(0).max(0xffffffff)).max(64) }).optional(),
    })).max(1000),
    questions: z.array(z.object({
      id: num, documentId: docId, sheet: text(300), row: num, ref: text(200), question: text(), given: text(), answer: text(),
      status: z.enum(["", "answered", "partial", "contradicted", "no_evidence"]), evidence,
    })).max(10_000),
    activity: z.array(z.object({ id: num, at, actor: text(200), text: text(2000) })).max(60),
    logos: z.object({ body: logo, company: logo }),
    seq: num,
    comparisons: z.array(z.object({ id: num, documentId: docId, documents: z.array(docId).max(100), locator: text(700), text: text() })).max(500).optional(),
    compared: z.boolean().optional(), homed: z.boolean().optional(), swept: z.boolean().optional(),
  }),
  texts: z.record(docId, z.array(z.object({
    locator: text(300), text: z.string().max(200_000),
    head: z.array(text(2000)).max(20_000).optional(), cells: z.array(z.tuple([num, z.array(text(100_000)).max(20_000)])).max(50_000).optional(),
  })).max(9_999)),
});

/** Everything needed to bring an audit back, in one compressed file. */
export async function copyAudit(id: string) {
  const { data: state } = await load(id);
  const filled = state.documents.filter((d) => d.chars), read = await textsOf(id, filled);
  const texts = Object.fromEntries(filled.map((d, i) => [d.id, read[i].map(({ locator, text, head, cells }) => ({ locator, text, head, cells }))]));
  const bytes = await promisify(gzip)(JSON.stringify({ cicero: 1, state, texts }));
  if (bytes.length > LIMIT) throw new UserError("This audit is too large to copy in one file. Download the PDF and the Excel sheet instead.");
  return { bytes, company: state.audit.company };
}

const unusable = () => new UserError("This isn’t a Cicero copy, or it is damaged.");

/** Always makes a new audit, so a copy can never overwrite one that exists. */
export async function restoreAudit(bytes: Buffer) {
  if (bytes.length > LIMIT) throw new UserError("This file is too large to be a Cicero copy.");
  await storageLeft();
  let raw: unknown;
  try { raw = JSON.parse((await promisify(gunzip)(bytes, { maxOutputLength: UNPACKED })).toString("utf8")); } catch { throw unusable(); }
  const parsed = Copy.safeParse(raw);
  if (!parsed.success) {
    console.info("[cicero] refused a copy:", parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.code}`).join("; "));
    throw unusable();
  }
  const { state: s, texts } = parsed.data;
  if (!getFramework(s.audit.framework)) throw unusable();
  const ids = [...s.findings.map((f) => f.id), ...s.questions.map((q) => q.id), ...s.documents.map((d) => d.no)];
  if (new Set(ids).size !== ids.length || new Set(s.documents.map((d) => d.id)).size !== s.documents.length) throw unusable();
  if (s.documents.some((d) => d.chars && !texts[d.id]?.length)) throw unusable();

  const id = crypto.randomBytes(4).toString("hex"), now = new Date().toISOString();
  const { run } = s.audit, pack = crypto.randomBytes(6).toString("hex");
  const state: State = {
    ...s,
    audit: {
      ...s.audit, id, profile: { ...emptyProfile, ...s.audit.profile }, updatedAt: now, createdAt: s.audit.createdAt || now,
      // Nothing is working on the new audit, so one copied mid-run waits to be continued.
      run: run.status === "running" ? { ...run, status: "stopped", finishedAt: now } : run,
    },
    findings: s.findings.map((f) => ({ ...f, auditId: id })),
    documents: s.documents.map((d) => ({ ...d, auditId: id, pack: d.chars ? pack : undefined })),
    seq: s.activity.reduce((n, a) => Math.max(n, a.id), ids.reduce((n, x) => Math.max(n, x), s.seq)),
    lease: { owner: "", until: 0, attempts: 0 },
  };
  note(state, "You", "Restored this audit from a copy");
  const kept = state.documents.filter((d) => d.chars);
  try {
    if (kept.length) await writeJson(textKey(id, pack), Object.fromEntries(kept.map((d) => [d.id, texts[d.id]])), null);
    await writeJson(stateKey(id), state, null);
  } catch (e) {
    await remove([stateKey(id), textKey(id, pack)]).catch(() => {});
    throw e;
  }
  await syncIndex(state);
  return detail(state).audit;
}
