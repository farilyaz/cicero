import { after } from "next/server";
import { kick, stalled } from "@/lib/agents";
import { deleteAudit, detail, load, updateAudit } from "@/lib/audits";
import { api } from "@/lib/http";
import { sent, shapes } from "@/lib/request";

type P = { id: string };
export const GET = api<P>(async (req, { id }) => {
  const { data } = await load(id);
  // If a run lost its worker, whoever is watching restarts it.
  if (stalled(data)) after(() => kick(new URL(req.url).origin, id));
  return detail(data);
});
export const PATCH = api<P>(async (req, { id }) => updateAudit(id, await sent(req, shapes.audit)));
export const DELETE = api<P>((_, { id }) => deleteAudit(id));
