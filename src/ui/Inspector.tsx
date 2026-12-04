"use client";

import { useMemo, useState } from "react";
import { ago, firstName, pct, plural, shortDate } from "@/lib/format";
import { useStore } from "@/lib/store";
import { DARK, EVIDENCE, LIT, type Fn } from "@/lib/types";
import { Code } from "./Code";
import { Explain } from "./Explain";
import { Icon } from "./Icon";
import { Bar, Panel, Section, StarRow } from "./Panel";
import { Tour } from "./Tour";
import styles from "./inspector.module.css";

/** The right wall: whatever star is under inspection, or the view's own overview. */
export function RightPanel({ children, secondary }: { children: React.ReactNode; secondary?: boolean }) {
  const selected = useStore((s) => s.selected);
  const session = useStore((s) => s.session);
  const universe = useStore((s) => s.universe);
  if (!universe) return null;
  if (session) {
    const fn = universe.fns[session.fn];
    return session.mode === "tour" ? <Tour key={fn.id} fn={fn} /> : <Explain key={fn.id} fn={fn} />;
  }
  if (selected !== null) return <StarInspector key={selected} fn={universe.fns[selected]} />;
  return (
    <Panel side="right" label="Overview" secondary={secondary}>
      {children}
    </Panel>
  );
}

function verdict(humans: number, light: number): string {
  if (humans === 0) return light < DARK ? "Nobody could explain this today." : "Nobody could fully explain this today.";
  if (humans === 1) return "One person could explain this today.";
  return `${humans} people could explain this today.`;
}

