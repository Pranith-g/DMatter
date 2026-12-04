/**
 * The contract between an indexer and the interface.
 * Today `lib/data/generate.ts` produces this from a seeded demo repository; a real
 * indexer only has to emit the same JSON from /api/universe.
 */

export type EvidenceKind =
  | "authored"
  | "edit"
  | "debug"
  | "review"
  | "read"
  | "explain"
  | "accepted";

export interface Person {
  id: number;
  name: string;
  initials: string;
  role: string;
  /** Logins and commit emails that belong to this person (GitHub login first). */
  handles?: string[];
}

/** One idea an explanation has to contain, and the stems that count as mentioning it. */
export interface RubricItem {
  concept: string;
  any: string[];
}

/** An explain-back question grounded in the function's code. */
export interface Ask {
  question: string;
  rubric: RubricItem[];
}

export interface Constellation {
  id: number;
  slug: string;
  name: string;
  /** What this part of the system is for, in one line. */
  purpose: string;
  /** -1 core bulge, 0..3 spiral arm, 4 satellite */
  arm: number;
  center: [number, number, number];
  radius: number;
  fns: number[];
}

export interface SourceFile {
  id: number;
  path: string;
  constellation: number;
  fns: number[];
}

export interface Fn {
  id: number;
  name: string;
  file: number;
  constellation: number;
  line: number;
  loc: number;
  /** Share of lines written by an agent, 0..1 */
  ai: number;
  /** Changes in the last 90 days */
  changes: number;
  /** Change frequency, ranked 0..1 across the repository */
  churn: number;
  /** Call-graph centrality, ranked 0..1 across the repository */
  centrality: number;
  /** Day the function first appeared, relative to the scan (0) */
  born: number;
  /** Source template used for the excerpt, tour and question */
  source: string;
  entity: string;
  calls: number[];
  callers: number[];
  pos: [number, number, number];
  /** Added live by the recorded agent session */
  agent?: boolean;
  /** Indexer-generated explain-back question. Falls back to the source template. */
  ask?: Ask;
}

export interface Evidence {
  fn: number;
  person: number;
  day: number;
  kind: EvidenceKind;
  /** Wall-clock time the evidence was recorded, for evidence added after the scan */
  at?: string;
}

export interface Universe {
  repo: string;
  branch: string;
  scannedAt: string;
  demo: boolean;
  people: Person[];
  constellations: Constellation[];
  files: SourceFile[];
  fns: Fn[];
  evidence: Evidence[];
}

export type Lens = "understanding" | "authorship" | "provenance" | "churn";
export type View = "observe" | "risk" | "departure" | "incident" | "review" | "signals";

export const LIT = 0.5;
export const DARK = 0.15;

export type Band = "lit" | "fading" | "dark";
export const bandOf = (v: number): Band => (v >= LIT ? "lit" : v >= DARK ? "fading" : "dark");

/** Evidence weight and memory half-life in days. */
export const EVIDENCE: Record<EvidenceKind, { w: number; half: number; label: string; verb: string }> = {
  authored: { w: 0.82, half: 230, label: "Written by hand", verb: "wrote" },
  edit: { w: 0.5, half: 105, label: "Edited", verb: "edited" },
  debug: { w: 0.56, half: 125, label: "Stepped through", verb: "stepped through" },
  review: { w: 0.4, half: 78, label: "Reviewed", verb: "reviewed" },
  read: { w: 0.24, half: 44, label: "Read", verb: "read" },
  explain: { w: 0.9, half: 200, label: "Explained back", verb: "explained" },
  accepted: { w: 0.05, half: 20, label: "Accepted agent diff", verb: "accepted an agent diff to" },
};

export const EVIDENCE_ORDER: EvidenceKind[] = [
  "explain",
  "authored",
  "debug",
  "edit",
  "review",
  "read",
  "accepted",
];

export const HISTORY_START = -180;
export const HISTORY_END = 90;
