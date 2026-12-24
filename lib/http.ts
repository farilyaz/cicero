import { UserError, explain } from "./llm.ts";

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
const allowed = () => new Set([...local, ...(process.env.CICERO_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean)]);

type Ctx<P> = { params: Promise<P> };
/** Cicero has no login, so only known hosts are served and other websites cannot post to it. */
export function api<P = Record<string, never>>(handler: (req: Request, params: P) => unknown) {
  return async (req: Request, ctx: Ctx<P>): Promise<Response> => {
    const host = req.headers.get("host") ?? "";
    if (!allowed().has(host.replace(/:\d+$/, ""))) return Response.json({ error: "This host is not allowed." }, { status: 403 });
    const origin = req.headers.get("origin");
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) return Response.json({ error: "Requests from other sites are not allowed." }, { status: 403 });
    try {
      const out = await handler(req, await ctx.params);
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (e) {
      if (!(e instanceof UserError)) console.error("[cicero]", e);
      return Response.json({ error: explain(e) }, { status: e instanceof UserError ? 400 : 500 });
    }
  };
}

export function file(bytes: Buffer, name: string, type: string, inline = false) {
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": type, "cache-control": "no-store", "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/'/g, "%27")}` },
  });
}
export const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
