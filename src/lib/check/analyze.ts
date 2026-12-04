import { Engine } from "../engine";
import { bandOf, type Band, type Evidence, type Universe } from "../types";
import { oldSideLines, parseDiff, type FileStatus } from "./diff";
import { ignored, type Policy } from "./policy";
import { detectAgents, type Commit, type Provenance } from "./provenance";

export const SCHEMA = "dark-matter.check/v1";

/** Everything a CI job or a webhook knows about a pull request. */
export interface CheckInput {
  repo?: string;
  number?: number;
  title?: string;
  body?: string;
  branch?: string;
  sha?: string;
  url?: string;
  /** login or email of whoever opened the pull request */
  author: string;
  /** logins of requested reviewers and of anyone who has reviewed */
  reviewers?: string[];
  commits?: Commit[];
  /** unified diff against the base branch */
  diff: string;
}

export interface Party {
  handle: string;
  person: number | null;
  name: string | null;
}

export interface TouchedFn {
  id: number;
  name: string;
  path: string;
  line: number;
  constellation: string;
  /** best-informed person's understanding now */
  light: number;
  /** the same when the check was opened */
  before: number;
  band: Band;
  centrality: number;
  callers: number;
  churn: number;
  risk: number;
  dark: boolean;
  heavy: boolean;
  /** changed lines inside this function */
  changed: number;
  /** the author's understanding, or null when the author is not a known person */
  author: number | null;
  /** aligned with report.reviewers */
  reviewers: (number | null)[];
  /** someone the policy accepts has context */
  context: boolean;
  /** whoever understands it best across the team */
  best: { person: number; name: string; score: number } | null;
  asked: boolean;
  done: boolean;
}

export type Verdict = "explain" | "clear" | "note" | "unindexed" | "off";

export interface CheckFile {
  path: string;
  status: FileStatus;
  added: number;
  removed: number;
  indexed: boolean;
  ignored: boolean;
  fns: number;
}

export interface CheckReport {
  schema: typeof SCHEMA;
  repo: string;
  number: number | null;
  title: string;
  sha: string | null;
  branch: string | null;
  url: string | null;
  checkedAt: string;
  verdict: Verdict;
  /** what the commit status says */
  status: { state: "pending" | "success"; description: string };
  headline: string;
  detail: string;
  agent: Provenance;
  author: Party;
  reviewers: Party[];
  files: CheckFile[];
  touched: TouchedFn[];
  /** new code outside any indexed function */
  added: { files: number; lines: number };
  gate: { required: boolean; asks: number[]; done: number[]; who: Policy["who"] };
  counts: { files: number; indexedFiles: number; touched: number; dark: number; heavy: number; darkHeavy: number; withoutContext: number };
  policy: Policy;
  warnings: string[];
}

/** What a stored check remembers from when it was opened, so its questions do not move. */
export interface Prior {
  asks: number[];
  light: Record<number, number>;
}

/* ---------- lookups ---------- */

interface Index {
  byPath: Map<string, number>;
  /** file -> alive functions sorted by line */
  spans: Map<number, number[]>;
}
const indexes = new WeakMap<Universe, Index>();

function indexOf(u: Universe): Index {
  let ix = indexes.get(u);
  if (ix) return ix;
  const byPath = new Map<string, number>();
  const spans = new Map<number, number[]>();
  for (const f of u.files) {
    byPath.set(f.path, f.id);
    spans.set(
      f.id,
      f.fns.filter((i) => !u.fns[i].agent).sort((a, b) => u.fns[a].line - u.fns[b].line),
    );
  }
  ix = { byPath, spans };
  indexes.set(u, ix);
  return ix;
}

