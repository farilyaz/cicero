import { UserError } from "./llm.ts";
import { readJson, update } from "./storage.ts";
import { emptyUsage } from "./types.ts";

type Spend = { month: string; cost: number };
const KEY = "spend.json";
const month = () => new Date().toISOString().slice(0, 7);
// Small amounts wait here, so a chat message does not cost a storage write. A restart loses at most a cent.
let pending = 0;

/** USD per calendar month (UTC) for the whole site. Anyone with the address can start audits, so there is always a limit. */
export const monthlyLimit = () => {
  const n = Number(process.env.CICERO_MONTHLY_LIMIT?.trim() || NaN);
  return Number.isFinite(n) && n >= 0 ? n : 10;
};

export async function spent(): Promise<number> {
  const s = (await readJson<Spend>(KEY))?.data;
  return (s?.month === month() ? s.cost : 0) + pending;
}

export const overLimit = () => {
  const d = new Date();
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  return new UserError(`This month’s AI spending limit of $${monthlyLimit()} has been reached. It resets on ${next}. To raise it, change CICERO_MONTHLY_LIMIT in Vercel, then redeploy.`);
};

/** What may still be spent this month. Throws when nothing is left. */
export async function budgetLeft(): Promise<number> {
  const left = monthlyLimit() - (await spent());
  if (left <= 0) throw overLimit();
  return left;
}

/** Never throws: work that is already paid for must not be lost because the tally could not be saved. */
export async function recordSpend(cost: number, now = false) {
  pending += cost;
  if (!pending || (!now && pending < 0.01)) return;
  const amount = pending;
  pending = 0;
  try {
    await update<Spend>(KEY, { month: month(), cost: 0 }, (s) => {
      if (s.month !== month()) Object.assign(s, { month: month(), cost: 0 });
      s.cost += amount;
    });
  } catch (e) {
    pending += amount;
    console.error("[cicero] could not save the spending tally:", (e as Error).message);
  }
}

/** Runs one piece of AI work inside the budget and records what it cost, even if it fails. */
export async function metered<T>(work: (usage: typeof emptyUsage) => Promise<T>): Promise<T> {
  await budgetLeft();
  const usage = { ...emptyUsage };
  try { return await work(usage); } finally { await recordSpend(usage.cost); }
}
