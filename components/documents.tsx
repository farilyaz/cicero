"use client";
import { Download, FileText, Sheet, Trash2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { auditDay, isDated, stillNeeded, type AuditDetail } from "@/lib/types";
import { accepted, fromDrop, fromFiles, unpack } from "@/lib/unpack";
import { call, refreshAll } from "./client";
import { Gather } from "./gather";
import { ErrorNote } from "./marks";
import type { Added } from "@/lib/audits";
import type { Viewing } from "./workspace";

const accept = [...accepted, "zip"].map((t) => `.${t}`).join(",");
const DIRECT = 4_000_000, TOGETHER = 3_500_000, LIMIT = 30 * 1024 * 1024;
/** Small files travel and are stored together, because each request uses up some of the storage allowance. */
function grouped(files: File[]): File[][] {
  const out: File[][] = [];
  let room = 0;
  for (const f of files) {
    // Pictures are read by AI one after another, so they do not wait for each other.
    if (f.size > TOGETHER / 2 || /\.(png|jpe?g|webp)$/i.test(f.name)) { out.push([f]); room = 0; continue; }
    if (f.size > room || out.at(-1)!.length >= 10) { out.push([]); room = TOGETHER; }
    out.at(-1)!.push(f); room -= f.size;
  }
  return out;
}
const size = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export function Documents({ data, reload, view, go }: { data: AuditDetail; reload: () => Promise<void>; view: (v: Viewing) => void; go: (tab: string, extra?: string) => void }) {
  const { audit, documents } = data;
  const [queue, setQueue] = useState<string[]>([]);
  const [opening, setOpening] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const locked = audit.run.status === "running", busy = opening || !!queue.length;
  const day = auditDay(audit);
  const needed = audit.run.status === "done" ? stillNeeded(audit, data.findings) : [];

  async function upload(found: ReturnType<typeof fromDrop>, kind = "auto") {
    setErrors([]); setOpening(true);
    const { files, problems } = await found.then(unpack).catch(() => ({ files: [], problems: ["Those files could not be opened. Try again."] }));
    setOpening(false); setErrors(problems); setQueue(files.map((f) => f.name));
    const url = `/api/audits/${audit.id}`, say = (name: string, e: unknown) => setErrors((x) => [...x, `${name}: ${e instanceof Error ? e.message : e}`]);
    const groups = grouped(files);
    for (const group of groups) {
      const [f] = group;
      try {
        if (f.size > LIMIT) throw new Error("Files must be smaller than 30 MB.");
        if (f.size > DIRECT && !["localhost", "127.0.0.1"].includes(location.hostname)) {
          // Vercel caps request size, so large files go through temporary storage and are deleted once read.
          const { upload } = await import("@vercel/blob/client");
          const b = await upload(`uploads/${audit.id}/${crypto.randomUUID()}`, f, { access: "private", handleUploadUrl: `${url}/upload`, contentType: "application/octet-stream", onUploadProgress: (p) => setSent(p.percentage < 100 ? Math.floor(p.percentage) : null) });
          setSent(null);
          await call(`${url}/documents`, "POST", { pathname: b.pathname, name: f.name, kind });
        } else {
          const form = new FormData();
          for (const g of group) form.append("file", g);
          form.set("kind", kind);
          const done = await call<Added[]>(`${url}/documents`, "POST", form);
          if (group.length > 1) done.forEach((d, i) => { if (d.alone) { groups.push([group[i]]); setQueue((q) => [...q, d.name]); } else if (d.error) say(d.name, d.error); });
        }
      } catch (e) { if (group.length === 1) say(f.name, e); else say(`${group.length} files, from ${f.name} to ${group.at(-1)!.name}`, e); }
      setSent(null); setQueue((q) => q.slice(group.length));
      await reload();
    }
    refreshAll();
  }
  const remove = async (doc: string) => { try { await call(`/api/audits/${audit.id}/documents/${doc}`, "DELETE"); refreshAll(); } catch (e) { setErrors([(e as Error).message]); } };
  const pick = (kind: string) => (e: React.ChangeEvent<HTMLInputElement>) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) void upload(Promise.resolve(fromFiles(files)), kind); };

  return (
    <div className="space-y-6">
      <div onDragOver={(e) => { e.preventDefault(); if (!locked) setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!locked && !busy) void upload(fromDrop(e.dataTransfer)); }}
        className={`rounded-lg border-2 border-dashed px-6 py-8 text-center ${over ? "border-tyrian bg-tyrian-tint" : "border-line"}`}>
        <p className="font-medium">{opening ? "Opening the files" : queue.length ? `${sent === null ? "Reading" : `Uploading ${sent}% of`} ${queue[0]}${queue.length > 1 ? `, ${queue.length - 1} more to go` : ""}` : locked ? "Files are locked while the audit runs" : "Drop files, a folder or a ZIP file here"}</p>
        <p className="mt-1 text-sm text-soft">Policies, records and question sheets: PDF, Word, Excel, CSV, PowerPoint, emails (.eml or .msg) with their attachments, web pages, text and scanned images, up to 30 MB each. Cicero keeps the text, not the files.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {([["auto", "Upload files", accept, Upload], ["questionnaire", "Upload question sheet", ".xlsx,.xlsm,.csv,.docx,.pdf,.txt", Sheet]] as const).map(([kind, label, types, Icon]) => (
            <label key={kind} className={`btn cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-tyrian ${kind === "auto" ? "btn-primary" : ""} ${locked || busy ? "pointer-events-none opacity-50" : ""}`}>
              <Icon className="size-4" />{label}<input type="file" multiple accept={types} disabled={locked || busy} className="sr-only" onChange={pick(kind)} />
            </label>
          ))}
        </div>
      </div>
      {errors.map((e) => <ErrorNote key={e}>{e}</ErrorNote>)}
      {documents.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {documents.map((d) => (
            <li key={d.id} className="flex items-start gap-3 py-3.5">
              {d.kind === "questionnaire" ? <Sheet className="mt-0.5 size-5 shrink-0 text-tyrian" /> : <FileText className="mt-0.5 size-5 shrink-0 text-soft" />}
              <div className="min-w-0 flex-1">
                <button className="block max-w-full truncate text-left font-medium hover:underline" onClick={() => view({ documentId: d.id })}>{d.name}</button>
                <p className="text-sm text-soft">{[d.docType || (d.kind === "questionnaire" ? "Question sheet" : ""), d.questions ? `${d.questions} questions` : "", size(d.size)].filter(Boolean).join(", ")}</p>
                {d.summary ? <p className="mt-1 max-w-prose text-sm">{d.summary}</p> : null}
                {d.standing ? <p className="mt-1 max-w-prose text-sm text-warn">{d.standing.kind === "unsure" ? `This looks like another version of ${d.standing.of}, but neither file shows which is in force. Remove the one that no longer applies.` : d.standing.kind === "draft" ? `A draft. Cicero treats ${d.standing.of} as the version in force.` : `An older version. Cicero treats ${d.standing.of} as the version in force.`}</p> : null}
                {isDated(d, day) ? <p className="mt-1 max-w-prose text-sm text-warn">The newest date found in this file is {new Date(`${d.newest}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}, more than a year before the audit. A policy may still be in force, but for records of regular work, add newer ones.</p> : null}
                {d.steering?.length ? <p className="mt-1 max-w-prose text-sm text-fail">This file tries to tell the auditor what to conclude. Cicero left that part out: “{d.steering.join("” “")}”</p> : null}
                {d.error ? <p className={`mt-1 text-sm ${d.status === "failed" ? "text-fail" : "text-warn"}`}>{d.error}</p> : null}
              </div>
              <button className="btn btn-quiet px-2" disabled={locked || !!queue.length} aria-label={`Remove ${d.name}`} title="Remove" onClick={() => { if (confirm(`Remove ${d.name} from this audit?`)) void remove(d.id); }}><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      ) : null}
      {audit.run.status === "idle" ? <div className="pt-4"><Gather framework={audit.framework} /></div> : null}
      {needed.length ? (
        <section className="pt-4">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="font-semibold">Still needed</h2><p className="text-sm text-soft">What to ask the company for. Upload it here, then check the gaps.</p></div>
            <a className="btn" href={`/api/audits/${audit.id}/report?format=requests`}><Download className="size-4" />Download as Excel</a>
          </div>
          <ol className="divide-y divide-line border-y border-line text-sm">
            {needed.map((r) => (
              <li key={r.findings[0].id + r.item} className="py-3">
                <p className="font-medium">{r.item}</p>
                <p className="max-w-prose">{r.detail}</p>
                <p className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-soft">For {r.findings.map((f) => <button key={f.id} title={f.title} className="tabular-nums text-tyrian hover:underline" onClick={() => go("requirements", `&open=${f.id}`)}>{f.ref}</button>)}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** Marks the quoted words. Line breaks and punctuation may differ between the quote and the file. */
function Quoted({ text, quote }: { text: string; quote?: string }) {
  const words = quote?.match(/[\p{L}\p{N}]+/gu), m = words && new RegExp(words.join("[^\\p{L}\\p{N}]+"), "iu").exec(text);
  return m ? <>{text.slice(0, m.index)}<mark id="quote" className="bg-[#ffe58a] text-ink">{m[0]}</mark>{text.slice(m.index + m[0].length)}</> : text;
}

export function DocumentViewer({ auditId, viewing, onClose }: { auditId: string; viewing: Viewing; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [doc, setDoc] = useState<{ name: string; chunks: { id: number; locator: string; text: string }[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { call<typeof doc>(`/api/audits/${auditId}/documents/${viewing.documentId}`).then(setDoc, (e) => setError(e.message)); }, [auditId, viewing]);
  useEffect(() => { if (doc && viewing.chunkId) (document.getElementById("quote") ?? document.getElementById(`chunk-${viewing.chunkId}`))?.scrollIntoView({ block: "center" }); }, [doc, viewing]);
  return (
    <dialog ref={dialog} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }} aria-label={doc?.name ?? "Document"} className="m-auto h-[85dvh] w-[min(46rem,94vw)] rounded-xl p-0 shadow-2xl backdrop:bg-ink/40">
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-line py-3 pl-5 pr-3"><h2 className="truncate font-semibold">{doc?.name}</h2><button className="btn btn-quiet px-2" aria-label="Close" onClick={() => dialog.current?.close()}><X className="size-4" /></button></header>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <ErrorNote>{error}</ErrorNote>
          {doc && !doc.chunks.length ? <p className="text-soft">No text has been read from this file yet.</p> : null}
          {doc?.chunks.map((c) => <section key={c.id} id={`chunk-${c.id}`} className={`-mx-3 rounded-md px-3 py-3 [contain-intrinsic-size:auto_36rem] [content-visibility:auto] ${c.id === viewing.chunkId ? "border-l-4 border-tyrian bg-wash" : ""}`}>{c.locator && c.locator !== "part 1 of 1" ? <h3 className="text-xs text-soft">{c.locator}</h3> : null}<p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.id === viewing.chunkId ? <Quoted text={c.text} quote={viewing.quote} /> : c.text}</p></section>)}
        </div>
      </div>
    </dialog>
  );
}
