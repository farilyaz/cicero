import { Check, HelpCircle, Minus, X } from "lucide-react";
import { verdicts, type Counts, type Verdict } from "@/lib/types";

const look: Record<Verdict, { box: string; chip: string; bar: string }> = {
  C: { box: "bg-met text-white", chip: "bg-met-tint text-met", bar: "bg-met" },
  O: { box: "bg-warn-tint text-warn ring-1 ring-inset ring-warn", chip: "bg-warn-tint text-warn", bar: "bg-[#d99a22]" },
  NC_MINOR: { box: "bg-fail-tint text-fail ring-1 ring-inset ring-fail", chip: "bg-fail-tint text-fail", bar: "bg-[#dd7a72]" },
  NC_MAJOR: { box: "bg-fail text-white", chip: "bg-fail text-white", bar: "bg-fail" },
  NE: { box: "bg-white text-soft ring-1 ring-inset ring-soft", chip: "bg-wash text-ink", bar: "bg-[#9aa0b2]" },
  NA: { box: "bg-wash text-soft", chip: "bg-wash text-soft", bar: "bg-[#cfd2dc]" },
  PENDING: { box: "bg-white ring-1 ring-inset ring-line", chip: "bg-white text-soft ring-1 ring-inset ring-line", bar: "bg-wash" },
};
const icons = { C: Check, O: Check, NC_MINOR: X, NC_MAJOR: X, NE: HelpCircle, NA: Minus, PENDING: null };

/** Tick, cross, question mark or dash. Shape carries the meaning, colour only repeats it. */
export function Mark({ verdict, busy = false }: { verdict: Verdict; busy?: boolean }) {
  const Icon = icons[verdict];
  return (
    <span role="img" aria-label={verdicts[verdict].label} title={verdicts[verdict].label} className={`grid size-6 shrink-0 place-items-center rounded ${look[verdict].box} ${busy ? "pulse" : ""}`}>
      {Icon ? <Icon className="size-4" strokeWidth={3} /> : null}
    </span>
  );
}

export const Chip = ({ verdict }: { verdict: Verdict }) => (
  <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${look[verdict].chip}`}>{verdicts[verdict].label}</span>
);

const barOrder: Verdict[] = ["C", "O", "NE", "NC_MINOR", "NC_MAJOR", "NA", "PENDING"];
export function ResultBar({ counts, className = "h-2" }: { counts: Counts; className?: string }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const parts = barOrder.filter((v) => counts[v]);
  return (
    <div role="img" aria-label={parts.map((v) => `${verdicts[v].label}: ${counts[v]}`).join(", ") || "No requirements"} className={`flex w-full gap-0.5 overflow-hidden rounded-sm ${total ? "" : "bg-wash"} ${className}`}>
      {parts.map((v) => <span key={v} title={`${verdicts[v].label}: ${counts[v]}`} className={look[v].bar} style={{ flexGrow: counts[v], flexBasis: 3 }} />)}
    </div>
  );
}

export const ErrorNote = ({ children }: { children: React.ReactNode }) =>
  children ? <p role="alert" className="rounded-md bg-fail-tint px-3 py-2 text-sm text-fail">{children}</p> : null;

/** Waits a moment, so that a quick answer does not flash a message first. */
export const Loading = () => <p role="status" className="later p-8 text-soft">Loading…</p>;

/** Names the browser tab, so several audits can be told apart. */
export const Title = ({ children }: { children?: string }) => <title>{children ? `${children} | Cicero` : "Cicero"}</title>;
