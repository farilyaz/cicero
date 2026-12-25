"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquare, Plus, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AuditListItem } from "@/lib/types";
import { frameworks } from "@/lib/frameworks";
import { Assistant } from "./assistant";
import { useData } from "./client";

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { data: audits } = useData<AuditListItem[]>("/api/audits");
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(window.innerWidth >= 1200 && localStorage.getItem("cicero:panel") !== "closed"); }, []);
  // After closing the assistant, the keyboard carries on from the button that opened it.
  const back = useRef(false);
  useEffect(() => { if (!open && back.current) { back.current = false; [...document.querySelectorAll<HTMLElement>("[data-ask]")].find((b) => b.getClientRects().length)?.focus(); } }, [open]);
  const [asked, setAsked] = useState(false);
  const toggle = (v: boolean) => { setOpen(v); setAsked(v); localStorage.setItem("cicero:panel", v ? "open" : "closed"); };

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <nav aria-label="Main" className="flex shrink-0 items-center gap-1 border-b border-line md:w-60 md:flex-col md:items-stretch md:gap-0 md:border-b-0 md:border-r">
        <Link href="/" className="flex items-stretch gap-3 px-4 md:h-16 md:px-5">
          <span aria-hidden className="w-2.5 bg-tyrian" />
          <span className="self-center py-3 font-serif text-2xl font-bold leading-none">Cicero</span>
        </Link>
        <div className="ml-auto flex items-center gap-1 p-2 md:order-3 md:ml-0 md:mt-auto md:border-t md:border-line md:p-3">
          <Link href="/settings" aria-current={path === "/settings" ? "page" : undefined} className="btn btn-quiet justify-start aria-[current]:bg-wash aria-[current]:text-ink md:w-full"><Settings className="size-4" /><span className="max-md:sr-only">Settings</span></Link>
          <button data-ask className="btn btn-quiet md:hidden" onClick={() => toggle(true)} aria-label="Ask Cicero"><MessageSquare className="size-4" /></button>
        </div>
        <div className="hidden min-h-0 flex-1 overflow-y-auto p-3 md:block">
          <Link href="/audits/new" className="btn btn-primary mb-4 w-full"><Plus className="size-4" />New audit</Link>
          <ul className="space-y-0.5">
            {audits?.map((a) => {
              const here = path === `/audits/${a.id}`;
              return (
                <li key={a.id}>
                  <Link href={`/audits/${a.id}`} aria-current={here ? "page" : undefined} className="block rounded-md px-3 py-2 hover:bg-wash aria-[current]:bg-tyrian-tint">
                    <span className="block truncate text-sm font-medium">{a.company}</span>
                    <span className="block text-xs text-soft">{frameworks.find((f) => f.id === a.framework)?.short}, {new Date(a.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}{a.status === "running" ? <span className="pulse font-medium text-tyrian">, running</span> : null}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
      <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      {open ? <Assistant status={audits?.find((a) => path === `/audits/${a.id}`)?.status} focus={asked} onClose={() => { back.current = true; toggle(false); }} /> : (
        <button data-ask onClick={() => toggle(true)} className="btn fixed bottom-5 right-5 z-20 hidden h-11 shadow-lg md:inline-flex"><MessageSquare className="size-4 text-tyrian" />Ask Cicero</button>
      )}
    </div>
  );
}
