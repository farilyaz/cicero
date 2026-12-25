"use client";
import { Check, Loader } from "lucide-react";
import { auditDay, failures, isDated, isOpen, isOverdue, needsAction, outcomeOf, outcomes, progress, progressNames, stageInfo, verdictOrder, type AuditDetail, type Counts } from "@/lib/types";
import { Gather } from "./gather";
import { Chip, ErrorNote, Mark, ResultBar } from "./marks";
import { verdicts } from "@/lib/types";

const time = (v: string) => new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Overview({ data, counts, go }: { data: AuditDetail; counts: Counts; go: (tab: string, extra?: string) => void }) {
  const { audit, findings, documents, activity } = data;
  const { run } = audit;
  const outcome = outcomes[outcomeOf(counts)];
  const total = findings.length;
  // Only shown once a second run has something to compare with.
  const rank = { NC_MAJOR: 0, NC_MINOR: 1, NE: 1, PENDING: 1, O: 2, C: 3, NA: 3 };
  const changed = run.status === "done" ? findings.filter((f) => f.prior && f.prior !== "PENDING" && f.prior !== f.verdict).sort((a, b) => rank[a.verdict] - rank[b.verdict]) : [];
  const moved = progress(findings);
  const dated = documents.filter((d) => isDated(d, auditDay(audit))).length;
  const problems = failures(findings);
  const sections = [...new Set(findings.map((f) => f.section))];

  if (run.status === "idle" && counts.PENDING + (run.previous ? counts.NA : 0) === total) return (
    <div className="space-y-10">
    <div className="max-w-xl">
      <h2 className="text-xl font-semibold">{run.previous ? "Bring the files up to date" : documents.length ? "Ready to run" : "Start with the documents"}</h2>
      <p className="mt-2 text-soft">{run.previous
        ? `This follow-up starts with ${documents.length === 1 ? "the file" : `the ${documents.length} files`} from the last audit. Remove any that are out of date and add this period’s records, or old evidence may be accepted again.${dated ? ` ${dated === 1 ? "One holds" : `${dated} hold`} nothing dated within the last year.` : ""} Then run the audit to see what has changed.`
        : documents.length
        ? `${documents.length} ${documents.length === 1 ? "file is" : "files are"} uploaded. Add anything else that shows how the company works, then run the audit.`
        : audit.framework === "custom" ? "Upload an Excel sheet of questions, which become the requirements, along with the company’s policies and records."
        : "Upload policies, procedures, records, registers and any question sheets. Records matter as much as policies: they show the work was really done."}</p>
      {documents.length && !run.previous ? null : <button className={`btn mt-5 ${documents.length ? "" : "btn-primary"}`} onClick={() => go("documents")}>{documents.length ? "Review the files" : "Upload documents"}</button>}
    </div>
    <Gather framework={audit.framework} />
    </div>
  );

  return (
    <div className="space-y-10">
      {run.error ? <ErrorNote>{run.error}</ErrorNote> : null}
      {run.status === "running" ? <p className="text-sm text-soft">This runs on the server. You can close the page and come back.</p> : null}
      {run.status === "running" || run.status === "stopped" || run.status === "failed" ? (
        <ol className="divide-y divide-line rounded-lg border border-line">
          {run.stages.map((s) => (
            <li key={s.key} className={`flex items-center gap-3 px-4 py-3 ${s.status === "waiting" || s.status === "skipped" ? "text-soft" : ""}`}>
              <span className="grid size-6 shrink-0 place-items-center">{s.status === "done" ? <Check className="size-5 text-met" /> : s.status === "working" && run.status === "running" ? <Loader className="size-5 text-tyrian motion-safe:animate-spin" /> : <span className="size-2 rounded-full bg-line" />}</span>
              <span className="min-w-0 flex-1"><span className="font-medium">{stageInfo[s.key].agent}</span> <span className="text-sm text-soft max-sm:hidden">{stageInfo[s.key].doing}</span></span>
              <span className="text-sm tabular-nums text-soft">{s.status === "skipped" ? "Nothing to do" : s.total ? `${s.done} of ${s.total}` : ""}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <section>
        {run.status === "running" ? <h2 className="text-lg font-semibold">Results so far</h2> : <><h2 className="font-serif text-2xl font-bold">{outcome.title}</h2><p className="mt-1 max-w-prose text-soft">{outcome.text}</p></>}
        <ResultBar counts={counts} className="mt-4 h-4" />
        <ul className="mt-4 flex flex-wrap gap-2">
          {verdictOrder.filter((v) => counts[v]).map((v) => (
            <li key={v}><button onClick={() => go("requirements", `&show=${v}`)} className="flex items-center gap-2 rounded-md border border-line py-1.5 pl-2 pr-3 text-sm hover:bg-wash"><Mark verdict={v} /><span className="font-semibold tabular-nums">{counts[v]}</span>{verdicts[v].label}</button></li>
          ))}
        </ul>
      </section>

      {problems.length && run.status !== "running" ? (
        <section>
          <h2 className="font-semibold">{problems.length === 1 ? "1 problem found" : `${problems.length} problems found`}</h2>
          <p className="mb-3 text-sm text-soft">One problem can break several requirements. Fix it once.</p>
          <ul className="divide-y divide-line border-y border-line text-sm">
            {problems.map((g) => {
              const [f] = g, worst = g.find((x) => x.verdict === "NC_MAJOR") ?? f;
              return (
                <li key={f.id}><button onClick={() => go("requirements", `&open=${f.id}`)} className="flex w-full gap-3 py-3 text-left hover:bg-wash">
                  <Mark verdict={worst.verdict} />
                  <span className="min-w-0 flex-1"><span className="block max-w-prose font-medium">{f.gap || f.title}</span>
                    <span className="block text-soft">Breaks {g.map((x) => x.ref).join(", ")}{f.action?.fixedOn ? ". Reported fixed" : f.action ? `. ${[f.action.owner, f.action.due && `due ${new Date(f.action.due).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`].filter(Boolean).join(", ")}` : ""}</span></span>
                </button></li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {audit.conclusion && run.status !== "running" ? (
        <section className="grid gap-x-10 gap-y-6 md:grid-cols-2">
          <p className="max-w-prose md:col-span-2">{audit.conclusion.summary}</p>
          {audit.conclusion.priorities.length ? <div><h2 className="mb-2 font-semibold">Do first</h2><ol className="list-decimal space-y-1.5 pl-5 text-sm marker:text-soft">{audit.conclusion.priorities.map((p, i) => <li key={i}>{p}</li>)}</ol></div> : null}
          {audit.conclusion.strengths.length ? <div><h2 className="mb-2 font-semibold">Strengths</h2><ul className="list-disc space-y-1.5 pl-5 text-sm marker:text-soft">{audit.conclusion.strengths.map((p, i) => <li key={i}>{p}</li>)}</ul></div> : null}
        </section>
      ) : null}

      {findings.some((f) => f.action) ? (
        <section>
          <h2 className="mb-3 font-semibold">Follow-up</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {([["assigned", "Assigned", findings.filter((f) => isOpen(f)).length], ["overdue", "Overdue", findings.filter((f) => isOverdue(f)).length], ["fixed", "Fixed, not yet confirmed", findings.filter((f) => needsAction(f.verdict) && f.action?.fixedOn).length]] as const).map(([key, label, n]) => n ? (
              <li key={key}><button onClick={() => go("requirements", `&show=${key}`)} className={`rounded-md border px-3 py-1.5 hover:bg-wash ${key === "overdue" ? "border-fail text-fail" : "border-line"}`}><span className="font-semibold tabular-nums">{n}</span> {label}</button></li>
            ) : null)}
          </ul>
        </section>
      ) : null}

      {moved.compared && run.status === "done" ? (
        <section>
          <h2 className="font-semibold">Since the previous check{run.previous ? ` on ${new Date(run.previous).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}` : ""}</h2>
          <dl className="mb-4 mt-2 flex flex-wrap gap-x-8 gap-y-2">
            {(["closed", "worse", "open", "excluded"] as const).filter((k) => k !== "excluded" || moved.excluded.length).map((k) => <div key={k} className="flex items-baseline gap-2"><dt className="text-sm text-soft">{progressNames[k]}</dt><dd className={`text-lg font-semibold tabular-nums ${k === "worse" && moved.worse.length ? "text-fail" : k === "closed" && moved.closed.length ? "text-met" : ""}`}>{moved[k].length}</dd></div>)}
          </dl>
          {changed.length ? null : <p className="text-sm text-soft">No result has changed.</p>}
          <ul className={`divide-y divide-line text-sm ${changed.length ? "border-y border-line" : ""}`}>
            {changed.slice(0, 12).map((f) => (
              <li key={f.id}><button onClick={() => go("requirements", `&open=${f.id}`)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 py-2 text-left hover:bg-wash">
                <span className="w-16 shrink-0 text-soft">{f.ref}</span><span className="min-w-0 flex-1 basis-40">{f.title}</span>
                <span className="flex items-center gap-2"><Chip verdict={f.prior!} /><span className="text-soft">to</span><Chip verdict={f.verdict} /></span>
              </button></li>
            ))}
          </ul>
          {changed.length > 12 ? <p className="mt-2 text-sm text-soft">And {changed.length - 12} more on the Requirements tab.</p> : null}
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 font-semibold">By section</h2>
        <ul className="divide-y divide-line border-y border-line">
          {sections.map((name) => {
            const list = findings.filter((f) => f.section === name);
            const met = list.filter((f) => f.verdict === "C" || f.verdict === "O").length, na = list.filter((f) => f.verdict === "NA").length;
            const c: Counts = { PENDING: 0, C: 0, O: 0, NC_MINOR: 0, NC_MAJOR: 0, NE: 0, NA: 0 };
            for (const f of list) c[f.verdict]++;
            return <li key={name} className="grid items-center gap-x-6 gap-y-1.5 py-2.5 text-sm sm:grid-cols-[1fr_200px_110px]"><span>{name}</span><ResultBar counts={c} /><span className="tabular-nums text-soft sm:text-right">{list.length === na ? "Not applicable" : `${met} of ${list.length - na} met`}</span></li>;
          })}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Activity</h2>
        <ul className="space-y-1.5 text-sm">{activity.slice(0, 25).map((a) => <li key={a.id} className="grid gap-x-4 sm:grid-cols-[130px_150px_1fr]"><time className="text-soft" dateTime={a.at}>{time(a.at)}</time><span className="font-medium">{a.actor}</span><span className="break-words">{a.text}</span></li>)}</ul>
        {run.usage.calls ? <p className="mt-4 text-sm text-soft">The last run used about ${run.usage.cost < 0.01 ? "0.01 or less" : run.usage.cost.toFixed(2)} of OpenAI credit.</p> : null}
      </section>
    </div>
  );
}
