/**
 * Four pull requests against the demo repository, as a CI job would send them: real unified diffs,
 * real commit messages. The functions they touch are chosen from the live scores, so each one tells
 * its story on any version of the generator.
 */
import { Engine } from "../engine";
import type { CheckInput } from "../check/analyze";
import { DARK, LIT, type Universe } from "../types";
import { sourceOf } from "./sources";

type Rewrite = (line: string, fn: string) => string[];

interface Edit {
  fn: number;
  rewrite: Rewrite;
}

const indent = (s: string) => /^\s*/.exec(s)![0];

/** One hunk per function, three lines of context, offsets carried down the file. */
function fileDiff(u: Universe, path: string, edits: Edit[]): string {
  const sorted = [...edits].sort((a, b) => u.fns[a.fn].line - u.fns[b.fn].line);
  const out = [`diff --git a/${path} b/${path}`, `index 3f9c2e1..8b04d7a 100644`, `--- a/${path}`, `+++ b/${path}`];
  let shift = 0;
  for (const { fn, rewrite } of sorted) {
    const f = u.fns[fn];
    const code = sourceOf(f.source).code(f.name, f.entity).split("\n");
    // change a line in the body, never the signature or the closing brace
    const k = Math.max(1, Math.min(code.length - 2, f.loc - 2, Math.floor(code.length * 0.45)));
    const from = Math.max(0, k - 3);
    const to = Math.min(code.length - 1, k + 3);
    const replaced = rewrite(code[k], f.name);
    const before = code.slice(from, k);
    const after = code.slice(k + 1, to + 1);
    const oldStart = f.line + from;
    const oldLines = before.length + 1 + after.length;
    const newLines = before.length + replaced.length + after.length;
    out.push(`@@ -${oldStart},${oldLines} +${oldStart + shift},${newLines} @@ ${code[0].replace(/\s*\{$/, "")}`);
    out.push(...before.map((l) => ` ${l}`), `-${code[k]}`, ...replaced.map((l) => `+${l}`), ...after.map((l) => ` ${l}`));
    shift += replaced.length - 1;
  }
  return out.join("\n");
}

function newFile(path: string, body: string[]): string {
  return [`diff --git a/${path} b/${path}`, "new file mode 100644", "index 0000000..c41a9e2", "--- /dev/null", `+++ b/${path}`, `@@ -0,0 +1,${body.length} @@`, ...body.map((l) => `+${l}`)].join("\n");
}

function diffFor(u: Universe, edits: Edit[]): string {
  const byFile = new Map<string, Edit[]>();
  for (const e of edits) {
    const path = u.files[u.fns[e.fn].file].path;
    byFile.set(path, [...(byFile.get(path) ?? []), e]);
  }
  return [...byFile].map(([path, list]) => fileDiff(u, path, list)).join("\n");
}

const CLAUDE = "Co-Authored-By: Claude <noreply@anthropic.com>";
const COPILOT = "Co-authored-by: Copilot <175728472+Copilot@users.noreply.github.com>";
const sha = (n: number) => ((n * 2654435761) >>> 0).toString(16).padStart(8, "0") + "c0ffee";

