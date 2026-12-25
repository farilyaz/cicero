import { setAction } from "@/lib/audits";
import { api } from "@/lib/http";
import { sent, shapes } from "@/lib/request";

export const PUT = api<{ id: string; finding: string }>(async (req, { id, finding }) => setAction(id, Number(finding), await sent(req, shapes.action)));
