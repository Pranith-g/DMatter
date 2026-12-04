import { bandOf, DARK, EVIDENCE, HISTORY_END, HISTORY_START, LIT, type Evidence, type Universe } from "./types";

const LN2 = Math.LN2;

export interface HistoryPoint {
  day: number;
  lit: number;
  fading: number;
  dark: number;
  total: number;
}

export interface Reading {
  /** best individual understanding per function, 0..1 */
  light: Float32Array;
  /** 1 when the function exists at this time */
  alive: Uint8Array;
  /** people at or above the lit threshold */
  humans: Uint8Array;
  risk: Float32Array;
  lit: number;
  fading: number;
  dark: number;
  total: number;
}

/**
 * Understanding = 1 - prod(1 - w * 2^(-age / half-life)) over one person's evidence.
 * A function's light is the best-informed person's understanding.
 */
export class Engine {
  readonly n: number;
  readonly p: number;
  private start: Int32Array;
  private person: Uint8Array;
  private day: Float32Array;
  private w: Float32Array;
  private k: Float32Array;

  constructor(readonly u: Universe, extra: Evidence[] = []) {
    this.n = u.fns.length;
    this.p = u.people.length;
    const all = [...u.evidence, ...extra].sort((a, b) => a.fn - b.fn || a.person - b.person || a.day - b.day);
    this.start = new Int32Array(this.n + 1);
    this.person = new Uint8Array(all.length);
    this.day = new Float32Array(all.length);
    this.w = new Float32Array(all.length);
    this.k = new Float32Array(all.length);
    let fn = 0;
    all.forEach((e, i) => {
      while (fn < e.fn) this.start[++fn] = i;
      this.person[i] = e.person;
      this.day[i] = e.day;
      this.w[i] = EVIDENCE[e.kind].w;
      this.k[i] = LN2 / EVIDENCE[e.kind].half;
    });
    while (fn < this.n) this.start[++fn] = all.length;
  }

  read(day: number, keep: Float32Array, agentBorn: number): Reading {
    const { u, n } = this;
    const light = new Float32Array(n);
    const alive = new Uint8Array(n);
    const humans = new Uint8Array(n);
    const risk = new Float32Array(n);
    let lit = 0;
    let fading = 0;
    let dark = 0;
    let total = 0;
    let agentSeen = 0;

    for (let f = 0; f < n; f++) {
      const fn = u.fns[f];
      if (fn.agent) {
        alive[f] = agentSeen++ < agentBorn && day >= -0.5 ? 1 : 0;
      } else alive[f] = fn.born <= day ? 1 : 0;
      if (!alive[f]) continue;

      let best = 0;
      let count = 0;
      let i = this.start[f];
      const end = this.start[f + 1];
      while (i < end) {
        const p = this.person[i];
        let miss = 1;
        while (i < end && this.person[i] === p) {
          const age = day - this.day[i];
          if (age >= 0) miss *= 1 - this.w[i] * Math.exp(-age * this.k[i]);
          i++;
        }
        const s = (1 - miss) * keep[p];
        if (s >= LIT) count++;
        if (s > best) best = s;
      }
      light[f] = best;
      humans[f] = count;
      risk[f] = (1 - best) * fn.churn * fn.centrality;
      total++;
      if (best >= LIT) lit++;
      else if (best >= DARK) fading++;
      else dark++;
    }
    return { light, alive, humans, risk, lit, fading, dark, total };
  }

  /** One person's understanding of one function on a given day. */
  score(f: number, person: number, day: number): number {
    let miss = 1;
    for (let i = this.start[f]; i < this.start[f + 1]; i++) {
      if (this.person[i] !== person) continue;
      const age = day - this.day[i];
      if (age >= 0) miss *= 1 - this.w[i] * Math.exp(-age * this.k[i]);
    }
    return 1 - miss;
  }

  /** Everyone with any trace of understanding, best first. */
  witnesses(f: number, day: number, keep: Float32Array): { person: number; score: number }[] {
    const seen = new Set<number>();
    for (let i = this.start[f]; i < this.start[f + 1]; i++) seen.add(this.person[i]);
    return [...seen]
      .map((person) => ({ person, score: this.score(f, person, day) * keep[person] }))
      .filter((x) => x.score > 0.005)
      .sort((a, b) => b.score - a.score);
  }

  history(keep: Float32Array, agentBorn: number, step = 3): HistoryPoint[] {
    const out: HistoryPoint[] = [];
    for (let d = HISTORY_START; d <= HISTORY_END; d += step) {
      const r = this.read(d, keep, agentBorn);
      out.push({ day: d, lit: r.lit, fading: r.fading, dark: r.dark, total: r.total });
    }
    return out;
  }
}

export interface Well {
  pos: [number, number, number];
  mass: number;
  fn: number;
}

/** The heaviest dark regions: greedy peaks of risk, at most `max`, kept apart by `gap`. */
export function findWells(u: Universe, r: Reading, max = 7, gap = 15): Well[] {
  const idx: number[] = [];
  for (let i = 0; i < r.light.length; i++) if (r.alive[i] && r.light[i] < DARK * 1.4 && r.risk[i] > 0.2) idx.push(i);
  idx.sort((a, b) => r.risk[b] - r.risk[a]);
  const wells: Well[] = [];
  for (const i of idx) {
    const p = u.fns[i].pos;
    const near = wells.find((w) => Math.hypot(w.pos[0] - p[0], w.pos[1] - p[1], w.pos[2] - p[2]) < gap);
    if (near) {
      near.mass += r.risk[i] * 0.45;
      continue;
    }
    if (wells.length < max) wells.push({ pos: [...p], mass: r.risk[i], fn: i });
  }
  return wells;
}

export function topRisk(r: Reading, count: number): number[] {
  return Array.from(r.risk.keys())
    .filter((i) => r.alive[i] && r.light[i] < LIT)
    .sort((a, b) => r.risk[b] - r.risk[a])
    .slice(0, count);
}

export interface ConstellationReading {
  lit: number;
  fading: number;
  dark: number;
  total: number;
  share: number;
  mean: number;
  risk: number;
  /** 12-bin histogram of understanding */
  bins: number[];
}

export function readConstellation(fns: number[], r: Reading): ConstellationReading {
  const out: ConstellationReading = { lit: 0, fading: 0, dark: 0, total: 0, share: 0, mean: 0, risk: 0, bins: new Array(12).fill(0) };
  for (const i of fns) {
    if (!r.alive[i]) continue;
    out.total++;
    out[bandOf(r.light[i])]++;
    out.mean += r.light[i];
    out.risk += r.risk[i];
    out.bins[Math.min(11, Math.floor(r.light[i] * 12))]++;
  }
  if (out.total) {
    out.mean /= out.total;
    out.share = out.lit / out.total;
  }
  return out;
}
