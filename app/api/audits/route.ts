import { createAudit, listAudits } from "@/lib/audits";
import { api } from "@/lib/http";
import { sent, shapes } from "@/lib/request";

export const dynamic = "force-dynamic";
export const GET = api(() => listAudits());
export const POST = api(async (req) => createAudit(await sent(req, shapes.newAudit)));
