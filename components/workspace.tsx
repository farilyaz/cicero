"use client";
import Link from "next/link";
import { Play, RotateCw, Square } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getFramework } from "@/lib/frameworks";
import { countVerdicts, type AuditDetail } from "@/lib/types";
import { call, refreshAll, useData } from "./client";
import { DocumentViewer, Documents } from "./documents";
import { ErrorNote, Loading, Title } from "./marks";
import { Overview } from "./overview";
import { Questionnaires } from "./questionnaires";
import { Report } from "./report-tab";
import { Requirements } from "./requirements";

export type Viewing = { documentId: string; chunkId?: number; quote?: string };

export function Workspace({ id }: { id: string }) {
  const router = useRouter(), params = useSearchParams();
  const { data, error, reload } = useData<AuditDetail>(`/api/audits/${id}`, (d) => d.audit.run.status === "running");
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [problem, setProblem] = useState("");
  // Keeps the report form alive on other tabs while it holds unsaved edits.
  const [edited, setEdited] = useState(false);
  const [asking, setAsking] = useState(false);
  const [starting, setStarting] = useState(false);
  const status = data?.audit.run.status, shown = params.get("tab"), ready = !!data;
  const bar = useRef<HTMLDivElement>(null);
  // On a phone the tabs are wider than the screen.
  useEffect(() => { const t = bar.current?.querySelector<HTMLElement>("[aria-selected=true]"); if (t) bar.current!.scrollLeft = t.offsetLeft - (bar.current!.clientWidth - t.offsetWidth) / 2; }, [shown, ready]);
  const before = useRef(status);
  // The sidebar does not poll, so tell it when a run ends.
  useEffect(() => { if (before.current === "running" && status !== "running") refreshAll(); before.current = status; }, [status]);

  if (error && !data) return <div className="space-y-4 p-8"><ErrorNote>{error}</ErrorNote><Link className="btn" href="/">Back to audits</Link></div>;
  if (!data) return <><Title /><Loading /></>;

  const { audit, findings, documents, questions } = data;
  const fw = getFramework(audit.framework)!;
  const counts = countVerdicts(findings);
  const tabs = [
    ["overview", "Overview", null], ["documents", "Documents", documents.length], ["requirements", "Requirements", findings.length],
    ["questionnaires", "Questionnaires", questions.length], ["report", "Report", null],
  ] as const;
  const tab = tabs.find(([k]) => k === params.get("tab"))?.[0] ?? "overview";
  const go = (next: string, extra = "") => router.replace(`/audits/${id}?tab=${next}${extra}`, { scroll: false });
  const move = (e: React.KeyboardEvent) => {
    const at = tabs.findIndex(([k]) => k === tab), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length][0];
    go(next); document.getElementById(`tab-${next}`)?.focus();
  };
  const run = async (method: "POST" | "DELETE", only = "") => {
    setProblem(""); setAsking(false);
    try { await call(`/api/audits/${id}/run${only}`, method); if (method === "POST") go("overview"); refreshAll(); } catch (e) { setProblem((e as Error).message); }
  };
  const follow = async () => {
    setProblem(""); setStarting(true);
    try { const next = await call<{ id: string }>(`/api/audits/${id}/follow-up`, "POST"); setAsking(false); refreshAll(); router.push(`/audits/${next.id}`); } catch (e) { setProblem((e as Error).message); }
    setStarting(false);
  };
  const gaps = findings.filter((f) => f.source === "agent" && f.verdict !== "C" && f.verdict !== "NA").length;
  const added = documents.filter((d) => audit.run.finishedAt && d.createdAt > audit.run.finishedAt).length;
  const resumable = ["stopped", "failed"].includes(audit.run.status);

  return (
    <div className="mx-auto max-w-5xl px-5 pb-16 md:px-10">
      <Title>{audit.company}</Title>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pt-8">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl font-bold leading-tight break-words">{audit.company}</h1>
          <p className="mt-1 text-soft">{fw.name}, {audit.auditType.toLowerCase()}</p>
        </div>
        {status === "running" ? <button className="btn" onClick={() => run("DELETE")}><Square className="size-4" />Stop</button>
          : resumable ? <button className="btn btn-primary" onClick={() => run("POST")}><Play className="size-4" />Continue audit</button>
          : status === "done" ? <button className="btn" onClick={() => setAsking(true)}><RotateCw className="size-4" />Run again</button>
          : <button className="btn btn-primary" disabled={!documents.length} title={documents.length ? undefined : "Upload documents first"} onClick={() => run("POST")}><Play className="size-4" />Run audit</button>}
      </header>
      {asking ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-wash px-4 py-3 text-sm">
          <p className="w-full max-w-prose">{gaps ? `${gaps} ${gaps === 1 ? "requirement has" : "requirements have"} not fully passed. Checking only those keeps the results that did. ` : ""}Results you changed yourself are always kept.</p>
          <div className="flex w-full flex-wrap gap-3">
          {gaps ? <button className="btn btn-primary" onClick={() => run("POST", "?gaps")}>Check gaps only</button> : null}
          <button className={gaps ? "btn" : "btn btn-primary"} onClick={() => run("POST")}>Check everything</button><button className="btn" onClick={() => setAsking(false)}>Cancel</button>
          </div>
          <p className="w-full border-t border-line pt-3">Next visit, or a new year? Start a follow-up. It makes a new audit with the same company and files, and leaves this one as it is.</p>
          <button className="btn" disabled={starting} onClick={follow}>{starting ? "Starting…" : "Start a follow-up audit"}</button>
        </div>
      ) : null}
      {added && status === "done" && !asking ? <p className="mt-4 rounded-lg bg-wash px-4 py-3 text-sm">{added === 1 ? "1 file was" : `${added} files were`} added since the last run. Run again to use {added === 1 ? "it" : "them"}.</p> : null}
      {problem ? <div className="mt-4"><ErrorNote>{problem} {problem.includes("Settings") ? <Link href="/settings" className="font-medium underline">Open Settings</Link> : null}</ErrorNote></div> : null}
      <div ref={bar} role="tablist" aria-label="Audit" onKeyDown={move} className="sticky top-0 z-10 -mx-2 mt-6 flex overflow-x-auto overflow-y-hidden border-b border-line bg-white">
        {tabs.map(([key, label, n]) => (
          <button key={key} id={`tab-${key}`} role="tab" aria-selected={tab === key} aria-controls="panel" tabIndex={tab === key ? 0 : -1} onClick={() => go(key)} className="shrink-0 border-b-2 border-transparent px-3 py-3 text-sm font-medium text-soft -outline-offset-2 hover:text-ink aria-selected:border-tyrian aria-selected:text-ink">
            {label}{key === "report" && edited ? <span className="ml-1.5 font-normal text-tyrian">unsaved</span> : null}{n ? <span className="ml-1.5 font-normal text-soft">{n}</span> : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`} className="pt-6">
        {tab === "overview" ? <Overview data={data} counts={counts} go={go} /> : null}
        {tab === "documents" ? <Documents data={data} reload={reload} view={setViewing} go={go} /> : null}
        {tab === "requirements" ? <Requirements data={data} openId={Number(params.get("open")) || null} filter={params.get("show")} go={go} reload={reload} view={setViewing} /> : null}
        {tab === "questionnaires" ? <Questionnaires data={data} view={setViewing} go={go} /> : null}
        {tab === "report" || edited ? <div hidden={tab !== "report"}><Report data={data} reload={reload} onEdit={setEdited} /></div> : null}
      </div>
      {viewing ? <DocumentViewer auditId={id} viewing={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}
