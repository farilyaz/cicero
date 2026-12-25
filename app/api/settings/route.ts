import { api } from "@/lib/http";
import { apiKey, client, modelId, models } from "@/lib/llm";
import { monthlyLimit, spent, storageLimit, storageUsed } from "@/lib/spend";
import { onBlob } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const GET = api(async () => {
  const id = modelId();
  return { hasKey: !!apiKey(), hasStorage: onBlob() || !process.env.VERCEL, hosted: !!process.env.VERCEL, limit: monthlyLimit(), spent: await spent().catch(() => null), storage: storageLimit() === Infinity ? "unlimited" : await storageUsed().catch(() => null), model: { id, ...models[id as keyof typeof models] } };
});
/** Confirms the key can use the chosen model, without spending tokens. */
export const POST = api(async () => {
  await client().models.retrieve(modelId(), { maxRetries: 1, timeout: 20_000 });
});
