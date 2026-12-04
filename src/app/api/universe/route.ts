import { universe } from "@/server/checks";
import { evidence } from "@/server/store";

/**
 * The seam for a real indexer: anything that returns a `Universe` can replace the demo
 * generator in `server/checks.ts` without a change to the interface. Evidence recorded since the
 * scan (explain-backs from pull request checks) is served with it.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const u = universe();
  const extra = await evidence();
  return Response.json(extra.length ? { ...u, evidence: [...u.evidence, ...extra] } : u, { headers: { "cache-control": "no-store" } });
}
