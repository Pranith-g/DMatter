import { body, explain, fail, originOf } from "@/server/checks";

/**
 * POST /api/check/:id/explain  { fn, handle, answer, share? }
 * Grades an explain-back on the server. A pass is recorded as evidence, so the function lights up
 * for everyone, and when the last question is answered the commit status turns green.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: RouteContext<"/api/check/[id]/explain">) {
  try {
    const { id } = await ctx.params;
    return Response.json(await explain(id, await body(req, 20_000), originOf(req)));
  } catch (e) {
    return fail(e);
  }
}
