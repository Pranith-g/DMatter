import { timingSafeEqual } from "node:crypto";
import { askFor, grade, parsePolicy, priorOf, runCheck, toMarkdown, type CheckInput, type CheckReport, type Commit, type Grade, type Policy } from "@/lib/check";
import { generateUniverse } from "@/lib/data/generate";
import { demoPullRequests } from "@/lib/data/prs";
import type { Universe } from "@/lib/types";
import { githubConfigured, postStatus } from "./github";
import * as store from "./store";
import type { CheckRecord } from "./store";

/* ---------- the index ---------- */

let base: Universe | null = null;

/** The scanned repository. Today the seeded demo; a real indexer's output drops in here. */
export function universe(): Universe {
  return (base ??= generateUniverse());
}

/** Days since the scan: evidence recorded now must land at or before the reading day. */
export function today(u: Universe): number {
  return u.demo ? 0 : Math.max(0, (Date.now() - Date.parse(u.scannedAt)) / 864e5);
}

/* ---------- requests ---------- */

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function fail(e: unknown): Response {
  if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
  console.error("[dark-matter]", e);
  return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
}

/** When DARK_MATTER_TOKEN is set, CI must send it as a bearer token to open or update checks. */
export function authorize(req: Request): void {
  const token = process.env.DARK_MATTER_TOKEN;
  if (!token) return;
  const got = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, "A valid bearer token is required.");
}

