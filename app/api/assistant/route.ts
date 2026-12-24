import { chat, clearHistory, history } from "@/lib/assistant";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";

export const dynamic = "force-dynamic";
export const GET = api(() => history());
export const DELETE = api(() => { clearHistory(); });
export const POST = api(async (req) => {
  const { message, page } = await req.json();
  if (typeof message !== "string" || !message.trim()) throw new UserError("Type a message first.");
  const enc = new TextEncoder();
  const control = new AbortController();
  req.signal.addEventListener("abort", () => control.abort());
  return new Response(new ReadableStream({
    async start(out) {
      await chat(message.trim().slice(0, 8000), String(page ?? "").slice(0, 600), (e) => { if (!control.signal.aborted) out.enqueue(enc.encode(JSON.stringify(e) + "\n")); }, control.signal);
      if (!control.signal.aborted) out.close();
    },
    cancel: () => control.abort(),
  }), { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
});
