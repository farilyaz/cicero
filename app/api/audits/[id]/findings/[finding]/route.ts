import { updateFinding } from "@/lib/audits";
import { api } from "@/lib/http";

export const PATCH = api<{ id: string; finding: string }>(async (req, { id, finding }) => updateFinding(id, Number(finding), await req.json(), "you"));
