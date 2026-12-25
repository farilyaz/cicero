"use client";
import { useCallback, useEffect, useState } from "react";

export async function call<T = unknown>(url: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, { method, body: form ? body : body === undefined ? undefined : JSON.stringify(body), headers: form || body === undefined ? undefined : { "content-type": "application/json" } });
  } catch {
    throw new Error("Couldn’t reach Cicero. Check that it is still running.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Try again.");
  return data as T;
}

/** Anything that changes data calls this, and every open view reloads. */
export const refreshAll = () => window.dispatchEvent(new Event("cicero:refresh"));

export function useData<T>(url: string, pollWhile?: (d: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => call<T>(url).then((d) => { setData(d); setError(""); }, (e) => setError(e.message)), [url]);
  useEffect(() => {
    void load();
    window.addEventListener("cicero:refresh", load);
    return () => window.removeEventListener("cicero:refresh", load);
  }, [load]);
  const poll = !!data && !!pollWhile?.(data);
  useEffect(() => {
    if (!poll) return;
    // Progress is saved every 15 seconds or so. A tab nobody is looking at should not use up the storage quota.
    const tick = () => { if (!document.hidden) void load(); };
    const t = setInterval(tick, 8000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [poll, load]);
  return { data, error, reload: load };
}
