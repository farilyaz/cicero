import { copyAudit } from "@/lib/copy";
import { api, file } from "@/lib/http";

export const maxDuration = 60;
export const GET = api<{ id: string }>(async (_, { id }) => {
  const { bytes, company } = await copyAudit(id);
  return file(bytes, `Cicero copy - ${company} - ${new Date().toISOString().slice(0, 10)}.cicero`, "application/octet-stream");
});
