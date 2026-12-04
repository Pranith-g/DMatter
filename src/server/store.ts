import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { CheckInput, CheckReport, Policy, Prior, Verdict } from "@/lib/check";
import type { Evidence } from "@/lib/types";

/**
 * Local-first state: checks and the evidence explain-backs add, in one JSON file next to the app
 * (`.dark-matter/state.json`, or `DARK_MATTER_DATA`). Nothing is sent anywhere. When the file system
 * is read-only (a serverless host), the store keeps working in memory and says so.
 */

export interface Answer {
  fn: number;
  handle: string;
  person: number;
  passed: boolean;
  score: number;
  at: string;
  /** kept only when the person chose to share it with the pull request */
  text?: string;
}

export interface Summary {
  verdict: Verdict;
  headline: string;
  asks: number;
  done: number;
  agent: boolean;
}

export interface CheckRecord {
  id: string;
  /** repo#number, so a new push updates the same check and keeps its link */
  key: string | null;
  demo: boolean;
  createdAt: string;
  updatedAt: string;
  input: CheckInput;
  policy: Policy;
  warnings: string[];
  prior: Prior;
  summary: Summary;
  answers: Answer[];
  /** the last commit status sent to GitHub */
  posted?: { state: string; description: string; at: string; error?: string };
}

export type StoredEvidence = Evidence & { check?: string };

interface State {
  version: 1;
  checks: Record<string, CheckRecord>;
  evidence: StoredEvidence[];
}

const MAX_CHECKS = 500;
const DIR = process.env.DARK_MATTER_DATA || path.join(process.cwd(), ".dark-matter");
const FILE = path.join(DIR, "state.json");

let state: State | null = null;
let loading: Promise<State> | null = null;
let writing: Promise<void> = Promise.resolve();
let mode: "file" | "memory" = "file";

async function load(): Promise<State> {
  if (state) return state;
  loading ??= (async () => {
    try {
      const parsed = JSON.parse(await fs.readFile(FILE, "utf8")) as State;
      state = parsed.version === 1 && parsed.checks && Array.isArray(parsed.evidence) ? parsed : { version: 1, checks: {}, evidence: [] };
    } catch {
      state = { version: 1, checks: {}, evidence: [] };
    }
    return state;
  })();
  return loading;
}

/** Writes are serialised and atomic (temp file, then rename). */
function persist(): Promise<void> {
  writing = writing.then(async () => {
    if (mode === "memory" || !state) return;
    try {
      await fs.mkdir(DIR, { recursive: true });
      const tmp = `${FILE}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(state));
      await fs.rename(tmp, FILE);
    } catch (e) {
      mode = "memory";
      console.warn(`[dark-matter] could not write ${FILE}, keeping state in memory: ${(e as Error).message}`);
    }
  });
  return writing;
}

export const persistence = () => mode;

export const newId = () => randomBytes(12).toString("base64url");

export async function getCheck(id: string): Promise<CheckRecord | null> {
  return (await load()).checks[id] ?? null;
}

export async function findByKey(key: string): Promise<CheckRecord | null> {
  return Object.values((await load()).checks).find((c) => c.key === key) ?? null;
}

export async function listChecks(): Promise<CheckRecord[]> {
  return Object.values((await load()).checks).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function putCheck(rec: CheckRecord): Promise<void> {
  const s = await load();
  s.checks[rec.id] = rec;
  const all = Object.values(s.checks);
  if (all.length > MAX_CHECKS) {
    all
      .filter((c) => !c.demo)
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .slice(0, all.length - MAX_CHECKS)
      .forEach((c) => delete s.checks[c.id]);
  }
  await persist();
}

export async function addEvidence(items: StoredEvidence[]): Promise<void> {
  const s = await load();
  s.evidence.push(...items);
  await persist();
}

export async function evidence(): Promise<Evidence[]> {
  return (await load()).evidence.map(({ check: _check, ...e }) => e);
}

/** Forgets the demo checks and every explain-back they produced. */
export async function resetDemo(): Promise<number> {
  const s = await load();
  const ids = new Set(Object.values(s.checks).filter((c) => c.demo).map((c) => c.id));
  ids.forEach((id) => delete s.checks[id]);
  s.evidence = s.evidence.filter((e) => !e.check || !ids.has(e.check));
  await persist();
  return ids.size;
}

export const summaryOf = (r: CheckReport): Summary => ({
  verdict: r.verdict,
  headline: r.headline,
  asks: r.gate.asks.length,
  done: r.gate.done.length,
  agent: r.agent.written,
});
