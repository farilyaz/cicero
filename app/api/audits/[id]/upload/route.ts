import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { load } from "@/lib/audits";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";
import { storageLeft } from "@/lib/spend";
import { used } from "@/lib/storage";

/** Gives the browser a short-lived token for one large file. The file is deleted once read, or expires by itself. */
export const POST = api<{ id: string }>(async (req, { id }) => {
  await load(id);
  return handleUpload({
    request: req, body: (await req.json()) as HandleUploadBody,
    onBeforeGenerateToken: async (pathname) => {
      if (!pathname.startsWith(`uploads/${id}/`) || pathname.includes("..")) throw new UserError("Uploads must belong to this audit.");
      await storageLeft();
      // The browser writes the file itself, with an expiry date. Vercel counts both.
      used.writes += 2;
      return { maximumSizeInBytes: 30 * 1024 * 1024, validUntil: Date.now() + 10 * 60_000, ttlDays: 1 };
    },
  });
});
