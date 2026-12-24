"use client";
import { useState } from "react";
import { call, useData } from "@/components/client";
import { ErrorNote } from "@/components/marks";

type S = { hasKey: boolean; fromEnv: boolean; hint: string; model: string; models: { id: string; label: string; note: string; input: number; output: number }[] };

export default function SettingsPage() {
  const { data, error, reload } = useData<S>("/api/settings");
  const [key, setKey] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="p-8"><ErrorNote>{error}</ErrorNote></div>;
  if (!data) return null;

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true); setNote(null);
    try { await work(); setNote({ ok: true, text: done }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    await reload(); setBusy(false);
  };

  return (
    <div className="mx-auto max-w-2xl px-5 py-8 md:px-10">
      <h1 className="font-serif text-3xl font-bold">Settings</h1>
      <section className="mt-8">
        <h2 className="text-lg font-semibold">OpenAI API key</h2>
        <p className="mt-1 text-sm text-soft">{data.hasKey ? <>A key ending in <span className="font-medium text-ink">{data.hint}</span> is saved{data.fromEnv ? " in .env.local" : ""}.</> : "Cicero needs a key to read documents and answer questions."} It is stored only on this computer.</p>
        {data.fromEnv ? null : (
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await call("/api/settings", "PUT", { key }); setKey(""); await call("/api/settings", "POST"); }, "Key saved, and it works."); }}>
            <input className="field" type="password" autoComplete="off" aria-label="OpenAI API key" placeholder={data.hasKey ? "Paste a new key to replace it" : "sk-…"} value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn btn-primary" disabled={busy || !key.trim()}>Save key</button>
          </form>
        )}
        {data.hasKey ? (
          <div className="mt-3 flex gap-2">
            <button className="btn" disabled={busy} onClick={() => act(() => call("/api/settings", "POST"), "The key works.")}>Test key</button>
            {data.fromEnv ? null : <button className="btn btn-quiet" disabled={busy} onClick={() => act(() => call("/api/settings", "PUT", { key: "" }), "Key removed.")}>Remove key</button>}
          </div>
        ) : null}
        {note ? <div className="mt-3">{note.ok ? <p role="status" className="rounded-md bg-met-tint px-3 py-2 text-sm text-met">{note.text}</p> : <ErrorNote>{note.text}</ErrorNote>}</div> : null}
      </section>
      <fieldset className="mt-10">
        <legend className="text-lg font-semibold">Model</legend>
        <div className="mt-3 space-y-2">
          {data.models.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3.5 hover:bg-wash has-checked:border-tyrian has-checked:bg-tyrian-tint">
              <input type="radio" name="model" className="mt-1 accent-tyrian" checked={data.model === m.id} disabled={busy} onChange={() => act(() => call("/api/settings", "PUT", { model: m.id }), `Cicero now uses ${m.label}.`)} />
              <span><span className="block font-semibold">{m.label}</span><span className="block text-sm text-soft">{m.note}. ${m.input.toFixed(2)} in and ${m.output.toFixed(2)} out per million tokens.</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <section className="mt-10 border-t border-line pt-6 text-sm text-soft">
        <h2 className="mb-1 text-lg font-semibold text-ink">Where data goes</h2>
        <p>Audits and files stay on this computer. Text needed for each check is sent to OpenAI, with response storage turned off.</p>
      </section>
    </div>
  );
}
