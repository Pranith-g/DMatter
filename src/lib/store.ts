import { create } from "zustand";
import { Engine, findWells, readConstellation, type ConstellationReading, type HistoryPoint, type Reading, type Well } from "./engine";
import type { Evidence, Lens, Universe, View } from "./types";
import { parseTrace, type TraceFrame } from "./trace";

export type Phase = "loading" | "error" | "authored" | "draining" | "ready";
export type Quality = "auto" | "high" | "low";

export interface Wave {
  origin: [number, number, number] | null;
  /** world units per second; 0 applies at once */
  speed: number;
}

export type CameraCommand =
  | { kind: "home" }
  | { kind: "star"; fn: number; close?: boolean }
  | { kind: "constellation"; id: number }
  | { kind: "zoom"; by: number };

export interface Insets {
  l: number;
  r: number;
  t: number;
  b: number;
}

interface State {
  phase: Phase;
  error: string | null;
  universe: Universe | null;
  engine: Engine | null;
  reading: Reading | null;
  stats: ConstellationReading[];
  wells: Well[];
  history: HistoryPoint[];
  baseline: Reading | null;

  view: View;
  lens: Lens;
  day: number;
  playing: boolean;
  gone: number[];
  agentBorn: number;
  explained: Evidence[];

  hovered: number | null;
  selected: number | null;
  focus: number | null;
  hoverCon: number | null;
  callGraph: boolean;
  quality: Quality;
  reduced: boolean;
  touched: boolean;

  wave: Wave;
  ignite: { fn: number; at: number } | null;
  camera: { cmd: CameraCommand; n: number };
  insets: Insets;

  frames: TraceFrame[];
  frame: number;

  /** an explain-back for a pull request check is graded on the server and credited to `person` */
  session: { mode: "tour" | "explain"; fn: number; check?: { id: string; person: number; handle: string } } | null;
  /** stars the current view is about, labelled in space */
  marked: number[];

  palette: boolean;
  help: boolean;
  catalogOpen: boolean;
  sheetOpen: boolean;
  announce: string;

  load: (u: Universe) => void;
  fail: (message: string) => void;
  setPhase: (p: Phase) => void;
  setView: (v: View) => void;
  setLens: (l: Lens) => void;
  setDay: (d: number) => void;
  setPlaying: (p: boolean) => void;
  setGone: (person: number, amount: number) => void;
  clearGone: () => void;
  setAgentBorn: (n: number) => void;
  explain: (fn: number, person: number, score: number) => void;
  hover: (fn: number | null) => void;
  select: (fn: number | null, fly?: boolean, close?: boolean) => void;
  setFocus: (c: number | null, fly?: boolean) => void;
  setHoverCon: (c: number | null) => void;
  fly: (cmd: CameraCommand) => void;
  setInsets: (i: Insets) => void;
  openTrace: (text: string) => number;
  setFrame: (i: number) => void;
  clearTrace: () => void;
  set: (p: Partial<Pick<State, "session" | "marked" | "palette" | "help" | "catalogOpen" | "sheetOpen" | "callGraph" | "quality" | "reduced" | "touched" | "announce">>) => void;
}

/** The person using this session. Explain-backs are credited to them. */
export const ME = 1;

const keepOf = (gone: number[]) => Float32Array.from(gone, (g) => 1 - g);

let historyTimer: ReturnType<typeof setTimeout> | undefined;

