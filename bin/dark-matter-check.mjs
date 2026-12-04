#!/usr/bin/env node
/**
 * dark-matter-check: the pull request understanding check, for CI and for your terminal.
 *
 * In GitHub Actions (pull_request or pull_request_target), it reads the pull request through the API,
 * sends it to your Dark Matter server, keeps one comment on the pull request up to date and sets the
 * commit status `dark-matter/understanding`. Make that status required to block merges until someone
 * on the pull request has context.
 *
 * Locally, it checks your branch against a base:
 *   node bin/dark-matter-check.mjs --server http://localhost:3000 --author your-login [--base origin/main] [--reviewer login]
 *
 * No dependencies. Node 20 or later. It never executes code from the pull request.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const MARKER = "<!-- dark-matter:check -->";
const CONTEXT = "dark-matter/understanding";

/* ---------- arguments ---------- */

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : undefined;
};
const flags = (name) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1]] : []));
const has = (name) => args.includes(`--${name}`);

if (has("help") || has("h")) {
  console.log(`dark-matter-check

  --server <url>       Dark Matter server (or DARK_MATTER_URL)
  --token <token>      server token, when DARK_MATTER_TOKEN is set on the server
  --policy <file>      policy file (default .github/dark-matter.json)
  --base <ref>         local mode: base to diff against (default origin/main)
  --author <login>     local mode: who wrote the change (default: git user.email)
  --reviewer <login>   local mode: a reviewer, repeatable
  --json               print the full report as JSON
  --strict             exit 2 while an explain-back is needed (local mode)`);
  process.exit(0);
}

const server = (flag("server") ?? process.env.DARK_MATTER_URL ?? "").replace(/\/$/, "");
const token = flag("token") ?? process.env.DARK_MATTER_TOKEN ?? "";
const policyPath = flag("policy") ?? process.env.DARK_MATTER_POLICY ?? ".github/dark-matter.json";
const inActions = process.env.GITHUB_ACTIONS === "true" && !!process.env.GITHUB_EVENT_PATH;
const failOnError = (process.env.DARK_MATTER_FAIL_ON_ERROR ?? "false") === "true";

const log = (...m) => console.log("[dark-matter]", ...m);
const warn = (m) => (inActions ? console.log(`::warning title=Dark Matter::${m}`) : console.warn(`[dark-matter] ${m}`));

/** Errors never block a merge unless asked to: an unreachable server should not stop a team. */
function bail(message) {
  if (inActions) console.log(`::${failOnError ? "error" : "warning"} title=Dark Matter::${message}`);
  else console.error(`[dark-matter] ${message}`);
  process.exit(failOnError || !inActions ? 1 : 0);
}

if (!server) bail("No server. Set the `server` input, DARK_MATTER_URL or --server to your Dark Matter address.");

function readPolicy() {
  if (!existsSync(policyPath)) return undefined;
  try {
    return JSON.parse(readFileSync(policyPath, "utf8"));
  } catch (e) {
    warn(`${policyPath} is not valid JSON (${e.message}). Using the default policy.`);
    return undefined;
  }
}

/* ---------- GitHub ---------- */

const gh = {
  api: (process.env.GITHUB_API_URL ?? "https://api.github.com").replace(/\/$/, ""),
  token: process.env.GITHUB_TOKEN ?? process.env.INPUT_GITHUB_TOKEN ?? "",
  async call(path, init = {}) {
    const res = await fetch(`${this.api}${path}`, {
      ...init,
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "dark-matter-check",
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      const err = new Error(`GitHub ${init.method ?? "GET"} ${path} answered ${res.status}: ${(await res.text()).slice(0, 180)}`);
      err.status = res.status;
      throw err;
    }
    return res;
  },
  async json(path, init) {
    return (await this.call(path, init)).json();
  },
  async all(path, max = 300) {
    const out = [];
    for (let page = 1; out.length < max; page++) {
      const batch = await this.json(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      out.push(...batch);
      if (batch.length < 100) break;
    }
    return out.slice(0, max);
  },
};

const git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });

async function fromActions() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const pr = event.pull_request;
  if (!pr) {
    log(`Event "${process.env.GITHUB_EVENT_NAME}" has no pull request. Nothing to check.`);
    process.exit(0);
  }
  const repo = process.env.GITHUB_REPOSITORY;
  const n = pr.number;

  let diff;
  try {
    diff = await (await gh.call(`/repos/${repo}/pulls/${n}`, { headers: { accept: "application/vnd.github.diff" } })).text();
  } catch (e) {
    // GitHub refuses very large diffs; a full checkout can still produce one
    try {
      diff = git("diff", "--no-color", "--no-ext-diff", `${pr.base.sha}...${pr.head.sha}`);
    } catch {
      bail(`Could not read the diff (${e.message}). For very large pull requests, check out with fetch-depth: 0.`);
    }
  }

  const commits = (await gh.all(`/repos/${repo}/pulls/${n}/commits`, 250)).map((c) => ({
    sha: c.sha,
    message: c.commit?.message ?? "",
    author: c.author?.login ?? c.commit?.author?.email ?? undefined,
  }));
  let reviews = [];
  try {
    reviews = await gh.all(`/repos/${repo}/pulls/${n}/reviews`, 300);
  } catch (e) {
    warn(`Could not read reviews: ${e.message}`);
  }
  const reviewers = [...new Set([...(pr.requested_reviewers ?? []).map((r) => r.login), ...reviews.filter((r) => r.state !== "PENDING").map((r) => r.user?.login)].filter(Boolean))];

  return {
    input: {
      repo,
      number: n,
      title: pr.title,
      body: pr.body ?? "",
      branch: pr.head?.ref,
      sha: pr.head?.sha,
      url: pr.html_url,
      author: pr.user?.login,
      reviewers,
      commits,
      diff,
    },
    repo,
    n,
    sha: pr.head?.sha,
  };
}

function fromGit() {
  const base = flag("base") ?? "origin/main";
  let mergeBase;
  try {
    mergeBase = git("merge-base", base, "HEAD").trim();
  } catch {
    bail(`Could not find a merge base with ${base}. Pass --base <ref>.`);
  }
  const diff = git("diff", "--no-color", "--no-ext-diff", mergeBase);
  const raw = git("log", "--format=%H%x1f%ae%x1f%B%x1e", `${mergeBase}..HEAD`);
  const commits = raw
    .split("\x1e")
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [sha, author, message] = r.split("\x1f");
      return { sha, author, message };
    });
  let branch;
  try {
    branch = git("rev-parse", "--abbrev-ref", "HEAD").trim();
  } catch {}
  const author = flag("author") ?? process.env.DARK_MATTER_AUTHOR ?? git("config", "user.email").trim();
  return { input: { title: commits.at(-1)?.message.split("\n")[0] ?? branch, branch, author, reviewers: flags("reviewer"), commits, diff } };
}

/* ---------- run ---------- */

const ctx = inActions ? await fromActions() : fromGit();
if (!ctx.input.diff?.trim()) {
  log("The diff is empty. Nothing to check.");
  process.exit(0);
}

let result;
try {
  const res = await fetch(`${server}/api/check`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ ...ctx.input, policy: readPolicy() }),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) bail(`The Dark Matter server answered ${res.status}: ${text.slice(0, 300)}`);
  result = JSON.parse(text);
} catch (e) {
  bail(`Could not reach the Dark Matter server at ${server}: ${e.message}`);
}

const { report, markdown, links } = result;

if (has("json")) console.log(JSON.stringify(result, null, 2));
else {
  log(report.headline, report.detail);
  for (const t of report.touched.filter((t) => t.asked)) log(`  ${t.done ? "explained" : "needs an explanation"}  ${t.name}  ${t.path}:${t.line}  ${Math.round(t.light * 100)}%`);
  log(`Review: ${links.review}`);
}

if (inActions) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${report.verdict}\nurl=${links.review}\n`);

  if (report.verdict !== "off" && (process.env.DARK_MATTER_COMMENT ?? "true") === "true") {
    try {
      const comments = await gh.all(`/repos/${ctx.repo}/issues/${ctx.n}/comments`, 500);
      const mine = comments.find((c) => typeof c.body === "string" && c.body.startsWith(MARKER));
      if (mine) await gh.call(`/repos/${ctx.repo}/issues/comments/${mine.id}`, { method: "PATCH", body: JSON.stringify({ body: markdown }) });
      else if (report.verdict === "explain" || report.verdict === "note") {
        // a clean pull request gets a status, not a comment
        await gh.call(`/repos/${ctx.repo}/issues/${ctx.n}/comments`, { method: "POST", body: JSON.stringify({ body: markdown }) });
      }
    } catch (e) {
      warn(`Could not write the pull request comment (${e.message}). Grant "pull-requests: write". Pull requests from forks get a read-only token under the pull_request trigger; see docs/PR-CHECK.md.`);
    }
  }

  try {
    await gh.call(`/repos/${ctx.repo}/statuses/${ctx.sha}`, {
      method: "POST",
      body: JSON.stringify({ state: report.status.state, description: report.status.description.slice(0, 140), context: CONTEXT, target_url: links.review }),
    });
  } catch (e) {
    warn(`Could not set the commit status (${e.message}). Grant "statuses: write".`);
  }
  process.exit(0);
}

process.exit(has("strict") && report.verdict === "explain" ? 2 : 0);
