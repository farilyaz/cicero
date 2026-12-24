import { createAudit, listAudits } from "@/lib/audits";
import { api } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = api(() => listAudits());
export const POST = api(async (req) => createAudit(await req.json()));