function StarInspector({ fn }: { fn: Fn }) {
  const universe = useStore((s) => s.universe)!;
  const engine = useStore((s) => s.engine)!;
  const reading = useStore((s) => s.reading)!;
  const gone = useStore((s) => s.gone);
  const day = useStore((s) => s.day);
  const explained = useStore((s) => s.explained);
  const [allCalls, setAllCalls] = useState(false);
  const s = useStore.getState();

  const light = reading.light[fn.id];
  const humans = reading.humans[fn.id];
  const file = universe.files[fn.file];
  const keep = useMemo(() => Float32Array.from(gone, (g) => 1 - g), [gone]);
  const witnesses = useMemo(() => engine.witnesses(fn.id, day, keep).slice(0, 4), [engine, fn.id, day, keep]);
  const evidence = useMemo(
    () =>
      [...universe.evidence, ...explained]
        .filter((e) => e.fn === fn.id && e.day <= day)
        .sort((a, b) => b.day - a.day)
        .slice(0, 7),
    [universe, explained, fn.id, day],
  );
  const live = (ids: number[]) => ids.filter((i) => reading.alive[i]);
  const callers = live(fn.callers);
  const calls = live(fn.calls);

  return (
    <Panel
      side="right"
      label={fn.name}
      footer={
        <>
          <button className="btn primary" onClick={() => s.set({ session: { mode: "tour", fn: fn.id } })}>
            Take the tour
          </button>
          <button className="btn" onClick={() => s.set({ session: { mode: "explain", fn: fn.id } })}>
            Explain it back
          </button>
        </>
      }
    >
      <header className={styles.top}>
        <div>
          <h2 className="mono">{fn.name}</h2>
          <p>
            <span className="mono">
              {file.path}:{fn.line}
            </span>
          </p>
        </div>
        <button className="icon-btn" aria-label="Close" onClick={() => s.select(null)}>
          <Icon name="close" />
        </button>
      </header>

      <div className={styles.state}>
        <p className={styles.verdict}>{verdict(humans, light)}</p>
        <Decay fn={fn} witnesses={witnesses.map((w) => w.person)} keep={keep} />
        {witnesses.length > 0 ? (
          <ul className={styles.people}>
            {witnesses.map((w, i) => (
              <li key={w.person}>
                <span data-first={i === 0}>{universe.people[w.person].name}</span>
                <Bar value={w.score} color={i === 0 ? "var(--ink)" : "var(--ink-3)"} />
                <b className="num">{pct(w.score)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>No one has read, edited or reviewed this since it was {fn.ai > 0.5 ? "generated" : "written"}.</p>
        )}
      </div>

      <Section title="Why it ranks" aside={`risk ${Math.round(reading.risk[fn.id] * 100)}`}>
        <ul className={styles.factors}>
          <li>
            <span>Darkness</span>
            <Bar value={1 - light} />
            <small>{pct(1 - light)} not understood</small>
          </li>
          <li>
            <span>Change</span>
            <Bar value={fn.churn} />
            <small>{plural(fn.changes, "change")} in 90 days</small>
          </li>
          <li>
            <span>Centrality</span>
            <Bar value={fn.centrality} />
            <small>{plural(callers.length, "caller")}</small>
          </li>
        </ul>
      </Section>

      <Section title="Source" aside={fn.ai > 0.5 ? `${pct(fn.ai)} agent-written` : undefined}>
        <Code fn={fn} />
      </Section>

      <Section title="Evidence">
        {evidence.length ? (
          <ol className={styles.evidence}>
            {evidence.map((e, i) => (
              <li key={i}>
                <span>
                  {firstName(universe.people[e.person].name)} {EVIDENCE[e.kind].verb} it
                </span>
                <small className="num">{ago(day - e.day)}</small>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>None yet. An explain-back is the quickest way to add some.</p>
        )}
      </Section>

      <Section title="Calls" aside={`${callers.length} in, ${calls.length} out`}>
        {calls.map((i) => (
          <StarRow key={`o${i}`} fn={i} note="called by this" right={pct(reading.light[i])} />
        ))}
        {callers.slice(0, allCalls ? 40 : 4).map((i) => (
          <StarRow key={`i${i}`} fn={i} note="calls this" right={pct(reading.light[i])} />
        ))}
        {callers.length > 4 && !allCalls && (
          <button className="btn bare" onClick={() => setAllCalls(true)}>
            Show {Math.min(40, callers.length) - 4} more callers
          </button>
        )}
      </Section>
    </Panel>
  );
}

/** Forgetting curves: 120 days behind, 90 ahead, with nothing new learned. */
function Decay({ fn, witnesses, keep }: { fn: Fn; witnesses: number[]; keep: Float32Array }) {
  const engine = useStore((s) => s.engine)!;
  const universe = useStore((s) => s.universe)!;
  const day = useStore((s) => s.day);
  const [hover, setHover] = useState<number | null>(null);
  const W = 320;
  const H = 88;
  const from = day - 120;
  const to = day + 90;
  const x = (d: number) => ((d - from) / (to - from)) * W;
  const y = (v: number) => H - 2 - v * (H - 6);
  const lines = useMemo(
    () =>
      witnesses.slice(0, 3).map((p) => {
        let d = "";
        for (let t = from; t <= to; t += 2) d += `${d ? "L" : "M"}${x(t).toFixed(1)},${y(engine.score(fn.id, p, t) * keep[p]).toFixed(1)}`;
        return { p, d };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engine, fn.id, witnesses.join(), day, keep],
  );
  const crossing = useMemo(() => {
    if (!witnesses.length) return null;
    const best = (t: number) => Math.max(...witnesses.map((p) => engine.score(fn.id, p, t) * keep[p]));
    if (best(day) < LIT) return null;
    for (let t = day; t <= day + 365; t += 1) if (best(t) < LIT) return Math.round(t - day);
    return null;
  }, [engine, fn.id, witnesses, day, keep]);
  if (!lines.length) return null;

  return (
    <figure className={styles.decay}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={crossing !== null ? `Fades below lit in ${crossing} days` : "Forgetting curves"}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(from + ((e.clientX - r.left) / r.width) * (to - from));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <line x1="0" x2={W} y1={y(LIT)} y2={y(LIT)} className={styles.threshold} />
        <line x1={x(day)} x2={x(day)} y1="0" y2={H} className={styles.today} />
        {lines.map((l, i) => (
          <path key={l.p} d={l.d} className={i === 0 ? styles.best : styles.other} />
        ))}
        {hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className={styles.cross} />
            {lines.map((l, i) => (
              <circle key={l.p} cx={x(hover)} cy={y(engine.score(fn.id, l.p, hover) * keep[l.p])} r="4" fill={i === 0 ? "var(--ink)" : "var(--ink-3)"} stroke="var(--plate)" strokeWidth="2" />
            ))}
          </>
        )}
      </svg>
      <figcaption>
        {hover !== null ? (
          <span className="num">
            {shortDate(hover)}: {lines.map((l) => `${firstName(universe.people[l.p].name)} ${pct(engine.score(fn.id, l.p, hover) * keep[l.p])}`).join(", ")}
          </span>
        ) : (
          <span>{crossing !== null ? `Fades below lit in ${plural(crossing, "day")} if nobody returns to it` : "Understanding, 120 days back and 90 ahead"}</span>
        )}
      </figcaption>
    </figure>
  );
}
