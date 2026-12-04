"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CheckReport, Party, TouchedFn } from "@/lib/check";
import { pct, plural } from "@/lib/format";
import { useReview, type CheckSummary, type CheckView } from "@/lib/review";
import { useStore } from "@/lib/store";
import { Icon } from "@/ui/Icon";
import { RightPanel } from "@/ui/Inspector";
import { Bar, Glint, Panel, Section } from "@/ui/Panel";
import styles from "./review.module.css";
import views from "./views.module.css";

/* ---------- small parts ---------- */

/** The verdict at text size: ember means something waits on a person, nothing else. */
function Mark({ verdict }: { verdict: CheckReport["verdict"] }) {
  return <i className={styles.mark} data-v={verdict} aria-hidden="true" />;
}

const VERDICT: Record<CheckReport["verdict"], string> = {
  explain: "Explain-back needed",
  clear: "Clear",
  note: "Worth a look",
  unindexed: "Not indexed",
  off: "Off",
};

const at = (h: string) => `@${h}`;
const score = (v: number | null) => (v === null ? "unlinked" : pct(v));

function useCopy(): [string | null, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    copied,
    (key, text) => {
      void navigator.clipboard?.writeText(text).then(() => {
        setCopied(key);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(null), 1600);
      });
    },
  ];
}

const setQuery = (id: string | null) => {
  const url = new URL(location.href);
  if (id) url.searchParams.set("check", id);
  else url.searchParams.delete("check");
  history.replaceState(history.state, "", url);
};

/* ---------- the view ---------- */

