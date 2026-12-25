import { after } from "next/server";
import { kick, runSlice, startAudit, stopAudit } from "@/lib/agents";
import { api } from "@/lib/http";

export const maxDuration = 300;
type P = { id: string };
/** Answers at once, then keeps working after the response, so the browser tab can be closed. */
export const POST = api<P>(async (req, { id }) => {
  const url = new URL(req.url);
  if (!url.searchParams.has("continue")) await startAudit(id, "You", url.searchParams.has("gaps"));
  after(async () => { if (await runSlice(id)) await kick(url.origin, id); });
});
export const DELETE = api<P>((_, { id }) => stopAudit(id));