export const useStore = create<State>((set, get) => {
  const refresh = (wave: Wave = { origin: null, speed: 0 }, withHistory = true) => {
    const { engine, universe, day, gone, agentBorn } = get();
    if (!engine || !universe) return;
    const reading = engine.read(day, keepOf(gone), agentBorn);
    set({
      reading,
      wave,
      stats: universe.constellations.map((c) => readConstellation(c.fns, reading)),
      wells: findWells(universe, reading),
    });
    if (withHistory) {
      clearTimeout(historyTimer);
      historyTimer = setTimeout(() => {
        const s = get();
        if (s.engine) set({ history: s.engine.history(keepOf(s.gone), s.agentBorn) });
      }, 180);
    }
  };

  return {
    phase: "loading",
    error: null,
    universe: null,
    engine: null,
    reading: null,
    stats: [],
    wells: [],
    history: [],
    baseline: null,

    view: "observe",
    lens: "understanding",
    day: 0,
    playing: false,
    gone: [],
    agentBorn: 0,
    explained: [],

    hovered: null,
    selected: null,
    focus: null,
    hoverCon: null,
    callGraph: false,
    quality: "auto",
    reduced: false,
    touched: false,

    wave: { origin: null, speed: 0 },
    ignite: null,
    camera: { cmd: { kind: "home" }, n: 0 },
    insets: { l: 0, r: 0, t: 0, b: 0 },

    frames: [],
    frame: -1,

    session: null,
    marked: [],

    palette: false,
    help: false,
    catalogOpen: false,
    sheetOpen: false,
    announce: "",

    load: (universe) => {
      const engine = new Engine(universe);
      const gone = universe.people.map(() => 0);
      set({ universe, engine, gone, history: engine.history(keepOf(gone), 0) });
      refresh(undefined, false);
      set({ baseline: get().reading });
    },
    fail: (error) => set({ phase: "error", error }),
    setPhase: (phase) => set({ phase }),
    setView: (view) => {
      if (view === get().view) return;
      const leavingDeparture = get().view === "departure";
      set({ view, session: null, marked: [], focus: null, hovered: null, hoverCon: null, playing: false, sheetOpen: false });
      if (view !== "observe") set({ lens: "understanding" });
      if (leavingDeparture && get().gone.some((g) => g > 0)) get().clearGone();
      if (view === "departure" || view === "incident" || view === "review") get().setDay(0);
    },
    setLens: (lens) => set({ lens, wave: { origin: [0, 0, 0], speed: 190 } }),
    setDay: (day) => {
      if (day === get().day) return;
      set({ day });
      refresh(undefined, false);
    },
    setPlaying: (playing) => set({ playing }),
    setGone: (person, amount) => {
      const { universe, gone } = get();
      if (!universe) return;
      const next = [...gone];
      next[person] = amount;
      // darkness spreads outward from where this person knows most
      const w: [number, number, number] = [0, 0, 0];
      let n = 0;
      for (const e of universe.evidence) {
        if (e.person !== person || e.day < -120) continue;
        const p = universe.fns[e.fn].pos;
        w[0] += p[0];
        w[1] += p[1];
        w[2] += p[2];
        n++;
      }
      set({ gone: next });
      refresh(n ? { origin: [w[0] / n, w[1] / n, w[2] / n], speed: 170 } : undefined);
    },
    clearGone: () => {
      set({ gone: get().gone.map(() => 0) });
      refresh({ origin: [0, 0, 0], speed: 150 });
    },
    setAgentBorn: (agentBorn) => {
      set({ agentBorn });
      refresh();
    },
    explain: (fn, person, score) => {
      const { universe, explained, day } = get();
      if (!universe) return;
      // a partial answer is worth a debugging session, a full one is worth an explain-back
      const next: Evidence[] = [...explained, { fn, person, day: day - 0.01, kind: score < 1 ? "debug" : "explain" }];
      set({ explained: next, engine: new Engine(universe, next), ignite: { fn, at: Date.now() } });
      refresh({ origin: universe.fns[fn].pos, speed: 42 });
      set({ announce: `${universe.fns[fn].name} is lit.` });
    },
    hover: (hovered) => {
      if (hovered !== get().hovered) set({ hovered });
    },
    select: (selected, fly = true, close = false) => {
      const { universe, reading } = get();
      set({ selected, sheetOpen: selected !== null, ...(get().session && get().session!.fn !== selected ? { session: null } : {}) });
      if (selected === null || !universe || !reading) return;
      const f = universe.fns[selected];
      set({ announce: `${f.name}, ${universe.constellations[f.constellation].name}, ${Math.round(reading.light[selected] * 100)} percent understood.` });
      if (fly) get().fly({ kind: "star", fn: selected, close });
    },
    setFocus: (focus, fly = true) => {
      set({ focus });
      if (!fly) return;
      get().fly(focus === null ? { kind: "home" } : { kind: "constellation", id: focus });
    },
    setHoverCon: (hoverCon) => {
      if (hoverCon !== get().hoverCon) set({ hoverCon });
    },
    fly: (cmd) => set((s) => ({ camera: { cmd, n: s.camera.n + 1 } })),
    setInsets: (insets) => {
      const o = get().insets;
      if (o.l !== insets.l || o.r !== insets.r || o.t !== insets.t || o.b !== insets.b) set({ insets });
    },
    openTrace: (text) => {
      const { universe, reading } = get();
      if (!universe || !reading) return 0;
      const frames = parseTrace(text, universe);
      // start at the darkest frame we can place: that is the one nobody can explain
      const matched = frames.filter((f) => f.fn !== null);
      if (!matched.length) {
        set({ frames, frame: -1 });
        return 0;
      }
      set({ frames, frame: -1, selected: null });
      return matched.length;
    },
    setFrame: (frame) => {
      const f = get().frames[frame];
      set({ frame });
      if (f?.fn != null) get().select(f.fn, true, true);
    },
    clearTrace: () => {
      set({ frames: [], frame: -1, selected: null });
      get().fly({ kind: "home" });
    },
    set: (p) => set(p),
  };
});
