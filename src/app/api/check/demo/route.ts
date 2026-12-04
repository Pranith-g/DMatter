import { fail, list, originOf, resetDemo, universe } from "@/server/checks";

/** DELETE /api/check/demo: forget the demo explain-backs and re-open the four demo pull requests. */
export const dynamic = "force-dynamic";

export async function DELETE(req: Request) {
  try {
    if (!universe().demo) return Response.json({ error: "Only the demo repository can be reset." }, { status: 409 });
    await resetDemo();
    return Response.json({ checks: await list(originOf(req)) });
  } catch (e) {
    return fail(e);
  }
}
