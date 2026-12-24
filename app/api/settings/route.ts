import { api } from "@/lib/http";
import { UserError, apiKey, client, envKey, modelId, models, saveSetting } from "@/lib/llm";

export const dynamic = "force-dynamic";
const view = () => ({ hasKey: !!apiKey(), fromEnv: !!envKey(), hint: apiKey().slice(-4), model: modelId(), models: Object.entries(models).map(([id, m]) => ({ id, ...m })) });

export const GET = api(view);
export const PUT = api(async (req) => {
  const b = await req.json();
  if (typeof b.key === "string") {
    const key = b.key.trim();
    if (key && !/^sk-[\w-]{16,}$/.test(key)) throw new UserError("That doesn’t look like an OpenAI key. Keys start with “sk-”.");
    saveSetting("openai_key", key);
  }
  if (typeof b.model === "string") {
    if (!(b.model in models)) throw new UserError("Unknown model.");
    saveSetting("model", b.model);
  }
  return view();
});
/** Confirms the key can use the chosen model, without spending tokens. */
export const POST = api(async () => {
  await client().models.retrieve(modelId(), { maxRetries: 1, timeout: 20_000 });
});
