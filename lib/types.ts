import type { Edition, Standing } from "./editions.ts";
export type Verdict = "PENDING" | "C" | "O" | "NC_MINOR" | "NC_MAJOR" | "NE" | "NA";

export const verdicts: Record<Verdict, { code: string; label: string; help: string }> = {
  C: { code: "C", label: "Conforms", help: "Evidence shows the requirement is met" },
  O: { code: "O", label: "Improvement", help: "Met, with an opportunity for improvement" },
  NC_MINOR: { code: "NC", label: "Minor NC", help: "A document shows an isolated failure" },
  NC_MAJOR: { code: "NC", label: "Major NC", help: "Absent, or failing across the system" },
  NE: { code: "NE", label: "Not evidenced", help: "Nothing in the documents shows this either way" },
  NA: { code: "NA", label: "Not applicable", help: "Excluded with a reason" },
  PENDING: { code: "–", label: "Not assessed", help: "Waiting for the audit to run" },
};
export const verdictOrder: Verdict[] = ["NC_MAJOR", "NC_MINOR", "NE", "O", "C", "NA", "PENDING"];

export type Evidence = { chunkId: number; documentId: string; document: string; locator: string; quote: string };

/** due and fixedOn are YYYY-MM-DD, or empty. */
export type Action = { owner: string; due: string; fixedOn: string };
export const needsAction = (v: Verdict) => v === "NC_MAJOR" || v === "NC_MINOR" || v === "NE" || v === "O";
export const today = () => new Date().toLocaleDateString("en-CA");
export const isOpen = (f: Finding) => needsAction(f.verdict) && !!f.action && !f.action.fixedOn;
export const isOverdue = (f: Finding, day = today()) => isOpen(f) && !!f.action!.due && f.action!.due < day;

export type Finding = {
  id: number; auditId: string; ref: string; section: string; title: string; question: string;
  verdict: Verdict; comment: string; gap: string; recommendation: string; evidence: Evidence[];
  /** Who set the current verdict. Reruns never overwrite "you" or "assistant". */
  source: "" | "agent" | "you" | "assistant";
  agentVerdict: Verdict; updatedAt: string;
  /** Set once the second reviewer has looked, so a continued run does not look twice. */
  checked?: boolean;
  /** Who closes the gap and by when. People set this, and audit runs leave it alone. */
  action?: Action;
  /** Id of the finding whose requirement names this failure most directly. */
  home?: number;
  /** The verdict before the latest run, to show what changed. */
  prior?: Verdict;
  /** A proven failure from before a check of the gaps, held until that check has finished with it. */
  failed?: Pick<Finding, "verdict" | "comment" | "gap" | "recommendation" | "evidence">;
  /** The question sheet this requirement came from, in custom audits. */
  documentId?: string;
};

export type Doc = {
  id: string; auditId: string; /** Position, used to number passages. */ no: number; name: string; kind: "evidence" | "questionnaire"; size: number;
  status: "ready" | "failed"; error: string; pages: number; chars: number;
  docType: string; summary: string; createdAt: string; questions: number;
  /** Passages that try to tell the auditor what to conclude. They are withheld from the auditors. */
  steering?: string[];
  /** Fingerprint of the file, to catch the same one uploaded twice. */
  hash?: string;
  /** The stored file of text it shares with the files that were added with it. */
  pack?: string;
  /** The newest date in the file, up to the day it was added. Empty when the file does not make it clear. */
  newest?: string;
  /** What the file says about its own version. Kept on the server. */
  edition?: Edition;
  /** Set when another file is, or may be, the version in force. Worked out when the audit is read. */
  standing?: Standing;
};

export type Question = {
  id: number; documentId: string; sheet: string; row: number; ref: string; question: string;
  given: string; answer: string; status: "" | "answered" | "partial" | "contradicted" | "no_evidence"; evidence: Evidence[];
};

export type Attendee = { name: string; designation: string };

