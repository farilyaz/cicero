import { updateFinding } from "@/lib/audits";
import { api } from "@/lib/http";
import { sent, shapes } from "@/lib/request";

export const PATCH = api<{ id: string; finding: string }>(async (req, { id, finding }) => updateFinding(id, Number(finding), await sent(req, shapes.finding), "you"));
