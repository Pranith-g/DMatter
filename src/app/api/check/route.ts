import { authorize, body, fail, list, open, originOf, parseInput } from "@/server/checks";

/**
 * POST /api/check: open or update the check for a pull request.
 *   { repo, number, title, body, branch, sha, url, author, reviewers[], commits[{ sha, message, author }], diff, policy? }
 * Answers with the report, the pull request comment as markdown and the review link.
 * `?format=markdown` answers with the comment alone.
 *
 * GET /api/check: recent checks, newest first.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    return Response.json({ checks: await list(originOf(req)) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    authorize(req);
    const o = await body(req);
    const v = await open(parseInput(o), o.policy, originOf(req));
    if (new URL(req.url).searchParams.get("format") === "markdown") {
      return new Response(v.markdown, { headers: { "content-type": "text/markdown; charset=utf-8" } });
    }
    return Response.json(v, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
