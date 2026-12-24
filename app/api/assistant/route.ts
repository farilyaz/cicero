import { chat, type Turn } from "@/lib/assistant";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";

export const maxDuration = 300;
export const POST = api(async (req) => {
  const { message, page, past } = await req.json();
  if (typeof message !== "string" || !message.trim()) throw new UserError("Type a message first.");
  const turns: Turn[] = (Array.isArray(past) ? past : []).filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.content === "string" && t.content.trim()).slice(-16).map((t) => ({ role: t.role, content: t.content.slice(0, 8000) }));
  const enc = new TextEncoder();
  const control = new AbortController();
  req.signal.addEventListener("abort", () => control.abort());
  return new Response(new ReadableStream({
    async start(out) {
      await chat(message.trim().slice(0, 8000), turns, String(page ?? "").slice(0, 600), new URL(req.url).origin, (e) => { if (!control.signal.aborted) out.enqueue(enc.encode(JSON.stringify(e) + "\n")); }, control.signal);
      if (!control.signal.aborted) out.close();
    },
    cancel: () => control.abort(),
  }), { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});
