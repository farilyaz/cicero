import { transcribe } from "@/lib/agents";
import { addDocument, addDocuments, load } from "@/lib/audits";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";
import { sent, sentForm, shapes } from "@/lib/request";
import { readBytes, remove } from "@/lib/storage";

export const maxDuration = 300;
const LIMIT = 30 * 1024 * 1024;
type Kind = "auto" | "evidence" | "questionnaire";
const kindOf = (v: unknown): Kind => (v === "questionnaire" || v === "evidence" ? v : "auto");

export const POST = api<{ id: string }>(async (req, { id }) => {
  await load(id);
  let name: string, bytes: Buffer, kind: Kind, temporary = "";
  if (req.headers.get("content-type")?.includes("application/json")) {
    // Large files arrive through temporary storage, because Vercel limits request size.
    const b = await sent(req, shapes.stored);
    temporary = b.pathname;
    if (!temporary.startsWith(`uploads/${id}/`) || temporary.includes("..")) throw new UserError("That upload was not found.");
    const r = await readBytes(temporary);
    if (!r) throw new UserError("The upload didn’t arrive. Try again.");
    [name, bytes, kind] = [b.name || "file", r.data, kindOf(b.kind)];
  } else {
    const form = await sentForm(req);
    const files = form.getAll("file").filter((f) => f instanceof File);
    if (files.length > 1) {
      if (files.length > 10) throw new UserError("Send at most 10 files at a time.");
      if (files.reduce((n, f) => n + f.size, 0) > LIMIT) throw new UserError("Files must be smaller than 30 MB.");
      return addDocuments(id, await Promise.all(files.map(async (f) => ({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()) }))), kindOf(form.get("kind")), transcribe);
    }
    const [file] = files;
    if (!(file instanceof File)) throw new UserError("No file was received.");
    [name, bytes, kind] = [file.name, Buffer.from(await file.arrayBuffer()), kindOf(form.get("kind"))];
  }
  try {
    if (bytes.length > LIMIT) throw new UserError("Files must be smaller than 30 MB.");
    return await addDocument(id, name, bytes, kind, transcribe);
  } catch (e) {
    if (e instanceof UserError) throw e;
    console.error("[cicero] could not read a file:", e instanceof Error ? e.message : e);
    throw new UserError(e instanceof Error ? e.message : "This file could not be read.");
  } finally {
    if (temporary) await remove([temporary]);
  }
});