export function Review() {
  const universe = useStore((s) => s.universe);
  const reading = useStore((s) => s.reading);
  const list = useReview((r) => r.list);
  const current = useReview((r) => r.current);
  const loading = useReview((r) => r.loading);
  const error = useReview((r) => r.error);
  const r = useReview.getState();

  useEffect(() => {
    void r.load();
    const id = new URLSearchParams(location.search).get("check");
    if (id) void r.open(id);
    return () => {
      useStore.getState().set({ marked: [] });
      void useReview.getState().open(null);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* the galaxy follows the pull request: its stars are labelled, the camera goes to the first question */
  const id = current?.id;
  useEffect(() => {
    const s = useStore.getState();
    if (!current) {
      s.set({ marked: [] });
      return;
    }
    const t = current.report.touched;
    s.set({ marked: [...t.filter((x) => x.asked), ...t.filter((x) => !x.asked)].slice(0, 12).map((x) => x.id) });
    const lead = t.find((x) => x.asked && !x.done) ?? t.find((x) => x.asked) ?? t[0];
    if (lead) s.fly({ kind: "star", fn: lead.id });
    else s.fly({ kind: "home" });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!universe || !reading) return null;

  const openCheck = (cid: string | null) => {
    useStore.getState().select(null, false);
    useStore.getState().set({ session: null });
    setQuery(cid);
    void r.open(cid);
  };

  return (
    <>
      <Panel side="left" wide label="Pull requests">
        {current ? (
          <Detail view={current} onBack={() => openCheck(null)} />
        ) : loading ? (
          <div className={views.lead}>
            <h2>Reading the pull request.</h2>
          </div>
        ) : (
          <Inbox list={list} error={error} onOpen={openCheck} />
        )}
      </Panel>
      <RightPanel secondary>{current ? <Gate view={current} /> : <Setup />}</RightPanel>
    </>
  );
}

/* ---------- left: the inbox ---------- */

function Inbox({ list, error, onOpen }: { list: CheckSummary[] | null; error: string | null; onOpen: (id: string) => void }) {
  const [pasting, setPasting] = useState(false);
  const waiting = list?.filter((c) => c.verdict === "explain").length ?? 0;
  const rows = list && [...list].sort((a, b) => Number(b.verdict === "explain") - Number(a.verdict === "explain") || (b.number ?? 0) - (a.number ?? 0));
  const demo = list?.some((c) => c.demo);
  return (
    <>
      <div className={views.lead}>
        <h2>{list === null ? "Every pull request, read against what people understand." : waiting ? `${plural(waiting, "pull request")} ${waiting === 1 ? "waits" : "wait"} on an explanation.` : "No pull request is waiting on an explanation."}</h2>
        <p>Each check finds the functions a diff touches, how dark and load-bearing they are, and whether anyone on the pull request has context.</p>
      </div>
      {error && (
        <p className={`${views.quiet} ${styles.pad}`} role="alert">
          {error}
        </p>
      )}
      <Section title="Pull requests" aside={list ? list.length : undefined}>
        {list === null && !error && <p className={views.quiet}>Loading checks.</p>}
        {list?.length === 0 && <p className={views.quiet}>No checks yet. Add the workflow, or paste a diff below.</p>}
        <ul className={styles.inbox}>
          {rows?.map((c) => (
            <li key={c.id}>
              <button onClick={() => onOpen(c.id)}>
                <Mark verdict={c.verdict} />
                <span className={styles.prText}>
                  <span>{c.title}</span>
                  <small>
                    {c.number !== null && <span className="mono">#{c.number}</span>}
                    {at(c.author)}
                    {c.reviewers.length > 0 && ` to ${c.reviewers.map(at).join(", ")}`}
                    {c.agent && <em className={styles.agent}>agent</em>}
                  </small>
                </span>
                <span className={styles.prState}>
                  {c.verdict === "explain" ? (
                    <b className="num">
                      {c.done} of {c.asks}
                    </b>
                  ) : (
                    VERDICT[c.verdict]
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Check a diff">
        {pasting ? <PasteForm onDone={() => setPasting(false)} /> : <PastePrompt onStart={() => setPasting(true)} />}
      </Section>
      {demo && (
        <div className={styles.pad}>
          <button className="btn bare" onClick={() => void useReview.getState().reset()}>
            Reset the demo pull requests
          </button>
        </div>
      )}
    </>
  );
}

function PastePrompt({ onStart }: { onStart: () => void }) {
  return (
    <>
      <p className={views.quiet}>
        Paste the output of <span className="mono">git diff main</span>. Nothing is posted anywhere: the check runs on this Dark Matter server.
      </p>
      <div className={views.row}>
        <button className="btn" onClick={onStart}>
          Paste a diff
        </button>
      </div>
    </>
  );
}

function PasteForm({ onDone }: { onDone: () => void }) {
  const universe = useStore((s) => s.universe)!;
  const people = universe.people.filter((p) => p.handles?.length);
  const [diff, setDiff] = useState("");
  const [commits, setCommits] = useState("");
  const [author, setAuthor] = useState(people[1]?.handles![0] ?? "");
  const [reviewer, setReviewer] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const sample = async () => {
    const res = await fetch("/api/check/demo-482");
    if (!res.ok) return;
    const v = (await res.json()) as CheckView;
    setDiff(v.input.diff);
    setCommits((v.input.commits ?? []).map((c) => c.message).join("\n\n---\n\n"));
    setAuthor(v.input.author);
    setReviewer(v.input.reviewers?.[0] ?? "");
  };

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const v = await useReview.getState().create({
        title: "Pasted diff",
        author,
        reviewers: reviewer ? [reviewer] : [],
        commits: commits.trim() ? commits.split(/\n-{3,}\n/).map((message, i) => ({ sha: `pasted${i}`, message: message.trim() })) : [],
        diff,
      });
      setQuery(v.id);
      onDone();
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <div className={styles.form}>
      <textarea className={views.paste} rows={9} spellCheck={false} value={diff} onChange={(e) => setDiff(e.target.value)} aria-label="Unified diff" placeholder={"diff --git a/payments/settle.ts b/payments/settle.ts\n@@ -132,6 +132,8 @@ …"} />
      <textarea
        className={`${views.paste} ${styles.small}`}
        rows={3}
        spellCheck={false}
        value={commits}
        onChange={(e) => setCommits(e.target.value)}
        aria-label="Commit messages"
        placeholder="Commit messages, optional. Agent co-author trailers are read from them. Separate commits with ---"
      />
      <div className={styles.pair}>
        <label>
          <span>Author</span>
          <select value={author} onChange={(e) => setAuthor(e.target.value)}>
            {people.map((p) => (
              <option key={p.id} value={p.handles![0]}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Reviewer</span>
          <select value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
            <option value="">Nobody yet</option>
            {people
              .filter((p) => p.handles![0] !== author)
              .map((p) => (
                <option key={p.id} value={p.handles![0]}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      {problem && (
        <p className={views.problem} role="alert">
          {problem}
        </p>
      )}
      <div className={views.row}>
        <button className="btn primary" disabled={!diff.trim() || busy} onClick={() => void submit()}>
          {busy ? "Checking" : "Check it"}
        </button>
        <button className="btn bare" onClick={() => void sample()}>
          Use the sample diff
        </button>
        <button className="btn bare" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/* ---------- left: one pull request ---------- */

function Detail({ view, onBack }: { view: CheckView; onBack: () => void }) {
  const { report } = view;
  const s = useStore.getState();
  const selected = useStore((st) => st.selected);
  const [showFiles, setShowFiles] = useState(false);
  const each = report.reviewers.length <= 1;
  const signal = report.agent.signals[0];

  return (
    <>
      <header className={styles.top}>
        <button className="icon-btn" aria-label="All pull requests" onClick={onBack}>
          <Icon name="back" />
        </button>
        <div>
          <p>
            {report.number !== null && <span className="mono">#{report.number}</span>}
            <span>{report.repo}</span>
          </p>
          <h1>{report.title}</h1>
        </div>
      </header>

      <div className={views.lead}>
        <h2>{report.headline}</h2>
        {report.detail && <p>{report.detail}</p>}
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>Written</dt>
          <dd>
            <i className={styles.swatch} data-agent={report.agent.written} />
            {report.agent.written
              ? `With ${report.agent.agents.join(", ")}${report.agent.commits ? `, ${report.agent.signals.filter((x) => x.commit).length ? `${new Set(report.agent.signals.filter((x) => x.commit).map((x) => x.commit)).size} of ${plural(report.agent.commits, "commit")} signed` : "per the branch"}` : ""}`
              : report.agent.agents.length
                ? `Mostly by hand, ${report.agent.agents.join(", ")} in ${Math.round(report.agent.share * 100)}% of commits`
                : "By hand: no agent signal"}
          </dd>
        </div>
        <div>
          <dt>Author</dt>
          <dd>
            <Who p={report.author} />
          </dd>
        </div>
        <div>
          <dt>{report.reviewers.length > 1 ? "Reviewers" : "Reviewer"}</dt>
          <dd>{report.reviewers.length ? report.reviewers.map((p, i) => <Who key={p.handle} p={p} comma={i > 0} />) : "Nobody yet"}</dd>
        </div>
        {signal && (
          <div>
            <dt>Evidence</dt>
            <dd className="mono" title={signal.text}>
              {signal.text}
            </dd>
          </div>
        )}
      </dl>

      {report.touched.length > 0 && (
        <Section title="What it touches" aside={plural(report.touched.length, "function")}>
          <table className={`${views.queue} ${styles.touched}`}>
            <thead>
              <tr>
                <th scope="col">Function</th>
                <th scope="col" title="The best-informed person on the team">
                  Known
                </th>
                <th scope="col">Callers</th>
                <th scope="col" title={at(report.author.handle)}>
                  Author
                </th>
                <th scope="col" title={report.reviewers.map((p) => at(p.handle)).join(", ")}>
                  {each ? "Reviewer" : "Reviewers"}
                </th>
              </tr>
            </thead>
            <tbody>
              {report.touched.map((t) => (
                <TouchedRow key={t.id} t={t} selected={selected === t.id} onPick={() => s.select(t.id)} />
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {report.added.lines > 0 && (
        <Section title="New code">
          <p className={views.quiet}>
            {plural(report.added.lines, "new line")}
            {report.added.files ? ` across ${plural(report.added.files, "new file")}` : ""}.{" "}
            {report.agent.written ? "Written by an agent, so nobody has read it yet. It enters the galaxy dark." : "It enters the galaxy lit by its author."}
          </p>
        </Section>
      )}

      <Section title="Files" aside={`${report.counts.indexedFiles} of ${report.counts.files} indexed`}>
        <button className="btn bare" onClick={() => setShowFiles(!showFiles)} aria-expanded={showFiles}>
          {showFiles ? "Hide files" : `Show ${plural(report.files.length, "file")}`}
        </button>
        {showFiles && (
          <ul className={styles.files}>
            {report.files.map((f) => (
              <li key={f.path} data-off={!f.indexed}>
                <span className="mono">{f.path}</span>
                <small>
                  {f.ignored ? "ignored" : f.status === "added" ? "new" : f.indexed ? plural(f.fns, "function") : "not indexed"}
                </small>
                <b className="num">
                  +{f.added} −{f.removed}
                </b>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {report.warnings.length > 0 && (
        <Section title="Notes">
          <ul className={styles.notes}>
            {report.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function Who({ p, comma }: { p: Party; comma?: boolean }) {
  return (
    <span className={styles.who}>
      {comma && ", "}
      {p.name ?? <span className="mono">{at(p.handle)}</span>}
      {p.person === null && <small> unlinked</small>}
    </span>
  );
}

function TouchedRow({ t, selected, onPick }: { t: TouchedFn; selected: boolean; onPick: () => void }) {
  const s = useStore.getState();
  const reviewer = t.reviewers.length ? Math.max(...t.reviewers.map((x) => x ?? 0)) : null;
  return (
    <tr aria-selected={selected} data-asked={t.asked} onClick={onPick} onPointerEnter={() => s.hover(t.id)} onPointerLeave={() => s.hover(null)}>
      <th scope="row">
        <button onFocus={() => s.hover(t.id)} onBlur={() => s.hover(null)}>
          <Glint light={t.light} size={8} />
          <span>
            <span className="mono">{t.name}</span>
            <small>
              {t.dark && t.heavy ? "dark, heavily used" : t.dark ? "dark" : t.heavy ? "heavily used" : t.path}
              {t.done ? ", explained" : ""}
            </small>
          </span>
        </button>
      </th>
      <td className="num">
        <b>{pct(t.light)}</b>
      </td>
      <td className="num">{t.callers}</td>
      <td className="num" data-ctx={(t.author ?? 0) >= 0.5}>
        {score(t.author)}
      </td>
      <td className="num" data-ctx={(reviewer ?? 0) >= 0.5}>
        {t.reviewers.length ? score(reviewer) : "none"}
      </td>
    </tr>
  );
}

/* ---------- right: the gate ---------- */

function Gate({ view }: { view: CheckView }) {
  const { report } = view;
  const universe = useStore((s) => s.universe)!;
  const [copied, copy] = useCopy();
  const s = useStore.getState();

  const who = report.policy.who;
  const answerers = useMemo(
    () => [...(who !== "reviewers" ? [{ ...report.author, role: "author" }] : []), ...(who !== "author" ? report.reviewers.map((p) => ({ ...p, role: "reviewer" })) : [])].filter((p) => p.person !== null),
    [report, who],
  );
  const [as, setAs] = useState(0);
  const answerer = answerers[Math.min(as, answerers.length - 1)];
  const asks = report.gate.asks.map((i) => report.touched.find((t) => t.id === i)!).filter(Boolean);
  const done = report.gate.done.length;
  const total = asks.length;

  const title =
    report.verdict === "explain"
      ? "Explain back before merge."
      : report.gate.required
        ? "Explained. Clear to merge."
        : report.verdict === "note"
          ? "Nothing blocks the merge."
          : report.verdict === "clear"
            ? "Clear to merge."
            : "Nothing to ask about.";

  const begin = (t: TouchedFn, mode: "explain" | "tour") => {
    if (!answerer) return;
    s.select(t.id, true, true);
    s.set({ session: { mode, fn: t.id, check: { id: view.id, person: answerer.person!, handle: answerer.handle } } });
  };

  return (
    <>
      <div className={views.lead}>
        <h2>{title}</h2>
        <p>
          {report.gate.required
            ? done === total
              ? "Someone on the pull request now has context on every function the check asked about."
              : `One question per function, about twenty seconds each. The check clears when someone on the pull request has context on all ${total}.`
            : report.verdict === "note"
              ? report.agent.written
                ? "Nothing here is both dark and heavily used, so the check only reports."
                : "Hand-written changes are reported, not gated, under this repository's policy."
              : "Everything the diff touches has someone who understands it."}
        </p>
      </div>

      {report.gate.required && (
        <>
          <Section title="Explained" aside={`${done} of ${total}`}>
            <Bar value={total ? done / total : 0} color={done === total ? "var(--lit)" : "var(--ink)"} />
            <ul className={styles.asks}>
              {asks.map((t) => (
                <li key={t.id} data-done={t.done}>
                  <button className={styles.askStar} onClick={() => s.select(t.id)} onPointerEnter={() => s.hover(t.id)} onPointerLeave={() => s.hover(null)}>
                    <Glint light={t.light} size={9} />
                    <span>
                      <span className="mono">{t.name}</span>
                      <small>
                        {t.done ? `Explained, now ${pct(t.light)}` : `${pct(t.before)} understood, ${plural(t.callers, "caller")}`}
                      </small>
                    </span>
                  </button>
                  {t.done ? (
                    <span className={styles.ok}>
                      <Icon name="check" size={14} />
                    </span>
                  ) : (
                    <span className={styles.askActions}>
                      <button className="btn bare" onClick={() => begin(t, "tour")} disabled={!answerer} title="A 90-second tour of the code first">
                        Tour
                      </button>
                      <button className="btn primary" onClick={() => begin(t, "explain")} disabled={!answerer}>
                        Explain
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          {done < total && (
            <Section title="Answering as">
              {answerers.length ? (
                <div className={styles.seg} role="radiogroup" aria-label="Answering as">
                  {answerers.map((p, i) => (
                    <button key={p.handle} role="radio" aria-checked={answerer === p} onClick={() => setAs(i)}>
                      <span>{p.name}</span>
                      <small>{p.role}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <p className={views.quiet}>Nobody on this pull request is linked to a person in the index, so nobody can be credited yet.</p>
              )}
            </Section>
          )}
        </>
      )}

      <Section title="On GitHub">
        <div className={styles.status} data-state={report.status.state}>
          <i aria-hidden="true" />
          <span>
            <span className="mono">dark-matter/understanding</span>
            <small>
              {report.status.state === "pending" ? "Pending" : "Passed"}: {report.status.description}
            </small>
          </span>
        </div>
        <p className={`${views.quiet} ${styles.fine}`}>
          {view.posted
            ? view.posted.error
              ? `The last status update failed: ${view.posted.error}`
              : `Status sent to GitHub ${new Date(view.posted.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`
            : view.github === "configured"
              ? "The status turns green on GitHub the moment the last explanation lands."
              : "Without GITHUB_TOKEN on the server, the status updates on the next workflow run."}
        </p>
        <div className={views.row}>
          <button className="btn" onClick={() => copy("md", view.markdown)}>
            <Icon name={copied === "md" ? "check" : "copy"} size={14} />
            {copied === "md" ? "Copied" : "Copy the comment"}
          </button>
          <button className="btn bare" onClick={() => copy("link", view.links.review)}>
            {copied === "link" ? "Copied" : "Copy link"}
          </button>
        </div>
        {view.persistence === "memory" && (
          <p className={`${views.quiet} ${styles.fine}`}>This server cannot write to disk, so explanations are kept in memory until it restarts.</p>
        )}
      </Section>
      {universe.demo && <p className={styles.demo}>Demo data: the repository, people and pull requests are invented; the check itself is real.</p>}
    </>
  );
}

/* ---------- right: setup ---------- */

const WORKFLOW = `name: Dark Matter
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, review_requested]
  pull_request_review:
    types: [submitted]

permissions:
  contents: read
  pull-requests: write
  statuses: write

jobs:
  understanding:
    runs-on: ubuntu-latest
    steps:
      # the base branch, so a pull request cannot loosen its own policy
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.pull_request.base.sha }}
      - uses: Pranith-g/DMatter@master
        with:
          server: \${{ vars.DARK_MATTER_URL }}
          token: \${{ secrets.DARK_MATTER_TOKEN }}`;

const POLICY = `{
  "mode": "require",
  "requireFor": "agent-written",
  "who": "anyone",
  "maxAsks": 3,
  "ignore": ["**/__generated__/**"]
}`;

function Setup() {
  const [copied, copy] = useCopy();
  return (
    <>
      <div className={views.lead}>
        <h2>Run it on every pull request.</h2>
        <p>The check comments once, keeps that comment current, and holds a commit status until someone on the pull request has context.</p>
      </div>
      <Section>
        <ol className={`${views.how} ${styles.steps}`}>
          <li>
            <span>
              Add <span className="mono">.github/workflows/dark-matter.yml</span>.
            </span>
            <figure className={styles.snippet}>
              <pre>{WORKFLOW}</pre>
              <button className="icon-btn" aria-label="Copy the workflow" onClick={() => copy("wf", WORKFLOW)}>
                <Icon name={copied === "wf" ? "check" : "copy"} size={14} />
              </button>
            </figure>
          </li>
          <li>
            <span>
              In branch protection, require <span className="mono">dark-matter/understanding</span>.
            </span>
          </li>
          <li>
            <span>
              Optionally tune it in <span className="mono">.github/dark-matter.json</span>.
            </span>
            <figure className={styles.snippet}>
              <pre>{POLICY}</pre>
              <button className="icon-btn" aria-label="Copy the policy" onClick={() => copy("policy", POLICY)}>
                <Icon name={copied === "policy" ? "check" : "copy"} size={14} />
              </button>
            </figure>
          </li>
        </ol>
      </Section>
      <Section title="Other CI">
        <p className={views.quiet}>
          Any pipeline can <span className="mono">POST /api/check</span> with the diff, commits, author and reviewers, or run <span className="mono">bin/dark-matter-check.mjs</span>.
          It never executes code from the pull request.
        </p>
      </Section>
    </>
  );
}
