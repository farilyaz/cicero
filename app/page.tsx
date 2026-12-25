"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useData } from "@/components/client";
import { ErrorNote, Loading, ResultBar, Title } from "@/components/marks";
import { frameworks } from "@/lib/frameworks";
import { outcomeOf, outcomes, type AuditListItem } from "@/lib/types";

export default function Home() {
  const { data, error } = useData<AuditListItem[]>("/api/audits");
  if (error) return <div className="p-8"><ErrorNote>{error}</ErrorNote></div>;
  if (!data) return <><Title /><Loading /></>;
  if (!data.length) return (
    <div className="mx-auto max-w-2xl px-6 py-16 md:py-24">
      <Title />
      <h1 className="font-serif text-4xl font-bold leading-tight">Audit a company from its own documents</h1>
      <p className="mt-4 max-w-prose text-lg text-soft">Choose a standard, upload policies, records and question sheets, and Cicero checks every requirement, cites its evidence and writes the report.</p>
      <Link href="/audits/new" className="btn btn-primary mt-8 h-11 px-5 text-base"><Plus className="size-5" />New audit</Link>
    </div>
  );
  return (
    <div className="mx-auto max-w-5xl px-5 py-8 md:px-10">
      <Title />
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="font-serif text-3xl font-bold">Audits</h1>
        <Link href="/audits/new" className="btn btn-primary"><Plus className="size-4" />New audit</Link>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {data.map((a) => {
          const total = Object.values(a.counts).reduce((x, y) => x + y, 0);
          return (
            <li key={a.id}>
              <Link href={`/audits/${a.id}`} className="grid gap-x-8 gap-y-3 px-2 py-5 hover:bg-wash sm:grid-cols-[1fr_minmax(0,300px)] sm:items-center">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold">{a.company}</h2>
                  <p className="text-sm text-soft">{frameworks.find((f) => f.id === a.framework)?.name}, {a.auditType.toLowerCase()}, created {new Date(a.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p>
                </div>
                <div>
                  <ResultBar counts={a.counts} />
                  <p className="mt-1.5 text-sm">{a.status === "running" ? <span className="pulse font-medium text-tyrian">Running</span> : a.counts.PENDING === total ? <span className="text-soft">Not started</span> : outcomes[outcomeOf(a.counts)].title}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
