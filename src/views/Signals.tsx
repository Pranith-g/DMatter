"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ago, dateOf, firstName, int, pct, plural, shortDate } from "@/lib/format";
import { rampCss } from "@/lib/ramps";
import { useStore } from "@/lib/store";
import { EVIDENCE, EVIDENCE_ORDER, LIT, type EvidenceKind } from "@/lib/types";
import { Glint } from "@/ui/Panel";
import styles from "./signals.module.css";

/** The instrument readings, with the galaxy edge-on as their horizon. */
export function Signals() {
  const universe = useStore((s) => s.universe);
  const reading = useStore((s) => s.reading);
  if (!universe || !reading) return null;
  return (
    <div className={styles.deck}>
      <Debt />
      <Fading />
      <Stream />
      <Coverage />
      <Mix />
    </div>
  );
}

function Plot({ title, note, className = "", children }: { title: string; note?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={`${styles.plot} ${className}`}>
      <header>
        <h2>{title}</h2>
        {note && <span>{note}</span>}
      </header>
      {children}
    </section>
  );
}

const WEEKS = 26;

/** Lines that arrived each week, who wrote them, and how much of that is understood now. */
function Debt() {
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const day = useStore((s) => s.day);
  const [hover, setHover] = useState<number | null>(null);
  const weeks = useMemo(() => {
    const w = Array.from({ length: WEEKS }, () => ({ human: 0, agent: 0, known: 0 }));
    for (const f of universe.fns) {
      if (!reading.alive[f.id]) continue;
      const k = WEEKS - 1 - Math.floor((day - (f.agent ? day : f.born)) / 7);
      if (k < 0 || k >= WEEKS) continue;
      w[k].agent += f.loc * f.ai;
      w[k].human += f.loc * (1 - f.ai);
      if (reading.light[f.id] >= LIT) w[k].known += f.loc;
    }
    return w;
  }, [universe, reading, day]);
  const max = Math.max(...weeks.map((w) => w.human + w.agent), 1);
  const top = Math.ceil(max / 500) * 500;
  const sum = weeks.reduce((a, w) => ({ t: a.t + w.human + w.agent, k: a.k + w.known }), { t: 0, k: 0 });
  const h = hover !== null ? weeks[hover] : null;

  return (
    <Plot
      title="Lines written, and lines understood"
      className={styles.debt}
      note={
        h ? (
          <span className="num">
            {shortDate(day - (WEEKS - hover!) * 7)}: {int(h.human)} by hand, {int(h.agent)} by agent, {int(h.known)} understood
          </span>
        ) : (
          `${pct(sum.k / Math.max(1, sum.t))} of 26 weeks understood`
        )
      }
    >
      <div className={styles.columns} onPointerLeave={() => setHover(null)}>
        <i className={styles.grid} data-label={int(top)} style={{ bottom: "100%" }} />
        <i className={styles.grid} data-label={int(top / 2)} style={{ bottom: "50%" }} />
        {weeks.map((w, i) => (
          <span key={i} onPointerEnter={() => setHover(i)} data-dim={hover !== null && hover !== i}>
            <i style={{ height: `${(w.agent / top) * 100}%`, background: "var(--agent)" }} />
            <i style={{ height: `${(w.human / top) * 100}%`, background: "var(--human)" }} />
            <em style={{ bottom: `${(w.known / top) * 100}%` }} />
          </span>
        ))}
      </div>
      <ul className={styles.key}>
        <li>
          <i style={{ background: "var(--human)" }} />
          By hand
        </li>
        <li>
          <i style={{ background: "var(--agent)" }} />
          By agent
        </li>
        <li>
          <em />
          Understood now
        </li>
      </ul>
    </Plot>
  );
}

