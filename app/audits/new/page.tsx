"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call, refreshAll } from "@/components/client";
import { ErrorNote, Title } from "@/components/marks";
import { frameworks } from "@/lib/frameworks";
import { auditTypes, type Audit } from "@/lib/types";

export default function NewAudit() {
  const router = useRouter();
  const [id, setId] = useState("iso27001");
  const [company, setCompany] = useState("");
  const [auditType, setType] = useState(auditTypes[0]);
  const [scope, setScope] = useState("");
  const [leaveOut, setLeaveOut] = useState<string[]>(["integrity", "privacy"]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fw = frameworks.find((f) => f.id === id)!;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const a = await call<Audit>("/api/audits", "POST", { framework: id, company, auditType, leaveOut: fw.optional ? leaveOut : [], profile: { scope } });
      refreshAll();
      router.push(`/audits/${a.id}?tab=documents`);
    } catch (x) { setError((x as Error).message); setBusy(false); }
  }

  async function restore(file: File) {
    setBusy(true); setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const a = await call<Audit>("/api/audits/restore", "POST", body);
      refreshAll();
      router.push(`/audits/${a.id}`);
    } catch (x) { setError((x as Error).message); setBusy(false); }
  }

  return (
    <form onSubmit={create} className="mx-auto max-w-3xl px-5 py-8 md:px-10">
      <Title>New audit</Title>
      <h1 className="font-serif text-3xl font-bold">New audit</h1>
      <fieldset className="mt-7">
        <legend className="label mb-2">Standard</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {frameworks.map((f) => (
            <label key={f.id} className="flex cursor-pointer gap-3 rounded-lg border border-line p-3.5 hover:bg-wash has-checked:border-tyrian has-checked:bg-tyrian-tint has-focus-visible:outline-2 has-focus-visible:outline-tyrian">
              <input type="radio" name="standard" value={f.id} checked={id === f.id} onChange={() => setId(f.id)} className="mt-1 accent-tyrian" />
              <span><span className="block font-semibold">{f.name}</span><span className="block text-sm text-soft">{f.about}{f.requirements.length ? `. ${f.requirements.length} requirements.` : "."}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      {fw.optional ? (
        <fieldset className="mt-6">
          <legend className="label">Categories</legend>
          <p className="mb-2 text-sm text-soft">Security is always included.</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {fw.optional.map((o) => <label key={o.key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-tyrian" checked={!leaveOut.includes(o.key)} onChange={(e) => setLeaveOut((l) => (e.target.checked ? l.filter((k) => k !== o.key) : [...l, o.key]))} />{o.label}</label>)}
          </div>
        </fieldset>
      ) : null}
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <label><span className="label">Company name</span><input className="field" required maxLength={200} value={company} onChange={(e) => setCompany(e.target.value)} /></label>
        <label><span className="label">Audit type</span><select className="field" value={auditType} onChange={(e) => setType(e.target.value)}>{auditTypes.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="sm:col-span-2"><span className="label">Scope <span className="font-normal text-soft">(optional, Cicero can find it in the documents)</span></span><textarea className="field" rows={3} value={scope} onChange={(e) => setScope(e.target.value)} placeholder="Products, teams and locations covered" /></label>
      </div>
      <div className="mt-6 space-y-4"><ErrorNote>{error}</ErrorNote><button className="btn btn-primary h-10 px-5" disabled={busy || !company.trim()}>Create audit</button></div>
      <section className="mt-10 border-t border-line pt-6">
        <h2 className="font-semibold">Restore from a copy</h2>
        <p className="mt-1 max-w-prose text-sm text-soft">Brings back an audit you downloaded from its Report tab. It is added as a new audit, so nothing here is replaced.</p>
        <label className={`btn mt-3 cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-tyrian ${busy ? "pointer-events-none opacity-50" : ""}`}>Choose a .cicero file<input type="file" accept=".cicero" disabled={busy} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void restore(f); }} /></label>
      </section>
    </form>
  );
}
