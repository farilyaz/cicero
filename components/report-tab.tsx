"use client";
import { Download, Plus, Sheet, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { auditTypes, closingTopics, openingTopics, profileFields, today, type AuditDetail, type Profile, type ProfileField } from "@/lib/types";
import { call, refreshAll } from "./client";
import { ErrorNote } from "./marks";

const long = new Set<ProfileField>(["address", "siteAddress", "scope", "exclusions", "brief", "objective"]);
const dates = new Set<ProfileField>(["auditDate", "preparedDate", "reviewedDate", "nextAuditDate"]);
const parts: [string, ProfileField[]][] = [
  ["People and dates", ["leadAuditor", "preparedDate", "reviewer", "reviewedDate", "auditTeam", "auditDate", "auditBody", "nextAuditType", "nextAuditDate"]],
  ["Organization", ["representative", "email", "phone", "employees", "users", "servers", "workstations", "eaCode", "address", "siteAddress", "scope", "exclusions", "brief", "objective"]],
  ["Changes since the last audit", ["manDaysAdequate", "changeEmployees", "changeScope", "changeOther"]],
];
const label = Object.fromEntries(profileFields) as Record<ProfileField, string>;

export function Report({ data, reload, onEdit }: { data: AuditDetail; reload: () => Promise<void>; onEdit: (dirty: boolean) => void }) {
  const { audit } = data;
  const router = useRouter();
  const [form, setForm] = useState<Profile>(audit.profile);
  const [head, setHead] = useState({ company: audit.company, auditType: audit.auditType });
  const [seen, setSeen] = useState(audit.updatedAt);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [logo, setLogo] = useState(audit.logos);
  // Pick up changes made by the assistant, unless there are unsaved edits here.
  if (seen !== audit.updatedAt) { setSeen(audit.updatedAt); setLogo(audit.logos); if (!dirty) { setForm(audit.profile); setHead({ company: audit.company, auditType: audit.auditType }); } }

  const edit = (patch: Partial<Profile>) => { setForm({ ...form, ...patch }); setDirty(true); };
  const guard = async (work: () => Promise<unknown>) => { setError(""); try { await work(); await reload(); return true; } catch (e) { setError((e as Error).message); return false; } };
  const save = async () => { if (await guard(() => call(`/api/audits/${audit.id}`, "PATCH", { ...head, profile: form }))) { setDirty(false); refreshAll(); } };
  useEffect(() => {
    onEdit(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, onEdit]);
  const url = `/api/audits/${audit.id}/report`;
  const copy = () => guard(async () => {
    const res = await fetch(`/api/audits/${audit.id}/copy`);
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The copy could not be made. Try again.");
    const a = document.createElement("a"), href = URL.createObjectURL(await res.blob());
    a.href = href; a.download = `Cicero copy - ${audit.company} - ${today()}.cicero`; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  });

  const topics = (title: string, key: "openingTopics" | "closingTopics", all: string[]) => (
    <fieldset>
      <div className="mb-2 flex items-center justify-between"><legend className="float-left font-semibold">{title}</legend><button type="button" className="btn btn-quiet h-7 px-2" onClick={() => edit({ [key]: form[key].length === all.length ? [] : all })}>{form[key].length === all.length ? "Clear all" : "Tick all"}</button></div>
      <div className="space-y-1.5">{all.map((t) => <label key={t} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-tyrian" checked={form[key].includes(t)} onChange={(e) => edit({ [key]: e.target.checked ? [...form[key], t] : form[key].filter((x) => x !== t) })} />{t}</label>)}</div>
    </fieldset>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        <a className="btn btn-primary" href={`${url}?download`}><Download className="size-4" />Download PDF</a>
        <a className="btn" href={`${url}?format=xlsx`}><Sheet className="size-4" />Corrective action sheet</a>
        {audit.run.status !== "done" ? <p className="text-sm text-soft">The audit isn’t finished, so this is a draft.</p> : null}
      </div>
      <iframe title="Report preview" src={`${url}?v=${encodeURIComponent(audit.run.status === "running" ? "running" : audit.updatedAt)}`} className="h-[70dvh] w-full rounded-lg border border-line bg-wash" />

      <form className="space-y-8" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div>
          <h2 className="text-xl font-semibold">Report details</h2>
          <p className="mt-1 max-w-prose text-sm text-soft">Cicero fills in what it finds in the documents. Blank fields print as “Not provided”, and only topics you tick print as discussed.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label><span className="label">Company name</span><input className="field" required value={head.company} onChange={(e) => { setHead({ ...head, company: e.target.value }); setDirty(true); }} /></label>
          <label><span className="label">Audit type</span><select className="field" value={head.auditType} onChange={(e) => { setHead({ ...head, auditType: e.target.value }); setDirty(true); }}>{auditTypes.map((t) => <option key={t}>{t}</option>)}</select></label>
          {([["body", "Audit body logo"], ["company", "Company logo"]] as const).map(([which, title]) => (
            <div key={which}><span className="label">{title}</span>
              <div className="flex gap-2">
                <label className="btn cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-tyrian">{logo[which] ? "Replace" : "Upload PNG or JPEG"}<input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const body = new FormData(); body.set("file", f); void guard(() => call(`/api/audits/${audit.id}/logo?which=${which}`, "POST", body)); }} /></label>
                {logo[which] ? <button type="button" className="btn btn-quiet" onClick={() => guard(() => call(`/api/audits/${audit.id}/logo?which=${which}`, "DELETE"))}>Remove</button> : null}
              </div>
            </div>
          ))}
        </div>
        {parts.map(([title, keys]) => (
          <fieldset key={title}>
            <legend className="mb-3 font-semibold">{title}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {keys.map((k) => (
                <label key={k} className={long.has(k) ? "sm:col-span-2" : ""}>
                  <span className="label">{label[k]}{form.autofilled.includes(k) && form[k] === audit.profile[k] ? <span className="ml-2 font-normal text-tyrian">found in documents, please check</span> : null}</span>
                  {long.has(k) ? <textarea className="field" rows={2} value={form[k]} onChange={(e) => edit({ [k]: e.target.value })} /> : <input className="field" type={dates.has(k) ? "date" : "text"} value={form[k]} onChange={(e) => edit({ [k]: e.target.value })} />}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <fieldset>
          <legend className="mb-3 font-semibold">Meeting attendees</legend>
          <div className="space-y-2">
            {form.attendees.map((a, i) => (
              <div key={i} className="flex gap-2">
                {(["name", "designation"] as const).map((k) => <input key={k} className="field" aria-label={k === "name" ? "Name" : "Designation"} placeholder={k === "name" ? "Name" : "Designation"} value={a[k]} onChange={(e) => edit({ attendees: form.attendees.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />)}
                <button type="button" className="btn btn-quiet px-2" aria-label="Remove attendee" onClick={() => edit({ attendees: form.attendees.filter((_, j) => j !== i) })}><X className="size-4" /></button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => edit({ attendees: [...form.attendees, { name: "", designation: "" }] })}><Plus className="size-4" />Add attendee</button>
          </div>
        </fieldset>
        <div className="grid gap-8 md:grid-cols-2">{topics("Opening meeting", "openingTopics", openingTopics)}{topics("Closing meeting", "closingTopics", closingTopics)}</div>
        <ErrorNote>{error}</ErrorNote>
        <div className="sticky bottom-0 -mx-2 flex items-center gap-3 border-t border-line bg-white px-2 py-3"><button className="btn btn-primary" disabled={!dirty}>Save details</button>{dirty ? <span className="text-sm text-soft">Unsaved changes</span> : null}</div>
      </form>
      <section className="border-t border-line pt-6">
        <h2 className="font-semibold">Keep a copy</h2>
        <p className="mt-1 max-w-prose text-sm text-soft">Saves the whole audit to your computer, including the text of every document. You can restore it from the New audit page. Store it as carefully as the documents themselves.</p>
        <button type="button" className="btn mt-3" onClick={copy}><Download className="size-4" />Download a copy</button>
      </section>
      <section className="border-t border-line pt-6">
        <h2 className="font-semibold">Delete this audit</h2>
        <p className="mt-1 text-sm text-soft">Removes the audit, its files and its results. The only way back is a copy you downloaded first.</p>
        <button className="btn mt-3 text-fail" onClick={async () => { if (confirm(`Delete the audit for ${audit.company}, with all its files and results?`) && (await call(`/api/audits/${audit.id}`, "DELETE").then(() => true, (e) => { setError(e.message); return false; }))) { router.push("/"); refreshAll(); } }}>Delete audit</button>
      </section>
    </div>
  );
}
