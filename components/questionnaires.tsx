"use client";
import { Check, CircleDashed, Download, HelpCircle, X } from "lucide-react";
import type { AuditDetail, Question } from "@/lib/types";
import { Quotes } from "./requirements";
import type { Viewing } from "./workspace";

const states: Record<Question["status"], { label: string; icon: React.ReactNode }> = {
  answered: { label: "Supported by documents", icon: <Check className="size-5 text-met" strokeWidth={3} /> },
  partial: { label: "Partly supported", icon: <Check className="size-5 text-warn" strokeWidth={3} /> },
  contradicted: { label: "Contradicted by documents", icon: <X className="size-5 text-fail" strokeWidth={3} /> },
  no_evidence: { label: "No evidence found", icon: <HelpCircle className="size-5 text-soft" /> },
  "": { label: "Not answered yet", icon: <CircleDashed className="size-5 text-soft" /> },
};

export function Questionnaires({ data, view, go }: { data: AuditDetail; view: (v: Viewing) => void; go: (tab: string) => void }) {
  const sheets = data.documents.filter((d) => d.kind === "questionnaire");
  if (!sheets.length) return (
    <div className="max-w-prose">
      <h2 className="text-lg font-semibold">No question sheets yet</h2>
      <p className="mt-1 text-soft">Upload an Excel, CSV or Word file with a table of questions. Cicero answers each one from the documents, checks any answers the company already gave, and lets you download a completed sheet.</p>
      <button className="btn btn-primary mt-4" onClick={() => go("documents")}>Upload question sheet</button>
    </div>
  );
  return (
    <div className="space-y-10">
      {sheets.map((d) => {
        const list = data.questions.filter((q) => q.documentId === d.id);
        const done = list.filter((q) => q.status).length;
        return (
          <section key={d.id}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink pb-3">
              <div className="min-w-0"><h2 className="truncate font-semibold">{d.name}</h2><p className="text-sm text-soft">{done ? `${list.filter((q) => q.status === "answered").length} of ${list.length} supported by documents` : `${list.length} questions, answered when the audit runs`}</p></div>
              {done ? <a className="btn" href={`/api/audits/${data.audit.id}/documents/${d.id}?filled`}><Download className="size-4" />Download answered sheet</a> : null}
            </div>
            <ul className="divide-y divide-line">
              {list.map((q) => (
                <li key={q.id} className="flex gap-3 py-3">
                  <span className="mt-0.5 shrink-0" role="img" aria-label={states[q.status].label} title={states[q.status].label}>{states[q.status].icon}</span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="font-medium">{q.ref ? <span className="mr-2 text-soft">{q.ref}</span> : null}{q.question}</p>
                    {q.given ? <p className="text-sm"><span className="text-soft">Company’s answer: </span>{q.given}</p> : null}
                    {q.answer ? <p className="text-sm">{q.answer}</p> : null}
                    {q.evidence.length ? <details className="text-sm"><summary className="w-fit text-soft hover:text-ink">Evidence ({q.evidence.length})</summary><div className="pt-2"><Quotes list={q.evidence} view={view} /></div></details> : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
