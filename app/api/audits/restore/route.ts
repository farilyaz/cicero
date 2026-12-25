import { restoreAudit } from "@/lib/copy";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";
import { sentForm } from "@/lib/request";

export const maxDuration = 60;
export const POST = api(async (req) => {
  const f = (await sentForm(req)).get("file");
  if (!(f instanceof File)) throw new UserError("No file was received.");
  return restoreAudit(Buffer.from(await f.arrayBuffer()));
});
