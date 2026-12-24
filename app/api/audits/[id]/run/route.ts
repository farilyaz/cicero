import { startAudit, stopAudit } from "@/lib/agents";
import { api } from "@/lib/http";

type P = { id: string };
export const POST = api<P>((_, { id }) => startAudit(id));
export const DELETE = api<P>((_, { id }) => stopAudit(id));
