import { deleteAudit, getDetail, log, updateAudit } from "@/lib/audits";
import { api } from "@/lib/http";

type P = { id: string };
export const GET = api<P>((_, { id }) => getDetail(id));
export const PATCH = api<P>(async (req, { id }) => {
  const audit = updateAudit(id, await req.json());
  log(id, "You", "Updated report details");
  return audit;
});
export const DELETE = api<P>((_, { id }) => deleteAudit(id));
