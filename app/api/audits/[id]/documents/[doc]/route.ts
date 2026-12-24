import { documentFile, removeDocument } from "@/lib/audits";
import { all } from "@/lib/db";
import { filledQuestionnaire } from "@/lib/export";
import { api, file, xlsxType } from "@/lib/http";

type P = { id: string; doc: string };
export const GET = api<P>(async (req, { id, doc }) => {
  const { name } = documentFile(id, doc);
  if (new URL(req.url).searchParams.has("filled")) return file(await filledQuestionnaire(id, doc), name.replace(/\.\w+$/, "") + " (answered).xlsx", xlsxType);
  return { name, chunks: all("SELECT id, locator, text FROM chunks WHERE document_id = ? ORDER BY id", doc) };
});
export const DELETE = api<P>((_, { id, doc }) => removeDocument(id, doc));
