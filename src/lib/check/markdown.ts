import type { CheckReport, TouchedFn } from "./analyze";

/** Marks the comment so a later run edits it instead of adding another. */
export const COMMENT_MARKER = "<!-- dark-matter:check -->";

const pct = (v: number | null) => (v === null ? "unknown" : `${Math.round(v * 100)}%`);
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

const TITLE: Record<CheckReport["verdict"], string> = {
  explain: "Explain-back needed before merge",
  clear: "Clear to merge",
  note: "Worth a look",
  unindexed: "Nothing indexed to check",
  off: "Check is off",
};

function provenance(r: CheckReport): string {
  const { agent } = r;
  if (!agent.signals.length) return "No agent signal in the commits, branch or description.";
  const trailers = agent.signals.filter((s) => s.commit);
  const whole = agent.signals.filter((s) => !s.commit);
  const parts: string[] = [];
  if (trailers.length) {
    const marked = new Set(trailers.map((s) => s.commit)).size;
    parts.push(`${marked} of ${agent.commits} commits carry an agent signal (\`${cell(trailers[0].text)}\`)`);
  }
  for (const s of whole) parts.push(`the ${s.source === "description" ? "description says" : s.source + " is"} \`${cell(s.text)}\``);
  return `Written with ${agent.agents.join(", ")}: ${parts.join("; ")}.`;
}

function row(r: CheckReport, t: TouchedFn, columns: "each" | "best"): string {
  const name = `\`${cell(t.name)}\`<br><sub>${cell(t.path)}:${t.line}</sub>`;
  const light = `${pct(t.light)}${t.light !== t.before ? ` (was ${pct(t.before)})` : ""}${t.dark ? " dark" : ""}`;
  const people =
    columns === "each"
      ? [pct(t.author), ...(t.reviewers.length ? t.reviewers.map(pct) : ["none yet"])]
      : [pct(t.author), pct(t.reviewers.length ? Math.max(...t.reviewers.map((x) => x ?? 0)) : null)];
  const best = t.best ? `${t.best.name.split(" ")[0]} ${pct(t.best.score)}` : "nobody";
  const gate = t.asked ? (t.done ? "explained" : "**needs an explanation**") : t.context ? "has context" : "";
  return `| ${name} | ${light} | ${t.callers} | ${people.join(" | ")} | ${best} | ${gate} |`;
}

/** The pull request comment: the finding first, the evidence after, the method folded away. */
export function toMarkdown(r: CheckReport, opts: { link?: string; limit?: number } = {}): string {
  const lines: string[] = [COMMENT_MARKER, `### Dark Matter: ${TITLE[r.verdict]}`, "", `**${r.headline}**${r.detail ? ` ${r.detail}` : ""}`, ""];

  const shown = r.touched.filter((t) => t.asked || t.dark || t.heavy).slice(0, opts.limit ?? 12);
  if (shown.length) {
    const each = r.reviewers.length <= 2;
    const who = [`@${r.author.handle} (author)`, ...(each ? r.reviewers.map((p) => `@${p.handle}`) : [r.reviewers.length ? "best reviewer" : "reviewer"])];
    if (each && r.reviewers.length === 0) who.push("reviewer");
    lines.push(`| Function | Understood | Callers | ${who.map(cell).join(" | ")} | Knows it best | |`);
    lines.push(`|---|---:|---:|${who.map(() => "---:").join("|")}|---|---|`);
    for (const t of shown) lines.push(row(r, t, each ? "each" : "best"));
    const rest = r.touched.length - shown.length;
    if (rest > 0) lines.push("", `<sub>${rest} more touched function${rest === 1 ? "" : "s"} ${rest === 1 ? "is" : "are"} understood or lightly used.</sub>`);
    lines.push("");
  }

  if (r.gate.required && r.verdict === "explain" && opts.link) {
    lines.push(`**[Explain back in Dark Matter](${opts.link})** · the author or a reviewer answers one question per function, about twenty seconds each. This status turns green when each has someone with context.`, "");
  } else if (opts.link) {
    lines.push(`[Open in Dark Matter](${opts.link})`, "");
  }

  if (r.warnings.length) lines.push(...r.warnings.map((w) => `> ${w}`), "");

  const p = r.policy;
  lines.push(
    "<details><summary>How this is measured</summary>",
    "",
    "Understanding comes from evidence, not authorship: code written by hand, edits, debugging sessions, reviews, reading and explain-backs, each fading on its own forgetting curve. Accepting an agent's diff counts for almost nothing.",
    "",
    `- **Dark:** the best-informed person on the team is below ${pct(p.dark)}.`,
    `- **Heavily used:** in the top ${Math.round((1 - p.central) * 100)}% by call-graph centrality, or ${p.callers} callers or more.`,
    `- **Context:** a person at or above ${pct(p.context)}. Who counts here: ${p.who === "anyone" ? "the author or any reviewer" : p.who === "author" ? "the author" : "a reviewer"}.`,
    `- **Provenance:** ${provenance(r)}`,
    `- **Gate:** ${p.mode === "require" ? `asks about at most ${p.maxAsks} functions, only for ${p.requireFor === "all" ? "every diff" : "agent-written diffs"}` : p.mode === "comment" ? "report only, never blocks" : "off"}. Policy file: \`.github/dark-matter.json\`.`,
    "",
    "</details>",
    "",
    "<sub>Dark Matter measures code, not people.</sub>",
  );
  return lines.join("\n");
}
