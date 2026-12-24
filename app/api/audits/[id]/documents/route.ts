import { addDocument } from "@/lib/audits";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";

const LIMIT = 40 * 1024 * 1024;
export const POST = api<{ id: string }>(async (req, { id }) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new UserError("No file was received.");
  if (file.size > LIMIT) throw new UserError("Files must be smaller than 40 MB.");
  const kind = form.get("kind");
  try {
    return await addDocument(id, file.name, Buffer.from(await file.arrayBuffer()), kind === "questionnaire" || kind === "evidence" ? kind : "auto");
  } catch (e) {
    // Parser errors describe the file, so they are safe and useful to show.
    throw e instanceof UserError ? e : new UserError(e instanceof Error ? e.message : "This file could not be read.");
  }
});
