import { saveLogo } from "@/lib/audits";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";
import { sentForm } from "@/lib/request";

type P = { id: string };
const which = (req: Request) => (new URL(req.url).searchParams.get("which") === "body" ? "body" : "company");
export const POST = api<P>(async (req, { id }) => {
  const f = (await sentForm(req)).get("file");
  if (!(f instanceof File)) throw new UserError("No image was received.");
  await saveLogo(id, which(req), Buffer.from(await f.arrayBuffer()));
});
export const DELETE = api<P>((req, { id }) => saveLogo(id, which(req), null));