export type Profile = {
  address: string; siteAddress: string; employees: string; users: string; servers: string; workstations: string;
  email: string; phone: string; representative: string; scope: string; eaCode: string; exclusions: string;
  brief: string; objective: string; auditTeam: string; auditDate: string;
  leadAuditor: string; preparedDate: string; reviewer: string; reviewedDate: string; auditBody: string;
  nextAuditType: string; nextAuditDate: string;
  manDaysAdequate: string; changeEmployees: string; changeScope: string; changeOther: string;
  attendees: Attendee[]; openingTopics: string[]; closingTopics: string[];
  /** Fields Cicero filled from the documents, so people can check them. */
  autofilled: string[];
};

export const emptyProfile: Profile = {
  address: "", siteAddress: "", employees: "", users: "", servers: "", workstations: "", email: "", phone: "",
  representative: "", scope: "", eaCode: "", exclusions: "", brief: "", objective: "", auditTeam: "", auditDate: "",
  leadAuditor: "", preparedDate: "", reviewer: "", reviewedDate: "", auditBody: "", nextAuditType: "", nextAuditDate: "",
  manDaysAdequate: "", changeEmployees: "", changeScope: "", changeOther: "",
  attendees: [], openingTopics: [], closingTopics: [], autofilled: [],
};

/** Text fields that can be edited by hand, by the assistant, or filled from documents. */
export const profileFields = [
  ["address", "Address"], ["siteAddress", "Site address"], ["employees", "Employees"], ["users", "Users"],
  ["servers", "Servers"], ["workstations", "Workstations"], ["email", "Email"], ["phone", "Telephone"],
  ["representative", "Management representative"], ["scope", "Scope"], ["eaCode", "EA code or technical category"],
  ["exclusions", "Exclusions"], ["brief", "About the organization"], ["objective", "Audit objective"],
  ["auditTeam", "Audit team"], ["auditDate", "Audit date"], ["leadAuditor", "Lead auditor"],
  ["preparedDate", "Report prepared on"], ["reviewer", "Reviewed by"], ["reviewedDate", "Reviewed on"],
  ["auditBody", "Audit body"], ["nextAuditType", "Next audit type"], ["nextAuditDate", "Next audit date"],
  ["manDaysAdequate", "Quoted man-days adequate"], ["changeEmployees", "Change in employees since last audit"],
  ["changeScope", "Change in scope since last audit"], ["changeOther", "Other changes since last audit"],
] as const;
export type ProfileField = (typeof profileFields)[number][0];

export const auditTypes = ["Gap assessment", "Stage 1 audit", "Stage 2 audit", "1st surveillance audit", "2nd surveillance audit", "Recertification audit", "Internal audit"];

export const openingTopics = [
  "Introduction of the audit team and their roles",
  "Introduction of company staff",
  "Confirm confidentiality, information security and agreement of participants to the audit plan",
  "Confirm the assessment standard, audit objectives and criteria",
  "Confirm sites, employees, working hours and major changes within the company",
  "Confirm the audit plan, closing meeting time and any interim meetings",
  "Confirm the scope of registration",
  "Confirm the status of findings from the previous audit, if applicable",
  "Confirm the client will be kept informed of progress and concerns",
  "Explain audit methods, sampling, grading of findings and reporting",
  "Confirm the status of the company's management system",
  "Confirm guides and office facilities are available",
  "Invite questions",
];
export const closingTopics = [
  "Thank the client for their assistance and co-operation",
  "Confirm the assessment standard and scope",
  "Confirm confidentiality and information security",
  "Explain that the assessment was based on a sample",
  "Explain nonconformities, how to address them and the consequences of not doing so",
  "Invite the client to discuss the nonconformities",
  "Explain the recommendation, and the complaints and appeals process",
  "Explain and agree the corrective action process",
  "Explain surveillance arrangements",
  "Obtain client signature on reports",
];

