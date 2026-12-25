import { load } from "@/lib/audits";
import { findingsWorkbook, requestsWorkbook } from "@/lib/export";
import { getFramework } from "@/lib/frameworks";
import { api, file, xlsxType } from "@/lib/http";
import { renderReport } from "@/lib/report";

export const maxDuration = 60;
export const GET = api<{ id: string }>(async (req, { id }) => {
  const { data } = await load(id);
  const q = new URL(req.url).searchParams;
  const name = `${getFramework(data.audit.framework)!.short} audit report - ${data.audit.company}`;
  if (q.get("format") === "requests") return file(await requestsWorkbook(data), `Evidence requests - ${data.audit.company}.xlsx`, xlsxType);
  if (q.get("format") === "xlsx") return file(await findingsWorkbook(data), `${name}.xlsx`, xlsxType);
  return file(await renderReport(data), `${name}.pdf`, "application/pdf", !q.has("download"));
});
