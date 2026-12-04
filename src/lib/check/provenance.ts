/**
 * Was this change written by an agent? Read from what agents leave behind: co-author trailers,
 * generated-with footers, bot accounts and branch prefixes. Each signal says where it came from,
 * so a report never claims more than the evidence shows.
 */

export interface Commit {
  sha: string;
  message: string;
  /** login or email of the commit author */
  author?: string;
}

export type SignalSource = "trailer" | "footer" | "author" | "branch" | "description";

export interface AgentSignal {
  agent: string;
  source: SignalSource;
  /** the commit it was found in, when it came from a commit */
  commit?: string;
  /** the exact text that matched */
  text: string;
}

export interface Provenance {
  /** true when half the commits or more, or the pull request itself, carry an agent signal */
  written: boolean;
  /** share of commits with at least one agent signal, 0..1 */
  share: number;
  agents: string[];
  signals: AgentSignal[];
  commits: number;
}

/**
 * Ordered: the first agent whose pattern matches names the signal. Trailer patterns key on the
 * agent's own address or product name, never a bare first name: people are called Claude and Devin too.
 */
const AGENTS: { agent: string; name: RegExp; bot?: RegExp; branch?: RegExp }[] = [
  {
    agent: "Claude Code",
    name: /@anthropic\.com|\bclaude code\b|^claude(?: (?:opus|sonnet|haiku|fable)[\w .-]*)? </i,
    bot: /^claude(\[bot\])?$/i,
    branch: /^claude\//,
  },
  { agent: "GitHub Copilot", name: /\bcopilot\b/i, bot: /^(copilot-swe-agent|copilot)(\[bot\])?$/i, branch: /^copilot\// },
  { agent: "Cursor", name: /@cursor\.(com|sh)|\bcursor agent\b/i, bot: /^cursor(\[bot\])?$/i, branch: /^cursor\// },
  { agent: "OpenAI Codex", name: /\bcodex\b|@openai\.com/i, bot: /^chatgpt-codex-connector(\[bot\])?$/i, branch: /^codex\// },
  { agent: "Devin", name: /devin-ai-integration|@cognition(-labs)?\.ai/i, bot: /^devin-ai-integration(\[bot\])?$/i, branch: /^devin\// },
  { agent: "Gemini", name: /\bgemini\b|google-labs-jules/i, bot: /^(google-labs-jules|gemini-code-assist)(\[bot\])?$/i, branch: /^jules\// },
  { agent: "Aider", name: /@aider\.chat|^aider\b/i },
  { agent: "Amp", name: /@ampcode\.com/i },
  { agent: "Windsurf", name: /\bwindsurf\b|\bcodeium\b/i },
  { agent: "Sweep", name: /@sweep\.dev|sweep-ai/i, bot: /^sweep-ai(\[bot\])?$/i },
];

const TRAILER = /^co-authored-by:\s*(.+)$/gim;
const FOOTERS: [RegExp, string][] = [
  [/generated with \[?claude code\]?/i, "Claude Code"],
  [/^aider: /im, "Aider"],
  [/generated (?:by|with) (?:github )?copilot/i, "GitHub Copilot"],
  [/generated (?:by|with) cursor/i, "Cursor"],
  [/generated (?:by|with) (?:openai )?codex/i, "OpenAI Codex"],
  [/generated (?:by|with) devin/i, "Devin"],
];

const agentOf = (text: string): string | null => AGENTS.find((a) => a.name.test(text))?.agent ?? null;

export function detectAgents(commits: Commit[], pr: { body?: string; branch?: string; author?: string } = {}): Provenance {
  const signals: AgentSignal[] = [];
  let marked = 0;

  for (const c of commits) {
    const before = signals.length;
    for (const m of c.message.matchAll(TRAILER)) {
      const agent = agentOf(m[1].trim());
      if (agent) signals.push({ agent, source: "trailer", commit: c.sha, text: m[0].trim() });
    }
    for (const [re, agent] of FOOTERS) {
      const m = re.exec(c.message);
      if (m && !signals.slice(before).some((s) => s.agent === agent)) signals.push({ agent, source: "footer", commit: c.sha, text: m[0].trim() });
    }
    if (c.author) {
      const bot = AGENTS.find((a) => a.bot?.test(c.author!));
      if (bot) signals.push({ agent: bot.agent, source: "author", commit: c.sha, text: c.author });
    }
    if (signals.length > before) marked++;
  }

  // signals on the pull request itself cover every commit in it
  let whole = false;
  const branch = pr.branch && AGENTS.find((a) => a.branch?.test(pr.branch!));
  if (branch) {
    signals.push({ agent: branch.agent, source: "branch", text: pr.branch! });
    whole = true;
  }
  const bot = pr.author && AGENTS.find((a) => a.bot?.test(pr.author!));
  if (bot) {
    signals.push({ agent: bot.agent, source: "author", text: pr.author! });
    whole = true;
  }
  if (pr.body) {
    const hit = FOOTERS.map(([re, agent]) => [re.exec(pr.body!), agent] as const).find(([m]) => m);
    if (hit) {
      signals.push({ agent: hit[1], source: "description", text: hit[0]![0].trim() });
      whole = true;
    }
  }

  const share = commits.length ? marked / commits.length : whole ? 1 : 0;
  return {
    written: whole || share >= 0.5,
    share,
    agents: [...new Set(signals.map((s) => s.agent))],
    signals,
    commits: commits.length,
  };
}