export const stageKeys = ["read", "audit", "challenge", "questionnaire", "conclude"] as const;
export type StageKey = (typeof stageKeys)[number];
export const stageInfo: Record<StageKey, { agent: string; doing: string }> = {
  read: { agent: "Document reader", doing: "Reads and classifies every file" },
  audit: { agent: "Control auditors", doing: "Test each requirement against the evidence" },
  challenge: { agent: "Second reviewer", doing: "Grades everything again separately and settles any disagreement" },
  questionnaire: { agent: "Questionnaire agent", doing: "Answers uploaded question sheets" },
  conclude: { agent: "Lead auditor", doing: "Writes the conclusion" },
};
export type Stage = { key: StageKey; status: "waiting" | "working" | "done" | "skipped"; done: number; total: number };
export type Usage = { input: number; cached: number; output: number; cost: number; calls: number };
export type Run = {
  status: "idle" | "running" | "done" | "stopped" | "failed";
  stages: Stage[]; startedAt: string; finishedAt: string; error: string; usage: Usage;
  /** When the check before this one finished, which is what "prior" results date from. */
  previous?: string;
};
export const emptyUsage: Usage = { input: 0, cached: 0, output: 0, cost: 0, calls: 0 };
export const idleRun: Run = { status: "idle", stages: [], startedAt: "", finishedAt: "", error: "", usage: emptyUsage };

/** The day results are judged against: the audit date, or else the day the run began. */
export const auditDay = (audit: Pick<Audit, "profile" | "run">) => (/^\d{4}-\d\d-\d\d$/.test(audit.profile.auditDate) ? audit.profile.auditDate : audit.run.startedAt.slice(0, 10) || today());
/** Whether nothing in the file is dated within the year before the audit. A policy may still be in force; a record proves little about now. */
export const isDated = (d: Pick<Doc, "kind" | "newest">, day: string) => d.kind === "evidence" && !!d.newest && Date.parse(day) - Date.parse(d.newest) > 366 * 86_400_000;

const unmet: Verdict[] = ["NC_MAJOR", "NC_MINOR", "NE"];
/** How the results moved since the check before. A gap that was ruled out was not closed, so it is counted by itself. */
export function progress(findings: Finding[]) {
  const seen = findings.filter((f) => f.prior && f.prior !== "PENDING" && f.verdict !== "PENDING"), was = (f: Finding) => unmet.includes(f.prior!), is = (f: Finding) => unmet.includes(f.verdict);
  const worse = seen.filter((f) => is(f) && (!was(f) || (f.verdict === "NC_MAJOR" && f.prior !== "NC_MAJOR") || (f.verdict === "NC_MINOR" && f.prior === "NE")));
  return {
    compared: seen.length > 0, worse, closed: seen.filter((f) => was(f) && (f.verdict === "C" || f.verdict === "O")), excluded: seen.filter((f) => was(f) && f.verdict === "NA"),
    open: seen.filter((f) => was(f) && is(f) && !worse.includes(f)),
  };
}
export const progressNames = { closed: "Closed", worse: "New or worse", open: "Still open", excluded: "Now not applicable" } as const;

export type Conclusion = { summary: string; strengths: string[]; priorities: string[] };

/** One document or record the company still has to send, and the findings (by id) it would settle. */
export type Request = { item: string; detail: string; findings: number[] };

export type Audit = {
  id: string; framework: string; auditType: string; company: string; profile: Profile; run: Run;
  conclusion: Conclusion | null; requests?: Request[]; createdAt: string; updatedAt: string; logos: { body: boolean; company: boolean };
};
export type Counts = Record<Verdict, number>;
export type AuditListItem = { id: string; company: string; framework: string; auditType: string; status: Run["status"]; counts: Counts; createdAt: string };
export type Activity = { id: number; at: string; actor: string; text: string };
export type AuditDetail = { audit: Audit; findings: Finding[]; documents: Doc[]; questions: Question[]; activity: Activity[] };

/** What is still missing right now. Settled requirements drop out, and any the grouping missed get a line of their own. */
export function stillNeeded(audit: Pick<Audit, "requests">, findings: Finding[]) {
  const open = new Map(findings.filter((f) => f.verdict === "NE").map((f) => [f.id, f]));
  const listed = new Set<number>();
  const out = (audit.requests ?? []).flatMap((r) => {
    const list = [...new Set(r.findings)].flatMap((id) => open.get(id) ?? []);
    list.forEach((f) => listed.add(f.id));
    return list.length ? [{ item: r.item, detail: r.detail, findings: list }] : [];
  }).sort((a, b) => b.findings.length - a.findings.length);
  for (const f of open.values()) if (!listed.has(f.id)) out.push({ item: f.title, detail: f.recommendation || f.gap, findings: [f] });
  return out;
}

