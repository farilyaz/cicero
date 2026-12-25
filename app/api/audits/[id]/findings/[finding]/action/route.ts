import { setAction } from "@/lib/audits";
import { api } from "@/lib/http";

export const PUT = api<{ id: string; finding: string }>(async (req, { id, finding }) => setAction(id, Number(finding), await req.json()));