export function demoPullRequests(u: Universe): CheckInput[] {
  const engine = new Engine(u);
  const keep = new Float32Array(engine.p).fill(1);
  const r = engine.read(0, keep, 0);
  const handle = (id: number) => u.people[id].handles![0];
  const person = (name: string) => u.people.findIndex((p) => p.name.startsWith(name));
  const con = (slug: string) => u.constellations.find((c) => c.slug === slug)!;
  const byName = (name: string) => u.fns.find((f) => f.name === name)!.id;
  const heavy = (i: number) => u.fns[i].centrality >= 0.7 || u.fns[i].callers.length >= 8;
  const score = (i: number, p: number) => engine.score(i, p, 0);
  const pool = (slugs: string[], test: (i: number) => boolean) =>
    slugs.flatMap((s) => con(s).fns).filter((i) => r.alive[i] && !u.fns[i].agent && test(i));

  const tomas = person("Tomás");
  const ines = person("Ines");
  const mei = person("Mei");
  const yuki = person("Yuki");
  const lena = person("Lena");
  const daniel = person("Daniel");
  const sam = person("Sam");

  /* #482: an agent's diff through the darkest load-bearing code in payments */
  const drift = byName("reconcileLedgerDrift");
  const idem = byName("applyIdempotencyWindow");
  const settle = byName("settleBatch");
  const third = pool(["payments", "ledger", "reconciliation"], (i) => i !== drift && i !== idem && i !== settle && r.light[i] < DARK && heavy(i) && score(i, tomas) < 0.2 && score(i, ines) < 0.2).sort(
    (a, b) => r.risk[b] - r.risk[a],
  )[0];
  const tender: Rewrite = (line, fn) => [`${indent(line)}// split tender: each leg settles on its own`, line, `${indent(line)}trace.leg("${fn}", legs.length);`];
  const splitFile = u.files.find((f) => f.path === "payments/split-tender.ts")!;
  const splitBody = splitFile.fns.flatMap((i) => [...sourceOf(u.fns[i].source).code(u.fns[i].name, u.fns[i].entity).split("\n"), ""]);
  const agentDiff = [diffFor(u, [drift, idem, third, settle].filter((i) => i !== undefined).map((fn) => ({ fn, rewrite: tender }))), newFile(splitFile.path, splitBody)].join("\n");

  /* #481: a hand-written fix by the person who knows pricing best */
  const pricing = pool(["pricing"], (i) => score(i, mei) >= LIT && r.light[i] >= LIT)
    .sort((a, b) => u.fns[b].centrality - u.fns[a].centrality)
    .slice(0, 3);
  const round: Rewrite = (line) => [line, `${indent(line)}// round once, after discounts, never per line`];

  /* #479: Copilot in quiet, unloved code */
  const quiet = pool(["notifications"], (i) => r.light[i] < DARK && !heavy(i) && u.fns[i].callers.length <= 3)
    .sort((a, b) => u.fns[a].file - u.fns[b].file || u.fns[a].line - u.fns[b].line)
    .slice(0, 3);
  const retry: Rewrite = (line) => [`${indent(line)}if (isTransientBounce(result)) return scheduleRetry(message, backoff(attempt));`, line];

  /* #476: an agent's diff, reviewed by someone who knows the code */
  const known = pool(["identity", "permissions"], (i) => heavy(i) && Math.max(score(i, daniel), score(i, sam)) >= LIT + 0.1)
    .sort((a, b) => u.fns[b].centrality - u.fns[a].centrality)
    .slice(0, 3);
  const passkey: Rewrite = (line) => [line, `${indent(line)}if (!device.passkey) return fallbackChallenge(subject, "totp");`];

  return [
    {
      repo: u.repo,
      number: 482,
      title: "Split-tender capture for marketplace orders",
      branch: "claude/split-tender-capture",
      sha: sha(482),
      author: handle(tomas),
      reviewers: [handle(ines)],
      body: "Lets a marketplace order settle across several tenders. Adds `payments/split-tender.ts` and threads per-leg settlement through reconciliation.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)",
      commits: [
        { sha: sha(4821), message: `Add split-tender capture plan\n\n${CLAUDE}`, author: handle(tomas) },
        { sha: sha(4822), message: `Settle tender legs independently in reconciliation\n\n${CLAUDE}`, author: handle(tomas) },
        { sha: sha(4823), message: `Extend idempotency window to tender legs\n\n${CLAUDE}`, author: handle(tomas) },
        { sha: sha(4824), message: `Trace legs through settleBatch\n\n${CLAUDE}`, author: handle(tomas) },
      ],
      diff: agentDiff,
    },
    {
      repo: u.repo,
      number: 481,
      title: "Round quote totals once, after discounts",
      branch: "mei/round-once",
      sha: sha(481),
      author: handle(mei),
      reviewers: [handle(tomas)],
      body: "Per-line rounding drifted by a cent on large baskets.",
      commits: [
        { sha: sha(4811), message: "Round quote totals once, after discounts", author: handle(mei) },
        { sha: sha(4812), message: "Cover rounding with the basket fixtures", author: handle(mei) },
      ],
      diff: diffFor(u, pricing.map((fn) => ({ fn, rewrite: round }))),
    },
    {
      repo: u.repo,
      number: 479,
      title: "Retry digest delivery on transient bounces",
      branch: "yuki/digest-retry",
      sha: sha(479),
      author: handle(yuki),
      reviewers: [handle(lena)],
      body: "Soft bounces were dropping digests.",
      commits: [
        { sha: sha(4791), message: `Retry digests on transient bounces\n\n${COPILOT}`, author: handle(yuki) },
        { sha: sha(4792), message: `Back off between digest retries\n\n${COPILOT}`, author: handle(yuki) },
      ],
      diff: diffFor(u, quiet.map((fn) => ({ fn, rewrite: retry }))),
    },
    {
      repo: u.repo,
      number: 476,
      title: "Fall back to TOTP when a device has no passkey",
      branch: "cursor/passkey-fallback",
      sha: sha(476),
      author: handle(daniel),
      reviewers: [handle(sam)],
      body: "Older devices could not finish sign-in.",
      commits: [
        { sha: sha(4761), message: "Fall back to TOTP when a device has no passkey\n\nCo-authored-by: Cursor Agent <cursoragent@cursor.com>", author: handle(daniel) },
      ],
      diff: diffFor(u, known.map((fn) => ({ fn, rewrite: passkey }))),
    },
  ];
}
