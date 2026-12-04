import { sourceOf } from "../data/sources";
import type { Ask, Fn } from "../types";

/** The question for a function: the indexer's own when it supplied one, else the source template's. */
export function askFor(fn: Fn): Ask {
  if (fn.ask?.question && fn.ask.rubric?.length) return fn.ask;
  const { question, rubric } = sourceOf(fn.source);
  return { question, rubric };
}

export interface Grade {
  /** one per rubric concept */
  hits: boolean[];
  /** share of concepts covered, 0..1 */
  score: number;
  passed: boolean;
}

/** Concepts needed to pass: two of three, or all of them when there are fewer. */
export const needed = (ask: Ask) => Math.min(2, ask.rubric.length);

export const MIN_ANSWER = 12;

/**
 * Concept coverage against the rubric. Deterministic and local, so the browser and the server
 * always agree on the result; an LLM grader can replace it behind the same signature.
 */
export function grade(answer: string, ask: Ask): Grade {
  const text = ` ${answer.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ")} `;
  const hits = ask.rubric.map((r) => r.any.some((k) => text.includes(k.toLowerCase())));
  const n = hits.filter(Boolean).length;
  return {
    hits,
    score: ask.rubric.length ? n / ask.rubric.length : 0,
    passed: answer.trim().length >= MIN_ANSWER && n >= needed(ask),
  };
}
