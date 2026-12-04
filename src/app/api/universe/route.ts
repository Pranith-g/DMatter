import { generateUniverse } from "@/lib/data/generate";

/**
 * The seam for a real indexer: anything that returns a `Universe` can replace the demo
 * generator here without a change to the interface.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json(generateUniverse());
}
