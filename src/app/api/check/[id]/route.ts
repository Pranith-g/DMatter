import { fail, originOf, view } from "@/server/checks";

/** GET /api/check/:id: the check re-read against current evidence. */
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: RouteContext<"/api/check/[id]">) {
  try {
    const { id } = await ctx.params;
    const v = await view(id, originOf(req));
    if (new URL(req.url).searchParams.get("format") === "markdown") {
      return new Response(v.markdown, { headers: { "content-type": "text/markdown; charset=utf-8" } });
    }
    return Response.json(v);
  } catch (e) {
    return fail(e);
  }
}
