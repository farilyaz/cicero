"use client";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { call, useData } from "@/components/client";
import { ErrorNote, Loading, Title } from "@/components/marks";

type S = { hasKey: boolean; hasStorage: boolean; hosted: boolean; limit: number; spent: number | null; /** Share of the allowance used in the last 30 days. */ storage: number | null | "unlimited"; model: { id: string; label?: string; input?: number; output?: number } };

export default function SettingsPage() {
  const { data, error } = useData<S>("/api/settings");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="p-8"><ErrorNote>{error}</ErrorNote></div>;
  if (!data) return <><Title>Settings</Title><Loading /></>;
  const test = async () => {
    setBusy(true); setNote(null);
    try { await call("/api/settings", "POST"); setNote({ ok: true, text: "The key works with this model." }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  const where = data.hosted ? "in the Vercel project’s environment variables, then redeploy" : "in .env.local, then restart";
  const rows = [
    { ok: data.hasKey, title: "OpenAI API key", text: data.hasKey ? "OPENAI_API_KEY is set." : `Set OPENAI_API_KEY ${where}.` },
    { ok: data.hasStorage, title: "Storage", text: data.hasStorage ? (data.hosted ? "A private Vercel Blob store is connected." : "Saving to the data folder on this computer.") : "Connect a private Blob store to the Vercel project, then redeploy." },
    { ok: true, title: data.model.label ?? data.model.id, text: `${data.model.input ? `$${data.model.input.toFixed(2)} in and $${data.model.output!.toFixed(2)} out per million tokens. ` : ""}To use another model, set CICERO_MODEL.` },
  ];
  rows.push({
    ok: data.spent != null && data.spent < data.limit && !!data.model.input, title: "Monthly AI spending",
    text: !data.model.input ? "The price of this model isn’t known, so spending isn’t counted and the limit can’t work."
      : data.spent == null ? "The tally can’t be read right now."
      : `About $${data.spent.toFixed(2)} of $${data.limit} used this month. ${data.spent < data.limit ? "Audits, scans and chat pause at the limit." : "Audits, scans and chat are paused until next month."} To change it, set CICERO_MONTHLY_LIMIT ${where}.`,
  });
  if (data.hasStorage && data.storage !== "unlimited") rows.push({
    ok: data.storage != null && data.storage < 0.85, title: "Storage allowance",
    text: data.storage == null ? "The tally can’t be read right now."
      : `About ${Math.round(data.storage * 100)}% of Vercel’s free allowance used in the last 30 days. ${data.storage < 0.85 ? "New audits, files and runs pause at 85%," : "New audits, files and runs are paused,"} because going over locks all storage for 30 days. On a paid plan, set CICERO_STORAGE_LIMIT to none.`,
  });
  return (
    <div className="mx-auto max-w-2xl px-5 py-8 md:px-10">
      <Title>Settings</Title>
      <h1 className="font-serif text-3xl font-bold">Settings</h1>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {rows.map((r) => (
          <li key={r.title} className="flex gap-3 py-4">
            <span role="img" aria-label={r.ok ? "Ready" : "Needs attention"} className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded text-white ${r.ok ? "bg-met" : "bg-fail"}`}>{r.ok ? <Check className="size-4" strokeWidth={3} /> : <X className="size-4" strokeWidth={3} />}</span>
            <div><h2 className="font-semibold">{r.title}</h2><p className="text-sm text-soft">{r.text}</p></div>
          </li>
        ))}
      </ul>
      <button className="btn mt-5" disabled={busy || !data.hasKey} onClick={test}>Test key</button>
      {note ? <div className="mt-3">{note.ok ? <p role="status" className="rounded-md bg-met-tint px-3 py-2 text-sm text-met">{note.text}</p> : <ErrorNote>{note.text}</ErrorNote>}</div> : null}
      <section className="mt-10 text-sm text-soft">
        <h2 className="mb-1 text-lg font-semibold text-ink">Where data goes</h2>
        <p>Uploaded files are read and then dropped. Their text and the audit results are kept until you delete the audit. Text needed for each check is sent to OpenAI, with response storage turned off.</p>
        <p className="mt-2">{data.hosted ? "There is no login, so anyone with the address can see, change and delete every audit." : "Cicero is running on this computer, and other computers can’t open it. Audits are in its data folder, so back that up."}</p>
      </section>
    </div>
  );
}
