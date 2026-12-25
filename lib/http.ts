import { UserError, explain } from "./llm.ts";
import { recordSpend } from "./spend.ts";
import { StorageMissing } from "./storage.ts";

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
const fail = (status: number, error: string) => Response.json({ error }, { status });

type Ctx<P> = { params: Promise<P> };
/** The site has no login. Other websites still cannot call it from a visitor's browser. */
export function api<P = Record<string, never>>(handler: (req: Request, params: P) => unknown) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    const host = req.headers.get("host") ?? "", origin = req.headers.get("origin");
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) return fail(403, "Requests from other sites are not allowed.");
    // A page elsewhere could load these addresses as pictures, and use up the storage allowance. A link that someone follows is fine.
    if (req.headers.get("sec-fetch-site") === "cross-site" && req.headers.get("sec-fetch-dest") !== "document") return fail(403, "Requests from other sites are not allowed.");
    if (!process.env.VERCEL && !local.has(host.replace(/:\d+$/, ""))) return fail(403, "This host is not allowed.");
    try {
      const out = await handler(req, await ctx.params);
      return out instanceof Response ? out : Response.json(out ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      const known = e instanceof UserError || e instanceof StorageMissing;
      if (!known) console.error("[cicero]", e);
      return fail(known ? 400 : 500, known ? e.message : explain(e));
    } finally { await recordSpend(0); }
  };
}

export function file(bytes: Buffer, name: string, type: string, inline = false) {
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": type, "cache-control": "private, no-store", "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/'/g, "%27")}` },
  });
}
export const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
