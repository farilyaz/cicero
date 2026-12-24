import { issueSignedToken } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { load } from "@/lib/audits";
import { api } from "@/lib/http";
import { UserError } from "@/lib/llm";

/** Gives the browser a short-lived link for one large file. The file is deleted once read, or after a day. */
export const POST = api<{ id: string }>(async (req, { id }) => {
  await load(id);
  return handleUploadPresigned({
    request: req, body: (await req.json()) as HandleUploadPresignedBody,
    getSignedToken: async (pathname) => {
      if (!pathname.startsWith(`uploads/${id}/`) || pathname.includes("..")) throw new UserError("Uploads must belong to this audit.");
      const validUntil = Date.now() + 10 * 60_000;
      return { token: await issueSignedToken({ pathname, operations: ["put"], maximumSizeInBytes: 30 * 1024 * 1024, validUntil }), urlOptions: { ttlDays: 1 } };
    },
  });
});
