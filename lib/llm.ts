import { BlobError, BlobServiceNotAvailable, BlobServiceRateLimited, BlobStoreSuspendedError } from "@vercel/blob";
import OpenAI from "openai";
import { z } from "zod";
import type { Usage } from "./types.ts";

/** USD per million tokens, from OpenAI's pricing page in December 2026. */
export const models = {
  "gpt-6-luna": { label: "GPT-6 Luna", note: "Lowest cost", input: 0.1, cached: 0.01, output: 0.5 },
  "gpt-6.1-terra": { label: "GPT-6.1 Terra", note: "About 10 times the cost, stronger judgement", input: 1, cached: 0.05, output: 5 },
  "gpt-6.2-sol": { label: "GPT-6.2 Sol", note: "About 20 times the cost", input: 2, cached: 0.1, output: 10 },
} as const;
export type ModelId = keyof typeof models;

export const apiKey = () => process.env.OPENAI_API_KEY?.trim() ?? "";
export const modelId = () => process.env.CICERO_MODEL?.trim() || "gpt-6-luna";

export class UserError extends Error {}

export function client(): OpenAI {
  const key = apiKey();
  if (!key) throw noKey();
  return new OpenAI({ apiKey: key, maxRetries: 5, timeout: 90_000 });
}

/** Saving a prompt for reuse costs a quarter more than sending it, and reading it back a tenth. */
export function costOf(model: string, u: { input: number; cached: number; written?: number; output: number }) {
  const p = models[model as ModelId];
  return p ? ((u.input - u.cached + (u.written ?? 0) * 0.25) * p.input + u.cached * p.cached + u.output * p.output) / 1e6 : 0;
}

export function addUsage(total: Usage, model: string, usage: OpenAI.Responses.ResponseUsage | null | undefined) {
  if (!usage) return;
  const u = { input: usage.input_tokens, cached: usage.input_tokens_details?.cached_tokens ?? 0, written: usage.input_tokens_details?.cache_write_tokens ?? 0, output: usage.output_tokens };
  total.input += u.input; total.cached += u.cached; total.output += u.output;
  total.cost += costOf(model, u); total.calls++;
}

/** One structured call. Company content is sent with store: false. Text in "shared" repeats across calls, so only that part is cached. */
export async function ask<T extends z.ZodType>(o: {
  name: string; schema: T; instructions: string; shared?: string; input: string | OpenAI.Responses.ResponseInput;
  effort: "low" | "medium"; usage: Usage; signal?: AbortSignal;
}): Promise<z.infer<T>> {
  const model = modelId();
  const { $schema: _, ...schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  const body = {
    model, instructions: o.instructions, store: false,
    input: o.shared && typeof o.input === "string"
      ? [{ role: "user" as const, content: [{ type: "input_text" as const, text: o.shared, prompt_cache_breakpoint: { mode: "explicit" as const } }, { type: "input_text" as const, text: o.input }] }]
      : o.input,
    // Without this, the changing end of every call would be saved too, at a surcharge and never reused.
    prompt_cache_options: { mode: "explicit" as const },
    reasoning: { effort: o.effort },
    text: { format: { type: "json_schema" as const, name: o.name, schema, strict: true } },
  };
  let last: unknown;
  // One retry covers the rare truncated or malformed answer.
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await client().responses.create(body, { signal: o.signal });
    addUsage(o.usage, model, res.usage);
    try {
      if (res.status === "incomplete") throw new Error(`The model stopped early (${res.incomplete_details?.reason}).`);
      return o.schema.parse(JSON.parse(res.output_text));
    } catch (e) { last = e; }
  }
  throw new Error(`The model gave an unusable answer: ${last instanceof Error ? last.message.slice(0, 200) : last}`);
}

/** Where settings are changed, which depends on where Cicero runs. */
export const settingsPlace = () => (process.env.VERCEL ? "in Vercel, then redeploy" : "in the file .env.local, then restart Cicero");
export const noKey = () => new UserError(`OPENAI_API_KEY isn’t set. Add it ${settingsPlace()}.`);

// Reading from a paused store gives a plain 403 instead of the error made for it.
const paused = (e: unknown) => e instanceof BlobStoreSuspendedError || (e instanceof BlobError && /failed to fetch blob: 403/i.test(e.message));

export function explain(e: unknown): string {
  if (e instanceof UserError) return e.message;
  if (paused(e)) return "Vercel has paused this site’s storage, usually because the free monthly limit was reached. Your audits are not deleted. On the free plan it comes back after 30 days, or at once if you upgrade.";
  if (e instanceof BlobServiceRateLimited || e instanceof BlobServiceNotAvailable) return "Vercel’s storage is busy. Wait a minute, then try again.";
  if (e instanceof OpenAI.APIError) {
    if (e.status === 401) return `OpenAI rejected the API key. Replace OPENAI_API_KEY ${settingsPlace()}.`;
    if (e.status === 403 || e.status === 404) return `This key can’t use the model ${modelId()}. Set CICERO_MODEL to one it can use.`;
    if (e.status === 429) return e.code === "insufficient_quota"
      ? "Your OpenAI account has no credit left. Add credit, then continue the audit."
      : "OpenAI’s rate limit was reached. Wait a minute, then continue the audit.";
    if (e.status == null) return "Couldn’t reach OpenAI. Check your internet connection, then try again.";
  }
  // A mistake in the program. Its message helps nobody outside, and the log has it.
  if (e instanceof TypeError || e instanceof SyntaxError || e instanceof RangeError || e instanceof ReferenceError) return "Something went wrong on the server. Try again.";
  return e instanceof Error ? e.message : String(e);
}