/** Functions that will stop being lit, week by week, if nothing is learned. */
function Fading() {
  const universe = useStore((s) => s.universe)!;
  const engine = useStore((s) => s.engine)!;
  const reading = useStore((s) => s.reading)!;
  const day = useStore((s) => s.day);
  const born = useStore((s) => s.agentBorn);
  const router = useRouter();
  const [hover, setHover] = useState<number | null>(null);

  const { weeks, next } = useMemo(() => {
    const keep = new Float32Array(engine.p).fill(1);
    let prev = reading;
    const weeks: number[] = [];
    let first: number[] = [];
    for (let w = 1; w <= 12; w++) {
      const r = engine.read(day + w * 7, keep, born);
      const lost: number[] = [];
      for (const f of universe.fns) if (prev.alive[f.id] && prev.light[f.id] >= LIT && r.light[f.id] < LIT) lost.push(f.id);
      weeks.push(lost.length);
      if (w === 1) first = lost;
      prev = r;
    }
    const next = first.sort((a, b) => universe.fns[b].centrality * universe.fns[b].churn - universe.fns[a].centrality * universe.fns[a].churn).slice(0, 4);
    return { weeks, next };
  }, [universe, engine, reading, day, born]);
  const max = Math.max(...weeks, 1);

  return (
    <Plot title="Going out, next 12 weeks" note={hover !== null ? `${plural(weeks[hover], "function")}, week of ${shortDate(day + hover * 7)}` : `${plural(weeks.reduce((a, b) => a + b, 0), "function")} in total`}>
      <div className={styles.small} onPointerLeave={() => setHover(null)}>
        {weeks.map((v, i) => (
          <span key={i} onPointerEnter={() => setHover(i)} data-dim={hover !== null && hover !== i}>
            <i style={{ height: `${(v / max) * 100}%` }} />
          </span>
        ))}
      </div>
      <p className={styles.sub}>First to go</p>
      <ul className={styles.next}>
        {next.map((i) => (
          <li key={i}>
            <button
              onPointerEnter={() => useStore.getState().hover(i)}
              onPointerLeave={() => useStore.getState().hover(null)}
              onClick={() => {
                router.push("/");
                setTimeout(() => useStore.getState().select(i, true, true), 80);
              }}
            >
              <Glint light={reading.light[i]} size={7} />
              <span className="mono">{universe.fns[i].name}</span>
              <small className="num">{pct(reading.light[i])}</small>
            </button>
          </li>
        ))}
      </ul>
    </Plot>
  );
}

/** The evidence itself, newest first. */
function Stream() {
  const universe = useStore((s) => s.universe)!;
  const explained = useStore((s) => s.explained);
  const day = useStore((s) => s.day);
  const router = useRouter();
  const [kind, setKind] = useState<EvidenceKind | "all">("all");
  const rows = useMemo(
    () =>
      [...universe.evidence, ...explained]
        .filter((e) => e.day <= day && (kind === "all" || e.kind === kind))
        .sort((a, b) => b.day - a.day)
        .slice(0, 60),
    [universe, explained, day, kind],
  );
  return (
    <Plot
      title="Evidence"
      className={styles.stream}
      note={
        <select value={kind} onChange={(e) => setKind(e.target.value as EvidenceKind | "all")} aria-label="Kind of evidence">
          <option value="all">All kinds</option>
          {EVIDENCE_ORDER.map((k) => (
            <option key={k} value={k}>
              {EVIDENCE[k].label}
            </option>
          ))}
        </select>
      }
    >
      <ol>
        {rows.map((e, i) => (
          <li key={i}>
            <button
              onPointerEnter={() => useStore.getState().hover(e.fn)}
              onPointerLeave={() => useStore.getState().hover(null)}
              onClick={() => {
                router.push("/");
                setTimeout(() => useStore.getState().select(e.fn, true, true), 80);
              }}
            >
              <time className="num" dateTime={dateOf(e.day).toISOString().slice(0, 10)}>
                {ago(day - e.day)}
              </time>
              <span>
                {firstName(universe.people[e.person].name)} {EVIDENCE[e.kind].verb}
              </span>
              <b className="mono">{universe.fns[e.fn].name}</b>
            </button>
          </li>
        ))}
      </ol>
      {rows.length === 0 && <p className={styles.none}>No evidence of this kind before {shortDate(day)}.</p>}
    </Plot>
  );
}

