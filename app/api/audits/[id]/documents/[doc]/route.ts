import { documentText, load, removeDocument } from "@/lib/audits";
import { answeredQuestionnaire } from "@/lib/export";
import { api, file, xlsxType } from "@/lib/http";
import { UserError } from "@/lib/llm";

type P = { id: string; doc: string };
export const GET = api<P>(async (req, { id, doc }) => {
  const { data } = await load(id);
  const d = data.documents.find((x) => x.id === doc);
  if (!d) throw new UserError("That file no longer exists.");
  if (new URL(req.url).searchParams.has("filled")) return file(await answeredQuestionnaire(data, doc), d.name.replace(/\.\w+$/, "") + " (answered).xlsx", xlsxType);
  return { name: d.name, chunks: await documentText(id, d) };
});
export const DELETE = api<P>((_, { id, doc }) => removeDocument(id, doc));
