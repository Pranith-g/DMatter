import { STATUS_CONTEXT } from "@/lib/check";

/**
 * The one call Dark Matter makes to GitHub: setting the commit status when an explain-back clears
 * the gate. Needs `GITHUB_TOKEN` (a fine-grained token with "Commit statuses: write"). Without it,
 * the status turns green the next time the workflow runs.
 */

export const githubConfigured = () => Boolean(process.env.GITHUB_TOKEN);

const REPO = /^[\w.-]+\/[\w.-]+$/;
const SHA = /^[0-9a-f]{7,40}$/i;

export async function postStatus(
  repo: string,
  sha: string,
  status: { state: "pending" | "success" | "failure" | "error"; description: string },
  targetUrl?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { ok: false, error: "GITHUB_TOKEN is not set." };
  if (!REPO.test(repo) || !SHA.test(sha)) return { ok: false, error: "The check has no repository or commit to report to." };
  const api = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
  try {
    const res = await fetch(`${api}/repos/${repo}/statuses/${sha}`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "content-type": "application/json",
        "user-agent": "dark-matter",
      },
      body: JSON.stringify({ state: status.state, description: status.description.slice(0, 140), context: STATUS_CONTEXT, target_url: targetUrl }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, error: `GitHub answered ${res.status}: ${(await res.text()).slice(0, 200)}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
