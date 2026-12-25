"use client";
import { ArrowUp, Check, Download, Square, Trash2, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import type { AssistantEvent } from "@/lib/assistant";
import type { Run } from "@/lib/types";
import { call, refreshAll } from "./client";

type Part = { type: "text"; text: string } | { type: "action"; label: string } | { type: "error"; text: string } | (Extract<AssistantEvent, { type: "offer" }> & { done?: string });
type Message = { role: "user" | "assistant"; parts: Part[] };

const SAVED = "cicero:chat";
const plain = (m: Message) => ({ role: m.role, content: m.parts.map((p) => (p.type === "text" ? p.text : p.type === "action" ? `[Done: ${p.label}]\n` : p.type === "offer" ? `[Button shown to ${p.does}: ${p.label}. ${p.done || "Not pressed yet"}]\n` : "")).join("").trim() });

/** Bold, code and lists only. Rendered as React text, so model output can never inject HTML. */
function Rich({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) =>
    p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={i} className="rounded bg-wash px-1 text-[0.9em]">{p.slice(1, -1)}</code> : <Fragment key={i}>{p}</Fragment>);
  return <div className="space-y-1.5 break-words">{text.split("\n").filter((l) => l.trim()).map((l, i) => {
    const m = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(l);
    return m ? <div key={i} className="flex gap-2"><span className="shrink-0 text-soft">{m[1] ? `${m[1]}.` : "•"}</span><span>{inline(m[2])}</span></div> : <p key={i}>{inline(l.replace(/^#+\s*/, ""))}</p>;
  })}</div>;
}

export function Assistant({ status, focus, onClose }: { status?: Run["status"]; /** The person opened it, rather than the page. */ focus: boolean; onClose: () => void }) {
  const router = useRouter();
  const path = usePathname(), params = useSearchParams();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focus) box.current?.focus(); }, [focus]);

  useEffect(() => { try { setMessages(JSON.parse(sessionStorage.getItem(SAVED) ?? "[]")); } catch { setMessages([]); } }, []);
  useEffect(() => { if (messages && !busy) sessionStorage.setItem(SAVED, JSON.stringify(messages.slice(-40))); }, [messages, busy]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);

  /** Only this site's own addresses, for exactly one audit or file. */
  const allowed = (o: { does: string; url: string }) => (o.does === "delete" ? /^\/api\/audits\/[\da-f]{8}(\/documents\/[\da-f]{12})?$/ : /^\/api\/audits\/[\da-f]{8}\/(report\?(download|format=\w+)|copy|documents\/[\da-f]{12}\?filled)$/).test(o.url);
  const settle = (i: number, j: number, done: string) => setMessages((all) => (all ?? []).map((m, a) => (a === i ? { ...m, parts: m.parts.map((p, b) => (b === j && p.type === "offer" ? { ...p, done } : p)) } : m)));
  async function press(i: number, j: number, o: { url: string }) {
    settle(i, j, "Deleting…");
    try {
      await call(o.url, "DELETE");
      settle(i, j, "Deleted");
      if (path === o.url.replace("/api", "")) router.push("/");
      refreshAll();
    } catch (e) { settle(i, j, `Not deleted. ${(e as Error).message}`); }
  }

  const inAudit = /^\/audits\/(?!new)/.test(path);
  const ideas = inAudit && status === "idle" ? ["What should I upload first?", "What do policies and records each prove?", "What happens when I run the audit?"]
    : inAudit && status === "running" ? ["How far along is this audit?", "What has it found so far?", "Stop the audit"]
    : inAudit && (status === "stopped" || status === "failed") ? ["Why did this audit stop?", "Continue the audit", "What has it found so far?"]
    : inAudit ? ["What is stopping this company from passing?", "Which documents are missing?", "Check the gaps again", "Open the report"]
    : ["Create an ISO 27001 audit", "Which audits have major nonconformities?", "What do I need for SOC 2?"];

  const append = (part: Part) => setMessages((all) => {
    const list = [...(all ?? [])], last = { ...list[list.length - 1] }, parts = [...last.parts], tail = parts[parts.length - 1];
    if (part.type === "text" && tail?.type === "text") parts[parts.length - 1] = { type: "text", text: tail.text + part.text };
    else parts.push(part);
    list[list.length - 1] = { ...last, parts };
    return list;
  });

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setDraft(""); setBusy(true);
    setMessages((m) => [...(m ?? []), { role: "user", parts: [{ type: "text", text }] }, { role: "assistant", parts: [] }]);
    const control = (abort.current = new AbortController());
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text, page: `${path}?${params}`, past: (messages ?? []).map(plain) }), signal: control.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "Cicero couldn’t answer. Try again.");
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let finished = false;
      for (let buffer = ""; ;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (buffer + value).split("\n");
        buffer = lines.pop()!;
        for (const l of lines) {
          const e = JSON.parse(l) as AssistantEvent;
          if (e.type === "navigate") router.push(e.path);
          else if (e.type === "refresh") refreshAll();
          else if (e.type === "done") finished = true;
          else append(e);
        }
      }
      if (!finished) throw new Error("The connection dropped before the answer was complete. Check what was done, then ask again.");
    } catch (e) {
      if (!control.signal.aborted) append({ type: "error", text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  }

  return (
    <aside aria-label="Assistant" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} className="fixed inset-0 z-30 flex flex-col border-line bg-white md:left-auto md:w-96 md:border-l md:max-[1200px]:shadow-xl min-[1200px]:static min-[1200px]:w-[360px] min-[1200px]:shrink-0">
      <header className="flex h-16 shrink-0 items-center gap-1 border-b border-line pl-5 pr-3">
        <h2 className="mr-auto font-semibold">Ask Cicero</h2>
        {messages?.length ? <button className="btn btn-quiet px-2" title="Clear conversation" aria-label="Clear conversation" disabled={busy} onClick={() => setMessages([])}><Trash2 className="size-4" /></button> : null}
        <button className="btn btn-quiet px-2" aria-label="Close assistant" onClick={onClose}><X className="size-4" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm" aria-live="polite">
        {messages && !messages.length ? (
          <div className="flex min-h-full flex-col justify-end">
            <p className="mb-3 text-soft">Ask about any audit, or tell me what to do. I can create and run audits, read files, change findings, fill in report details, open pages and get your downloads ready.</p>
            <ul className="space-y-1.5">{ideas.map((i) => <li key={i}><button onClick={() => send(i)} className="w-full rounded-md border border-line px-3 py-2 text-left hover:border-tyrian hover:bg-tyrian-tint">{i}</button></li>)}</ul>
          </div>
        ) : null}
        <div className="space-y-4">
          {messages?.map((m, i) => m.role === "user"
            ? <p key={i} className="ml-8 whitespace-pre-wrap break-words rounded-lg bg-tyrian-tint px-3 py-2">{m.parts.map((p) => (p.type === "text" ? p.text : ""))}</p>
            : (
              <div key={i} className="space-y-2">
                {m.parts.map((p, j) => p.type === "text" ? <Rich key={j} text={p.text} />
                  : p.type === "action" ? <p key={j} className="flex items-start gap-1.5 text-xs text-soft"><Check className="mt-0.5 size-3 shrink-0 text-met" />{p.label}</p>
                  : p.type === "offer" ? (allowed(p) ? (
                    <div key={j} className="rounded-md border border-line p-3">
                      <p className="break-words font-medium">{p.label}</p>
                      <p className="mt-0.5 text-xs text-soft">{p.note}</p>
                      {p.done ? <p role="status" className="mt-2 text-xs text-soft">{p.done}</p>
                        : p.does === "download" ? <a className="btn mt-2" href={p.url} download><Download className="size-4" />Download</a>
                        : <div className="mt-2 flex gap-2"><button className="btn text-fail" onClick={() => press(i, j, p)}><Trash2 className="size-4" />Delete</button><button className="btn btn-quiet" onClick={() => settle(i, j, "Kept")}>Keep it</button></div>}
                    </div>) : null)
                  : <p key={j} role="alert" className="rounded-md bg-fail-tint px-3 py-2 text-fail">{p.text}</p>)}
                {busy && i === messages.length - 1 && m.parts.at(-1)?.type !== "text" ? <p className="pulse text-soft">Working…</p> : null}
              </div>
            ))}
        </div>
        <div ref={end} />
      </div>
      <form className="shrink-0 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
        <div className="flex items-end gap-2 rounded-lg border border-line p-1.5 focus-within:border-tyrian">
          <textarea ref={box} aria-label="Message" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask or give an instruction" className="flex-1 resize-none bg-transparent px-2 py-1 text-sm outline-none"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft); } }} />
          {busy ? <button type="button" aria-label="Stop" className="btn px-2" onClick={() => abort.current?.abort()}><Square className="size-4" /></button>
            : <button aria-label="Send" disabled={!draft.trim()} className="btn btn-primary px-2"><ArrowUp className="size-4" /></button>}
        </div>
      </form>
    </aside>
  );
}