/**
 * Nonconformities grouped by the problem behind them, worst first. One missed review can break several requirements.
 * Two belong together when the lead auditor gave them the same home, or when at least two thirds of the shorter list of
 * quoted lines matches. The requirement that names the problem most directly comes first in each group.
 */
export function failures(findings: Finding[]): Finding[][] {
  const lines = (f: Finding) => new Set(f.evidence.flatMap((e) => e.quote.split("\n").map((l) => `${e.documentId} ${l.trim().toLowerCase()}`)));
  const broken = findings.filter((x) => x.verdict === "NC_MAJOR" || x.verdict === "NC_MINOR"), ids = new Set(broken.map((f) => f.id));
  const homeOf = (f: Finding) => (f.home !== undefined && ids.has(f.home) ? f.home : f.id);
  const groups: { list: Finding[]; quotes: Set<string>[] }[] = [];
  for (const f of broken) {
    const mine = lines(f);
    const same = groups.filter((g) => g.list.some((x) => homeOf(x) === homeOf(f)) || g.quotes.some((q) => {
      const least = Math.min(q.size, mine.size);
      return least > 0 && [...mine].filter((l) => q.has(l)).length >= (least * 2) / 3;
    }));
    const joined = { list: [...same.flatMap((g) => g.list), f], quotes: [...same.flatMap((g) => g.quotes), mine] };
    groups.splice(0, groups.length, ...groups.filter((g) => !same.includes(g)), joined);
  }
  const major = (g: Finding[]) => g.some((f) => f.verdict === "NC_MAJOR");
  return groups.map(({ list }) => {
    const votes = (f: Finding) => list.filter((x) => homeOf(x) === f.id && x !== f).length;
    const lead = list.reduce((a, b) => (votes(b) > votes(a) ? b : a));
    return [lead, ...list.filter((f) => f !== lead)];
  }).sort((a, b) => +major(b) - +major(a));
}
/** The other requirements broken by the same failure. */
export const sameFailure = (f: Finding, findings: Finding[]) => (failures(findings).find((g) => g.some((x) => x.id === f.id)) ?? []).filter((x) => x.id !== f.id);

export function countVerdicts(list: { verdict: Verdict }[]): Counts {
  const counts: Counts = { PENDING: 0, C: 0, O: 0, NC_MINOR: 0, NC_MAJOR: 0, NE: 0, NA: 0 };
  for (const f of list) counts[f.verdict]++;
  return counts;
}

export type Outcome = "incomplete" | "major" | "evidence" | "minor" | "complies";
/** The recommendation follows fixed rules. No model decides it. */
export function outcomeOf(c: Counts): Outcome {
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  if (!total || c.PENDING) return "incomplete";
  if (c.NC_MAJOR) return "major";
  if (c.NE) return "evidence";
  if (c.NC_MINOR) return "minor";
  return "complies";
}
export const outcomes: Record<Outcome, { title: string; text: string }> = {
  complies: { title: "Meets the requirements", text: "No nonconformities were found in the evidence reviewed. The organization is ready to proceed to the next stage of assessment." },
  minor: { title: "Meets the requirements, with minor nonconformities", text: "The organization can proceed once it submits corrections and a corrective action plan based on root cause, with evidence of closure for each minor nonconformity." },
  evidence: { title: "Evidence outstanding", text: "Some requirements could not be verified from the documents provided. No recommendation to proceed can be made until that evidence is supplied and assessed." },
  major: { title: "Not ready: major nonconformities", text: "One or more major nonconformities were found. They must be corrected, and the correction verified, before the organization proceeds." },
  incomplete: { title: "Assessment incomplete", text: "Not every requirement has been assessed yet, so no conclusion can be drawn." },
};
