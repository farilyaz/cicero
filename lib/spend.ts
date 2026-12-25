import { UserError, settingsPlace } from "./llm.ts";
import { onBlob, readJson, update, used } from "./storage.ts";
import { emptyUsage } from "./types.ts";

type Spend = { month: string; cost: number; /** Storage writes and reads on each day. */ days?: Record<string, [number, number]> };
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
  return new UserError(`This month’s AI spending limit of $${monthlyLimit()} has been reached. It resets on ${next}. To raise it, change CICERO_MONTHLY_LIMIT ${settingsPlace()}.`);
};

/** What may still be spent this month. Throws when nothing is left. */
export async function budgetLeft(): Promise<number> {
  const left = monthlyLimit() - (await spent());
  if (left <= 0) throw overLimit();
  return left;
}

/**
 * Storage writes allowed in 30 days. Vercel's free plan gives 2,000 writes and five times as many reads, and locks the whole
 * store for 30 days when either runs out. Set CICERO_STORAGE_LIMIT to "none" on a paid plan.
 */
export const storageLimit = () => {
  const v = process.env.CICERO_STORAGE_LIMIT?.trim(), n = Number(v || NaN);
  return Number.isFinite(n) && n > 0 ? n : v === "none" || !onBlob() ? Infinity : 2000;
};

const day = (ago = 0) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

/** Share of the storage allowance used in the last 30 days, from 0 to 1. Reads count too, whichever is closer to its limit. */
export async function storageUsed(): Promise<number> {
  const limit = storageLimit();
  if (limit === Infinity) return 0;
  const days = Object.entries((await readJson<Spend>(KEY))?.data.days ?? {}).filter(([d]) => d > day(30));
  const sum = (i: 0 | 1) => days.reduce((n, [, x]) => n + x[i], 0);
  return Math.max((sum(0) + used.writes) / limit, (sum(1) + used.reads) / (limit * 5));
}

/** Refuses new audits, files and runs while there is still room to open, correct and download what exists. */
export async function storageLeft() {
  if ((await storageUsed()) >= 0.85) throw new UserError("Cicero has paused new audits, files and runs, because the storage allowance is nearly used up. Going over it would lock every audit for 30 days. You can still open, edit and download everything. On a paid Vercel plan, set CICERO_STORAGE_LIMIT to none.");
}

/** Never throws: work that is already paid for must not be lost because the tally could not be saved. */
export async function recordSpend(cost: number, now = false) {
  pending += cost;
  // The tally costs a write itself, so small amounts of use wait as well.
  const busy = used.writes >= 10 || used.reads >= 100;
  if (!busy && (!pending || (!now && pending < 0.01))) return;
  const amount = pending, { writes, reads } = used;
  pending = 0; used.writes = used.reads = 0;
  try {
    await update<Spend>(KEY, { month: month(), cost: 0 }, (s) => {
      if (s.month !== month()) Object.assign(s, { month: month(), cost: 0 });
      s.cost += amount;
      const today = s.days?.[day()] ?? [0, 0];
      s.days = { ...Object.fromEntries(Object.entries(s.days ?? {}).filter(([d]) => d > day(30))), [day()]: [today[0] + writes, today[1] + reads] };
    });
  } catch (e) {
    pending += amount; used.writes += writes; used.reads += reads;
    console.error("[cicero] could not save the spending tally:", (e as Error).message);
  }
}

/** Runs one piece of AI work inside the budget and records what it cost, even if it fails. */
export async function metered<T>(work: (usage: typeof emptyUsage) => Promise<T>): Promise<T> {
  await budgetLeft();
  const usage = { ...emptyUsage };
  try { return await work(usage); } finally { await recordSpend(usage.cost); }
}
