import { BlobPreconditionFailedError, del, get, put } from "@vercel/blob";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Vercel Blob when a store is connected, otherwise a local folder for development and tests. */
export const onBlob = () => !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
export class StorageMissing extends Error {}

const root = () => {
  if (process.env.VERCEL) throw new StorageMissing("Storage isn’t connected. Add a private Blob store to this Vercel project.");
  return path.resolve(/*turbopackIgnore: true*/ process.env.CICERO_DATA_DIR || "./data");
};
const local = (key: string) => path.join(root(), key);
const tag = (s: Buffer | string) => crypto.createHash("sha1").update(s).digest("hex");

export class Conflict extends Error { message = "Someone else changed this at the same time. Try again."; }
/** Compressed responses carry a weak tag (W/"…"), which conditional writes never accept. */
export const strongTag = (etag: string) => etag.replace(/^W\//, "");
export type Stored<T> = { data: T; etag: string };

/** What this process has asked of the store and not yet added to the tally. Vercel's free plan locks the store when a month's allowance is used up. */
export const used = { writes: 0, reads: 0 };

/** fresh skips the CDN cache. Every fresh read counts toward Blob's monthly quota, so it is only used for data that changes. */
export async function readBytes(key: string, fresh = true): Promise<Stored<Buffer> | null> {
  used.reads++;
  if (onBlob()) {
    const r = await get(key, { access: "private", useCache: !fresh, headers: { "accept-encoding": "identity" } });
    if (!r || r.statusCode !== 200) return null;
    return { data: Buffer.from(await new Response(r.stream).arrayBuffer()), etag: strongTag(r.blob.etag) };
  }
  try { const data = fs.readFileSync(local(key)); return { data, etag: tag(data) }; } catch (e) { if (e instanceof StorageMissing) throw e; return null; }
}

export async function readJson<T>(key: string, fresh = true): Promise<Stored<T> | null> {
  const r = await readBytes(key, fresh);
  return r && { data: JSON.parse(r.data.toString("utf8")) as T, etag: r.etag };
}

/** etag null means the key must not exist yet. A lost race throws Conflict instead of overwriting. */
export async function writeJson(key: string, data: unknown, etag: string | null): Promise<string> {
  const body = JSON.stringify(data);
  used.writes++;
  if (onBlob()) {
    try {
      const r = await put(key, body, { access: "private", contentType: "application/json", addRandomSuffix: false, cacheControlMaxAge: 3600, ...(etag ? { ifMatch: etag } : { allowOverwrite: false }) });
      return strongTag(r.etag);
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || (!etag && e instanceof Error && /already exists/i.test(e.message))) throw new Conflict();
      throw e;
    }
  }
  const file = local(key);
  const now = fs.existsSync(file) ? tag(fs.readFileSync(file)) : null;
  if (now !== etag) throw new Conflict();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, body, { mode: 0o600 });
  return tag(body);
}

/** Read, change, write. Runs again from the latest data if someone else wrote in between. */
export async function update<T>(key: string, initial: T | null, change: (data: T) => void): Promise<Stored<T> | null> {
  for (let i = 0; ; i++) {
    const now = await readJson<T>(key);
    if (!now && initial == null) return null;
    const data = now?.data ?? structuredClone(initial!);
    change(data);
    try { return { data, etag: await writeJson(key, data, now?.etag ?? null) }; } catch (e) {
      if (!(e instanceof Conflict) || i >= 5) throw e;
      await new Promise((r) => setTimeout(r, 80 * (i + 1) * (1 + Math.random())));
    }
  }
}

export async function remove(keys: string[]) {
  if (!keys.length) return;
  if (onBlob()) await del(keys);
  else for (const k of keys) fs.rmSync(local(k), { force: true });
}