/** Who to ask about what. Deliberately not a ranking of people. */
function Coverage() {
  const universe = useStore((s) => s.universe)!;
  const engine = useStore((s) => s.engine)!;
  const day = useStore((s) => s.day);
  const [cell, setCell] = useState<{ c: number; p: number } | null>(null);
  // rounding to five days keeps scrubbing smooth: this reads every person against every function
  const at = Math.round(day / 5) * 5;
  const grid = useMemo(
    () =>
      universe.constellations.map((c) => {
        const own = c.fns.filter((i) => !universe.fns[i].agent && universe.fns[i].born <= at);
        return universe.people.map((p) => {
          let sum = 0;
          for (const i of own) sum += engine.score(i, p.id, at);
          return own.length ? sum / own.length : 0;
        });
      }),
    [universe, engine, at],
  );
  const order = universe.constellations.map((c) => c.id);

  return (
    <Plot
      title="Who to ask"
      className={styles.coverage}
      note={cell ? `${universe.people[cell.p].name} on ${universe.constellations[cell.c].name}: ${pct(grid[cell.c][cell.p])}` : "mean understanding, person by constellation"}
    >
      <table onPointerLeave={() => setCell(null)}>
        <thead>
          <tr>
            <td />
            {order.map((c) => (
              <th key={c} scope="col">
                <span>{universe.constellations[c].name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {universe.people.map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.name}</th>
              {order.map((c) => (
                <td
                  key={c}
                  onPointerEnter={() => {
                    setCell({ c, p: p.id });
                    useStore.getState().setHoverCon(c);
                  }}
                  onPointerLeave={() => useStore.getState().setHoverCon(null)}
                  data-on={cell?.c === c && cell.p === p.id}
                >
                  <i style={{ background: grid[c][p.id] < 0.03 ? "var(--plate-2)" : rampCss("understanding", Math.min(1, grid[c][p.id] * 1.25)) }} />
                  <span className="sr">{pct(grid[c][p.id])}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Plot>
  );
}

/** Twelve weeks of each kind of evidence, as small multiples on one scale. */
function Mix() {
  const universe = useStore((s) => s.universe)!;
  const explained = useStore((s) => s.explained);
  const day = useStore((s) => s.day);
  const rows = useMemo(() => {
    const kinds = EVIDENCE_ORDER;
    const data = kinds.map(() => new Array<number>(16).fill(0));
    for (const e of [...universe.evidence, ...explained]) {
      const k = 15 - Math.floor((day - e.day) / 7);
      if (e.day <= day && k >= 0 && k < 16) data[kinds.indexOf(e.kind)][k]++;
    }
    return kinds.map((k, i) => ({ k, weeks: data[i], total: data[i].reduce((a, b) => a + b, 0) }));
  }, [universe, explained, day]);
  const max = Math.max(...rows.flatMap((r) => r.weeks), 1);
  return (
    <Plot title="What the light is made of" note="16 weeks, shared scale">
      <ul className={styles.mix}>
        {rows.map((r) => (
          <li key={r.k}>
            <span>{EVIDENCE[r.k].label}</span>
            <svg viewBox="0 0 128 22" preserveAspectRatio="none" aria-hidden="true">
              {r.weeks.map((v, i) => (
                <rect key={i} x={i * 8} width="6" y={22 - Math.sqrt(v / max) * 22} height={Math.sqrt(v / max) * 22} fill="var(--ink-2)" />
              ))}
            </svg>
            <b className="num">{int(r.total)}</b>
          </li>
        ))}
      </ul>
    </Plot>
  );
}
