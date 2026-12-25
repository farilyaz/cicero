"use client";
import { ChevronDown, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { countVerdicts, isOpen, isOverdue, needsAction, sameFailure, verdictOrder, verdicts, type AuditDetail, type Evidence, type Finding, type Verdict } from "@/lib/types";
import { call, refreshAll } from "./client";
import { Chip, ErrorNote, Mark } from "./marks";
import type { Viewing } from "./workspace";

const groups = [
  { key: "all", label: "All", has: Object.keys(verdicts) as Verdict[] },
  { key: "met", label: "Met", has: ["C", "O"] as Verdict[] },
  { key: "unmet", label: "Not met", has: ["NC_MAJOR", "NC_MINOR"] as Verdict[] },
  { key: "unproven", label: "Not evidenced", has: ["NE"] as Verdict[] },
  { key: "outside", label: "Not applicable", has: ["NA"] as Verdict[] },
];

const follow: Record<string, { label: string; has: (f: Finding) => boolean }> = {
  assigned: { label: "Assigned", has: (f) => isOpen(f) },
  overdue: { label: "Overdue", has: (f) => isOverdue(f) },
  fixed: { label: "Fixed, not yet confirmed", has: (f) => needsAction(f.verdict) && !!f.action?.fixedOn },
};
const day = (v: string) => new Date(`${v}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export const Quotes = ({ list, view }: { list: Evidence[]; view: (v: Viewing) => void }) => (
  <ul className="space-y-2">{list.map((e, i) => (
    <li key={i}><button onClick={() => view({ documentId: e.documentId, chunkId: e.chunkId, quote: e.quote })} className="group block w-full rounded-md bg-wash px-3 py-2 text-left hover:bg-tyrian-tint">
      <q className="font-serif">{e.quote}</q><span className="mt-0.5 block text-xs text-soft group-hover:underline">{e.document}{e.locator && e.locator !== "part 1 of 1" ? `, ${e.locator}` : ""}</span>
    </button></li>
  ))}</ul>
);

export function Requirements({ data, openId, filter, go, reload, view }: { data: AuditDetail; openId: number | null; filter: string | null; go: (tab: string, extra?: string) => void; reload: () => Promise<void>; view: (v: Viewing) => void }) {
  const [text, setText] = useState("");
  const { findings, audit } = data;
  const counts = countVerdicts(findings);
  const shown = groups.find((g) => g.key === filter)?.has ?? (filter && filter in verdicts ? [filter as Verdict] : groups[0].has);
  const owners = [...new Set(findings.map((f) => f.action?.owner).filter((x): x is string => !!x))].sort();
  // Most standards use short references. Some, such as HIPAA, need more room.
  const wide = findings.some((f) => f.ref.length > 7);
  const words = text.toLowerCase().trim();
  const list = findings.filter((f) => f.id === openId || ((follow[filter ?? ""] ? follow[filter!].has(f) : shown.includes(f.verdict)) && (!words || `${f.ref} ${f.title} ${f.question} ${f.comment} ${f.action?.owner ?? ""}`.toLowerCase().includes(words))));
  const sections = [...new Set(list.map((f) => f.section))];
  const keep = filter ? `&show=${filter}` : "";
  useEffect(() => {
    const row = openId && document.getElementById(`req-${openId}`);
    // One that is taller than the screen starts at its heading.
    if (row) row.scrollIntoView({ block: row.offsetHeight > window.innerHeight * 0.7 ? "start" : "center" });
  }, [openId]);

  if (!findings.length) return <p className="max-w-prose text-soft">This audit gets its requirements from your question sheet. Upload it on the Documents tab.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {groups.filter((g) => g.key !== "outside" || counts.NA || filter === "outside").map((g) => {
          const on = (filter ?? "all") === g.key;
          return <button key={g.key} aria-pressed={on} onClick={() => go("requirements", g.key === "all" ? "" : `&show=${g.key}`)} className="btn aria-pressed:border-tyrian aria-pressed:bg-tyrian-tint">{g.label}<span className="font-normal tabular-nums text-soft">{g.has.reduce((n, v) => n + counts[v], 0)}</span></button>;
        })}
        {filter && follow[filter] ? <button className="btn border-tyrian bg-tyrian-tint" onClick={() => go("requirements")}>{follow[filter].label} ×</button> : null}
        {filter && filter in verdicts ? <button className="btn border-tyrian bg-tyrian-tint" onClick={() => go("requirements")}>{verdicts[filter as Verdict].label} ×</button> : null}
        <label className="relative ml-auto w-full sm:w-56"><span className="sr-only">Search requirements</span><Search className="absolute left-2.5 top-2.5 size-4 text-soft" /><input type="search" className="field pl-8" placeholder="Search" value={text} onChange={(e) => setText(e.target.value)} /></label>
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-soft">{verdictOrder.filter((v) => v !== "PENDING").map((v) => <li key={v} className="flex items-center gap-1.5"><Mark verdict={v} />{verdicts[v].label}</li>)}</ul>
      {!list.length ? <p className="mt-8 text-soft">No requirements match.</p> : null}
      {sections.map((name) => {
        const every = findings.filter((f) => f.section === name && f.verdict !== "NA");
        return (
          <section key={name} className="mt-8">
            <h2 className="flex items-baseline justify-between gap-4 border-b border-ink pb-2 font-semibold">{name}<span className="shrink-0 text-sm font-normal tabular-nums text-soft">{every.length ? `${every.filter((f) => f.verdict === "C" || f.verdict === "O").length} of ${every.length} met` : "Not applicable"}</span></h2>
            <ul className="divide-y divide-line">
              {list.filter((f) => f.section === name).map((f) => {
                const open = f.id === openId;
                return (
                  <li key={f.id} id={`req-${f.id}`} className="scroll-mt-16">
                    <button aria-expanded={open} onClick={() => go("requirements", keep + (open ? "" : `&open=${f.id}`))} className="flex w-full items-start gap-3 px-1 py-2.5 text-left hover:bg-wash">
                      <Mark verdict={f.verdict} busy={audit.run.status === "running" && f.verdict === "PENDING"} />
                      <span className={`shrink-0 break-words text-sm font-medium tabular-nums leading-6 text-soft ${wide ? "w-20 sm:w-28" : "w-14"}`}>{f.ref}</span>
                      <span className="min-w-0 flex-1 leading-6">{f.title}{!open && (f.gap || f.verdict === "NA") ? <span className="block truncate text-sm text-soft">{f.gap || f.comment}</span> : null}
                        {!open && f.action && needsAction(f.verdict) ? <span className={`block text-sm ${isOverdue(f) ? "text-fail" : "text-tyrian"}`}>{f.action.fixedOn ? `Fixed ${day(f.action.fixedOn)}, not yet confirmed` : [f.action.owner, f.action.due && `${isOverdue(f) ? "overdue since" : "due"} ${day(f.action.due)}`].filter(Boolean).join(", ")}</span> : null}</span>
                      <span className="hidden leading-6 sm:block"><Chip verdict={f.verdict} /></span>
                      <ChevronDown className={`mt-1 size-4 shrink-0 text-soft transition-transform ${open ? "rotate-180" : ""}`} />
                    </button>
                    {open ? <Detail key={f.updatedAt} same={sameFailure(f, findings)} go={go} wide={wide} owners={owners} f={f} reload={reload} view={view} locked={audit.run.status === "running"} /> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Detail({ f, same, go, wide, owners, reload, view, locked }: { f: Finding; same: Finding[]; go: (tab: string, extra?: string) => void; wide: boolean; owners: string[]; reload: () => Promise<void>; view: (v: Viewing) => void; locked: boolean }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ verdict: f.verdict, comment: f.comment, gap: f.gap, recommendation: f.recommendation });
  const [error, setError] = useState("");
  const save = async () => {
    try { await call(`/api/audits/${f.auditId}/findings/${f.id}`, "PATCH", form); await reload(); refreshAll(); } catch (e) { setError((e as Error).message); }
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className={`space-y-4 pb-6 pl-1 pr-1 text-sm ${wide ? "sm:pl-40" : "sm:pl-26"}`}>
      <p className="text-soft">{f.question}</p>
      {editing ? (
        <div className="space-y-3 rounded-lg border border-line p-4">
          <label className="block"><span className="label">Result</span><select className="field" value={form.verdict} onChange={set("verdict")}>{verdictOrder.map((v) => <option key={v} value={v}>{verdicts[v].label}: {verdicts[v].help.toLowerCase()}</option>)}</select></label>
          {([["comment", "Comment"], ["gap", "Gap"], ["recommendation", "Recommended action"]] as const).map(([k, l]) => <label key={k} className="block"><span className="label">{l}</span><textarea className="field" rows={3} value={form[k]} onChange={set(k)} /></label>)}
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2"><button className="btn btn-primary" onClick={save}>Save</button><button className="btn" onClick={() => setEditing(false)}>Cancel</button></div>
        </div>
      ) : (
        <>
          {f.comment ? <p>{f.comment}</p> : <p className="text-soft">{f.verdict === "PENDING" ? "Not assessed yet." : "No comment."}</p>}
          {f.gap ? <div><h3 className="font-semibold">Gap</h3><p>{f.gap}</p></div> : null}
          {same.length ? <p>The same failure also breaks {same.map((x, i) => <span key={x.id}>{i ? (i === same.length - 1 ? " and " : ", ") : ""}<button className="text-tyrian hover:underline" title={x.title} onClick={() => go("requirements", `&open=${x.id}`)}>{x.ref}</button></span>)}. Fix it once: the follow-up below covers them all.</p> : null}
          {f.recommendation ? <div><h3 className="font-semibold">Recommended action</h3><p>{f.recommendation}</p></div> : null}
          {f.evidence.length ? <div><h3 className="mb-1.5 font-semibold">Evidence</h3><Quotes list={f.evidence} view={view} /></div> : null}
          {needsAction(f.verdict) ? <ActionForm key={JSON.stringify(f.action)} f={f} owners={owners} reload={reload} locked={locked} /> : null}
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn" disabled={locked} onClick={() => setEditing(true)}>Change result</button>
            {f.source === "you" || f.source === "assistant" ? <span className="text-soft">Edited by {f.source === "you" ? "you" : "the assistant"}.{f.agentVerdict !== f.verdict && f.agentVerdict !== "PENDING" ? ` Cicero’s result was ${verdicts[f.agentVerdict].label}.` : ""}</span> : null}
          </div>
        </>
      )}
    </div>
  );
}

function ActionForm({ f, owners, reload, locked }: { f: Finding; owners: string[]; reload: () => Promise<void>; locked: boolean }) {
  const [owner, setOwner] = useState(f.action?.owner ?? "");
  const [due, setDue] = useState(f.action?.due ?? "");
  const [error, setError] = useState("");
  const changed = owner.trim() !== (f.action?.owner ?? "") || due !== (f.action?.due ?? "");
  const save = async (extra: { fixed?: boolean } = {}) => {
    setError("");
    try { await call(`/api/audits/${f.auditId}/findings/${f.id}/action`, "PUT", { owner, due, ...extra }); await reload(); } catch (e) { setError((e as Error).message); }
  };
  const fixed = f.action?.fixedOn;
  return (
    <form className="rounded-lg bg-wash p-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h3 className="mb-2 font-semibold">Follow-up</h3>
      <fieldset disabled={locked} className="flex flex-wrap items-end gap-3">
        <label className="min-w-40 flex-1"><span className="label">Owner</span><input className="field" list="owners" maxLength={120} value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Who will fix this" /></label>
        <label><span className="label">Due</span><input className="field" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <datalist id="owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
        {changed ? <button className="btn btn-primary">Save</button> : null}
        <button type="button" className="btn" onClick={() => save({ fixed: !fixed })}>{fixed ? "Reopen" : "Mark as fixed"}</button>
      </fieldset>
      {fixed ? <p className="mt-2 text-soft">Reported fixed on {day(fixed)}. Upload the proof and check the gaps again to confirm it.</p> : null}
      {error ? <div className="mt-2"><ErrorNote>{error}</ErrorNote></div> : null}
    </form>
  );
}