/** Diff paths may carry a prefix the index does not (a monorepo folder): the longest suffix match wins. */
export function resolveFile(u: Universe, path: string): number | null {
  const ix = indexOf(u);
  const exact = ix.byPath.get(path);
  if (exact !== undefined) return exact;
  let best: number | null = null;
  let len = 0;
  for (const [p, id] of ix.byPath) {
    if (p.length > len && path.endsWith(`/${p}`)) {
      best = id;
      len = p.length;
    }
  }
  return best;
}

function fnAt(u: Universe, file: number, line: number): number | null {
  for (const i of indexOf(u).spans.get(file) ?? []) {
    const f = u.fns[i];
    if (line < f.line) return null;
    if (line < f.line + f.loc) return i;
  }
  return null;
}

/** Matches a login or email against people's handles; bots and unknown accounts stay unresolved. */
export function personOf(u: Universe, handle: string): number | null {
  const h = handle.trim().toLowerCase().replace(/^@/, "");
  if (!h) return null;
  const hit = u.people.find((p) => p.handles?.some((x) => x.toLowerCase() === h) || p.name.toLowerCase() === h);
  return hit ? hit.id : null;
}

const party = (u: Universe, handle: string): Party => {
  const person = personOf(u, handle);
  return { handle, person, name: person === null ? null : u.people[person].name };
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const first = (name: string | null, handle: string) => (name ? name.split(" ")[0] : `@${handle}`);

/* ---------- the check ---------- */

export function runCheck(
  u: Universe,
  input: CheckInput,
  policy: Policy,
  opts: { evidence?: Evidence[]; prior?: Prior; day?: number; now?: Date; warnings?: string[] } = {},
): CheckReport {
  const day = opts.day ?? 0;
  const engine = new Engine(u, opts.evidence ?? []);
  const keep = new Float32Array(engine.p).fill(1);
  const reading = engine.read(day, keep, 0);
  const warnings = [...(opts.warnings ?? [])];

  const author = party(u, input.author);
  const reviewers = [...new Set((input.reviewers ?? []).map((r) => r.trim()).filter(Boolean))]
    .filter((r) => r.toLowerCase() !== input.author.trim().toLowerCase())
    .map((r) => party(u, r));
  if (author.person === null) warnings.push(`@${author.handle} is not linked to a person in the index, so the author's context is unknown.`);
  for (const r of reviewers) if (r.person === null) warnings.push(`@${r.handle} is not linked to a person in the index.`);

  const agent = detectAgents(input.commits ?? [], { body: input.body, branch: input.branch, author: input.author });

  /* place every change on a function */
  const diff = parseDiff(input.diff);
  const changed = new Map<number, number>();
  const files: CheckFile[] = [];
  const added = { files: 0, lines: 0 };
  for (const d of diff) {
    const skip = ignored(d.path, policy.ignore) || d.binary;
    const fileId = d.status === "added" || skip ? null : resolveFile(u, d.oldPath ?? d.path);
    const cf: CheckFile = { path: d.path, status: d.status, added: d.added, removed: d.removed, indexed: fileId !== null, ignored: skip, fns: 0 };
    files.push(cf);
    if (skip) continue;
    if (d.status === "added") {
      added.files++;
      added.lines += d.added;
      continue;
    }
    if (fileId === null) continue;
    const seen = new Set<number>();
    for (const h of d.hunks) {
      for (const c of h.changes) {
        const f = fnAt(u, fileId, Math.max(1, c.at));
        if (f === null) {
          if (c.kind === "add") added.lines++;
          continue;
        }
        changed.set(f, (changed.get(f) ?? 0) + 1);
        seen.add(f);
      }
    }
    // a hunk inside one function can still touch only blank lines: count the function once
    if (!seen.size) for (const line of oldSideLines(d)) {
      const f = fnAt(u, fileId, line);
      if (f !== null) seen.add(f);
    }
    cf.fns = seen.size;
  }

  const eligible = (t: { author: number | null; reviewers: (number | null)[] }) => {
    const pool = policy.who === "author" ? [t.author] : policy.who === "reviewers" ? t.reviewers : [t.author, ...t.reviewers];
    return Math.max(0, ...pool.map((x) => x ?? 0));
  };

  let touched: TouchedFn[] = [...changed.keys()]
    .filter((i) => reading.alive[i])
    .map((i) => {
      const f = u.fns[i];
      const light = reading.light[i];
      const scoreOf = (p: Party) => (p.person === null ? null : engine.score(i, p.person, day));
      const a = scoreOf(author);
      const rs = reviewers.map(scoreOf);
      const w = engine.witnesses(i, day, keep)[0];
      const t: TouchedFn = {
        id: i,
        name: f.name,
        path: u.files[f.file].path,
        line: f.line,
        constellation: u.constellations[f.constellation].name,
        light,
        before: opts.prior?.light[i] ?? light,
        band: bandOf(light),
        centrality: f.centrality,
        callers: f.callers.length,
        churn: f.churn,
        risk: reading.risk[i],
        dark: light < policy.dark,
        heavy: f.centrality >= policy.central || f.callers.length >= policy.callers,
        changed: changed.get(i) ?? 0,
        author: a,
        reviewers: rs,
        context: false,
        best: w ? { person: w.person, name: u.people[w.person].name, score: w.score } : null,
        asked: false,
        done: false,
      };
      t.context = eligible(t) >= policy.context;
      return t;
    });

  // dark and heavy when the check opened comes first, then dark, then load: rows keep their place as people explain
  const rank = (t: TouchedFn) => (t.before < policy.dark ? 2 : 0) + (t.heavy ? 1 : 0);
  touched.sort((a, b) => rank(b) - rank(a) || b.centrality - a.centrality);

  /* the gate: frozen at the first run, so answering a question never removes it from the list */
  const wasDark = (t: TouchedFn) => t.before < policy.dark;
  const asks =
    opts.prior?.asks.filter((i) => touched.some((t) => t.id === i)) ??
    touched
      .filter((t) => t.dark && t.heavy && !t.context)
      .sort((a, b) => b.risk - a.risk)
      .slice(0, policy.maxAsks)
      .map((t) => t.id);
  for (const t of touched) {
    t.asked = asks.includes(t.id);
    t.done = t.asked && t.context;
  }
  const required = policy.mode === "require" && (policy.requireFor === "all" || agent.written) && asks.length > 0;
  const done = asks.filter((i) => touched.find((t) => t.id === i)!.done);

  /* counts, from the state when the check was opened */
  const darkHeavy = touched.filter((t) => wasDark(t) && t.heavy);
  const withoutContext = darkHeavy.filter((t) => !t.context && !t.done);
  const counts = {
    files: files.length,
    indexedFiles: files.filter((f) => f.indexed).length,
    touched: touched.length,
    dark: touched.filter(wasDark).length,
    heavy: touched.filter((t) => t.heavy).length,
    darkHeavy: darkHeavy.length,
    withoutContext: withoutContext.length,
  };

  /* the finding, in a sentence or two */
  const subject = agent.written ? "This AI-written diff" : "This diff";
  let headline: string;
  let context = "";
  let verdict: Verdict;
  if (policy.mode === "off") {
    verdict = "off";
    headline = "The understanding check is off for this repository.";
  } else if (touched.length === 0) {
    verdict = added.lines > 0 ? "note" : "unindexed";
    headline =
      added.lines > 0
        ? `${subject} only adds new code: ${plural(added.lines, "line")} nobody has read yet.`
        : counts.indexedFiles === 0
          ? "None of the changed code is in the index yet."
          : "This diff changes no indexed function.";
  } else if (darkHeavy.length > 0) {
    headline = `${subject} touches ${darkHeavy.length} dark, heavily used function${darkHeavy.length === 1 ? "" : "s"}.`;
    const blind = darkHeavy.filter((t) => !t.context);
    if (blind.length === darkHeavy.length) {
      context =
        reviewers.length === 0
          ? policy.who === "reviewers"
            ? "Nobody is reviewing it yet."
            : "The author has no context, and nobody is reviewing it yet."
          : reviewers.length === 1
            ? "Neither the author nor the reviewer has context."
            : "Neither the author nor any reviewer has context.";
    } else if (blind.length === 0) {
      context = done.length ? "" : "Someone on the pull request has context on each of them.";
    } else {
      context = `Nobody on the pull request has context on ${blind.length} of them.`;
    }
    verdict = required ? (done.length === asks.length ? "clear" : "explain") : withoutContext.length ? "note" : "clear";
  } else if (counts.dark > 0) {
    headline = `${subject} touches ${plural(counts.dark, "dark function")}, none of them heavily used.`;
    context = "Worth a careful review; nothing blocks the merge.";
    verdict = "note";
  } else {
    const k = author.person === null ? 0 : touched.filter((t) => (t.author ?? 0) >= policy.context).length;
    headline = `Everything ${subject.charAt(0).toLowerCase() + subject.slice(1)} touches is understood by someone.`;
    if (k > 0) context = `${first(author.name, author.handle)} knows ${k === touched.length ? (k === 1 ? "it" : `all ${k}`) : `${k} of the ${touched.length}`}.`;
    verdict = "clear";
  }

  /* what else is worth a sentence */
  const extra: string[] = [];
  if (required) {
    extra.push(
      done.length === asks.length
        ? `Explained back: ${done.length} of ${asks.length}. Clear to merge.`
        : done.length
          ? `Explained back: ${done.length} of ${asks.length}, ${asks.length - done.length} to go before merge.`
          : `Before merge, someone on the pull request explains back ${asks.length === 1 ? "one function" : `${asks.length} functions`}, about twenty seconds each.`,
    );
  } else if (policy.mode === "require" && asks.length > 0 && !agent.written && policy.requireFor === "agent-written") {
    extra.push("Hand-written, so nothing blocks the merge.");
  }
  if (added.lines > 0 && touched.length > 0) extra.push(`It also adds ${plural(added.lines, "new line")}${agent.written ? " that nobody has read yet" : ""}.`);
  const unindexed = files.filter((f) => !f.indexed && !f.ignored && f.status !== "added").length;
  if (unindexed) extra.push(`${plural(unindexed, "changed file")} ${unindexed === 1 ? "is" : "are"} not in the index.`);

  const open = asks.length - done.length;
  const description =
    verdict === "explain"
      ? `Explain-back needed: ${open} of ${plural(asks.length, "function")} without context`
      : verdict === "clear" && required
        ? `Explained back: ${done.length} of ${asks.length}`
        : verdict === "note"
          ? counts.withoutContext
            ? `${plural(counts.withoutContext, "dark, heavily used function")} without context (not blocking)`
            : headline
          : headline;

  if (touched.length > 200) {
    warnings.push(`Showing the 200 riskiest of ${touched.length} touched functions.`);
    touched = touched.slice(0, 200);
  }

  return {
    schema: SCHEMA,
    repo: input.repo || u.repo,
    number: input.number ?? null,
    title: input.title?.trim() || "Untitled change",
    sha: input.sha ?? null,
    branch: input.branch ?? null,
    url: input.url ?? null,
    checkedAt: (opts.now ?? new Date()).toISOString(),
    verdict,
    status: { state: verdict === "explain" ? "pending" : "success", description: description.slice(0, 140) },
    headline,
    detail: [context, ...extra].filter(Boolean).join(" "),
    agent,
    author,
    reviewers,
    files,
    touched,
    added,
    gate: { required, asks, done, who: policy.who },
    counts,
    policy,
    warnings,
  };
}

/** The part of a first run that later runs must keep. */
export const priorOf = (r: CheckReport): Prior => ({
  asks: r.gate.asks,
  light: Object.fromEntries(r.touched.map((t) => [t.id, t.before])),
});
