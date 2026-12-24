import { transcribe } from "@/lib/agents";
import { addDocument, load } from "@/lib/audits";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";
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
    const b = await req.json();
    temporary = String(b.pathname ?? "");
    if (!temporary.startsWith(`uploads/${id}/`) || temporary.includes("..")) throw new UserError("That upload was not found.");
    const r = await readBytes(temporary);
    if (!r) throw new UserError("The upload didn’t arrive. Try again.");
    [name, bytes, kind] = [String(b.name ?? "file"), r.data, kindOf(b.kind)];
  } else {
    const form = await req.formData();
    const file = form.get("file");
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
