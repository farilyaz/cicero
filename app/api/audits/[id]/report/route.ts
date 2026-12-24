import { getAudit } from "@/lib/audits";
import { findingsWorkbook } from "@/lib/export";
import { getFramework } from "@/lib/frameworks";
import { api, file, xlsxType } from "@/lib/http";
import { renderReport } from "@/lib/report";

export const GET = api<{ id: string }>(async (req, { id }) => {
  const audit = getAudit(id);
  const q = new URL(req.url).searchParams;
  const name = `${getFramework(audit.framework)!.short} audit report - ${audit.company}`;
  if (q.get("format") === "xlsx") return file(await findingsWorkbook(id), `${name}.xlsx`, xlsxType);
  return file(await renderReport(id), `${name}.pdf`, "application/pdf", !q.has("download"));
});
