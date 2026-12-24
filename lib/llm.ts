import OpenAI from "openai";
import { z } from "zod";
import { get, run } from "./db.ts";
import type { Usage } from "./types.ts";

/** USD per million tokens, from OpenAI's pricing page in December 2026. */
export const models = {
  "gpt-6-luna": { label: "GPT-6 Luna", note: "Lowest cost", input: 0.1, cached: 0.01, output: 0.5 },
  "gpt-6.1-terra": { label: "GPT-6.1 Terra", note: "About 10 times the cost, stronger judgement", input: 1, cached: 0.05, output: 5 },
  "gpt-6.2-sol": { label: "GPT-6.2 Sol", note: "About 20 times the cost", input: 2, cached: 0.1, output: 10 },
} as const;
export type ModelId = keyof typeof models;

const setting = (key: string) => get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value ?? "";
export function saveSetting(key: string, value: string) {
  run("INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}

export const envKey = () => process.env.OPENAI_API_KEY?.trim() ?? "";
export const apiKey = () => envKey() || setting("openai_key");
export const modelId = () => setting("model") || process.env.CICERO_MODEL || "gpt-6-luna";

export class UserError extends Error {}

export function client(): OpenAI {
  const key = apiKey();
  if (!key) throw new UserError("Add your OpenAI API key in Settings first.");
  return new OpenAI({ apiKey: key, maxRetries: 6, timeout: 180_000 });
}

export function costOf(model: string, u: { input: number; cached: number; output: number }) {
  const p = models[model as ModelId];
  return p ? ((u.input - u.cached) * p.input + u.cached * p.cached + u.output * p.output) / 1e6 : 0;
}

export function addUsage(total: Usage, model: string, usage: OpenAI.Responses.ResponseUsage | null | undefined) {
  if (!usage) return;
  const u = { input: usage.input_tokens, cached: usage.input_tokens_details?.cached_tokens ?? 0, output: usage.output_tokens };
  total.input += u.input; total.cached += u.cached; total.output += u.output;
  total.cost += costOf(model, u); total.calls++;
}

/** One structured call. Company content is sent with store: false. */
export async function ask<T extends z.ZodType>(o: {
  name: string; schema: T; instructions: string; input: string | OpenAI.Responses.ResponseInput;
  effort: "low" | "medium"; usage: Usage; signal?: AbortSignal;
}): Promise<z.infer<T>> {
  const model = modelId();
  const { $schema: _, ...schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  const body = {
    model, instructions: o.instructions, input: o.input, store: false, reasoning: { effort: o.effort },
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

export function explain(e: unknown): string {
  if (e instanceof UserError) return e.message;
  if (e instanceof OpenAI.APIError) {
    if (e.status === 401) return "OpenAI rejected the API key. Check it in Settings.";
    if (e.status === 403 || e.status === 404) return `This key can’t use the model ${modelId()}. Choose another in Settings.`;
    if (e.status === 429) return e.code === "insufficient_quota"
      ? "Your OpenAI account has no credit left. Add credit, then continue the audit."
      : "OpenAI’s rate limit was reached. Wait a minute, then continue the audit.";
    if (e.status == null) return "Couldn’t reach OpenAI. Check your internet connection, then try again.";
  }
  return e instanceof Error ? e.message : String(e);
}