/** The public address of this app, for links in comments and statuses. */
export function originOf(req: Request): string {
  if (process.env.DARK_MATTER_URL) return process.env.DARK_MATTER_URL.replace(/\/$/, "");
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function body(req: Request, limit = 2_500_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > limit) throw new HttpError(413, `The request is larger than ${Math.round(limit / 1e6)} MB. Send a smaller diff.`);
  try {
    const v = JSON.parse(text) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "The body must be a JSON object.");
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

export function parseInput(o: Record<string, unknown>): CheckInput {
  const diff = str(o.diff, 2_400_000);
  const author = str(o.author, 200)?.trim();
  if (!diff?.trim()) throw new HttpError(422, '"diff" is required: the unified diff of the pull request against its base.');
  if (!author) throw new HttpError(422, '"author" is required: the login of whoever opened the pull request.');
  const commits: Commit[] = Array.isArray(o.commits)
    ? o.commits
        .slice(0, 250)
        .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
        .map((c) => ({ sha: str(c.sha, 64) ?? "", message: str(c.message, 20_000) ?? "", author: str(c.author, 200) }))
    : [];
  const reviewers = Array.isArray(o.reviewers) ? o.reviewers.filter((r): r is string => typeof r === "string").slice(0, 30).map((r) => r.slice(0, 200)) : [];
  const number = typeof o.number === "number" && Number.isInteger(o.number) && o.number > 0 ? o.number : undefined;
  return {
    repo: str(o.repo, 200),
    number,
    title: str(o.title, 300),
    body: str(o.body, 20_000),
    branch: str(o.branch, 300),
    sha: str(o.sha, 64),
    url: str(o.url, 500),
    author,
    reviewers,
    commits,
    diff,
  };
}

/* ---------- checks ---------- */

export interface CheckView {
  id: string;
  /** what CI sent: the diff and commits behind the report */
  input: CheckInput;
  report: CheckReport;
  markdown: string;
  links: { review: string; api: string };
  persistence: "file" | "memory";
  github: "configured" | "not-configured";
  posted?: CheckRecord["posted"];
}

const reviewLink = (origin: string, id: string) => `${origin}/review?check=${encodeURIComponent(id)}`;

async function evaluate(rec: CheckRecord, origin: string): Promise<CheckView> {
  const u = universe();
  const report = runCheck(u, rec.input, rec.policy, { evidence: await store.evidence(), prior: rec.prior, day: today(u), warnings: rec.warnings });
  const summary = store.summaryOf(report);
  if (JSON.stringify(summary) !== JSON.stringify(rec.summary)) {
    rec.summary = summary;
    rec.updatedAt = new Date().toISOString();
    await store.putCheck(rec);
  }
  const review = reviewLink(origin, rec.id);
  return {
    id: rec.id,
    input: rec.input,
    report,
    markdown: toMarkdown(report, { link: review }),
    links: { review, api: `${origin}/api/check/${rec.id}` },
    persistence: store.persistence(),
    github: githubConfigured() ? "configured" : "not-configured",
    posted: rec.posted,
  };
}

export async function view(id: string, origin: string): Promise<CheckView> {
  await seedDemo();
  const rec = await store.getCheck(id);
  if (!rec) throw new HttpError(404, "No check with that id. It may have been replaced by a newer push.");
  return evaluate(rec, origin);
}

/** Opens a check, or updates the one for the same pull request so its link stays stable. */
export async function open(input: CheckInput, policyInput: unknown, origin: string, demo = false): Promise<CheckView> {
  const { policy, warnings } = parsePolicy(policyInput);
  const u = universe();
  const key = input.repo && input.number ? `${input.repo}#${input.number}` : null;
  const existing = key ? await store.findByKey(key) : null;
  // a new push may touch different code: the questions are chosen again, explained functions stay explained
  const first = runCheck(u, input, policy, { evidence: await store.evidence(), day: today(u), warnings });
  const now = new Date().toISOString();
  const rec: CheckRecord = {
    id: existing?.id ?? (demo && input.number ? `demo-${input.number}` : store.newId()),
    key,
    demo,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    input,
    policy,
    warnings,
    prior: priorOf(first),
    summary: store.summaryOf(first),
    answers: existing?.answers ?? [],
  };
  await store.putCheck(rec);
  return evaluate(rec, origin);
}

export async function list(origin: string) {
  await seedDemo();
  return (await store.listChecks()).map((c) => ({
    id: c.id,
    repo: c.input.repo ?? null,
    number: c.input.number ?? null,
    title: c.input.title ?? "Untitled change",
    author: c.input.author,
    reviewers: c.input.reviewers ?? [],
    demo: c.demo,
    updatedAt: c.updatedAt,
    ...c.summary,
    link: reviewLink(origin, c.id),
  }));
}

let seeding: Promise<void> | null = null;

/** The demo repository comes with four pull requests already checked. */
export function seedDemo(): Promise<void> {
  seeding ??= (async () => {
    const u = universe();
    if (!u.demo) return;
    const have = await store.listChecks();
    if (have.some((c) => c.demo)) return;
    for (const pr of demoPullRequests(u)) await open(pr, undefined, "", true);
  })().finally(() => {
    seeding = null;
  });
  return seeding;
}

export async function resetDemo(): Promise<void> {
  await store.resetDemo();
  await seedDemo();
}

/* ---------- explain-back ---------- */

export interface ExplainResult {
  grade: Grade;
  concepts: string[];
  view: CheckView;
}

export async function explain(id: string, o: Record<string, unknown>, origin: string): Promise<ExplainResult> {
  const rec = await store.getCheck(id);
  if (!rec) throw new HttpError(404, "No check with that id.");
  const u = universe();
  const fn = typeof o.fn === "number" ? o.fn : -1;
  const handle = str(o.handle, 200)?.trim() ?? "";
  const answer = str(o.answer, 4000) ?? "";
  if (!rec.prior.asks.includes(fn)) throw new HttpError(422, "That function is not one this check asks about.");

  // only people on the pull request can satisfy its gate
  const author = rec.input.author.toLowerCase();
  const reviewers = (rec.input.reviewers ?? []).map((r) => r.toLowerCase());
  const h = handle.toLowerCase();
  const allowed = rec.policy.who === "author" ? h === author : rec.policy.who === "reviewers" ? reviewers.includes(h) : h === author || reviewers.includes(h);
  if (!allowed) throw new HttpError(403, `@${handle || "?"} is not ${rec.policy.who === "author" ? "the author" : rec.policy.who === "reviewers" ? "a reviewer" : "the author or a reviewer"} of this pull request.`);
  const person = u.people.find((p) => p.handles?.some((x) => x.toLowerCase() === h));
  if (!person) throw new HttpError(422, `@${handle} is not linked to a person in the index, so the explanation cannot be credited.`);
  if (rec.answers.length >= 60) throw new HttpError(429, "This check has had too many attempts. Open a new push to reset it.");

  const ask = askFor(u.fns[fn]);
  const result = grade(answer, ask);
  const at = new Date().toISOString();
  rec.answers.push({ fn, handle, person: person.id, passed: result.passed, score: result.score, at, ...(o.share === true ? { text: answer } : {}) });
  rec.updatedAt = at;
  await store.putCheck(rec);
  if (result.passed) {
    // a partial answer is worth a debugging session, a full one is worth an explain-back
    await store.addEvidence([{ fn, person: person.id, day: today(u) - 0.01, kind: result.score < 1 ? "debug" : "explain", at, check: rec.id }]);
  }

  const v = await evaluate(rec, origin);
  if (result.passed && v.report.verdict !== "explain" && rec.input.repo && rec.input.sha && githubConfigured()) {
    const sent = await postStatus(rec.input.repo, rec.input.sha, v.report.status, v.links.review);
    rec.posted = { ...v.report.status, at, ...(sent.ok ? {} : { error: sent.error }) };
    await store.putCheck(rec);
    v.posted = rec.posted;
  }
  return { grade: result, concepts: ask.rubric.map((r) => r.concept), view: v };
}

export type { Policy };
