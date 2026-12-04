"use client";

import { useEffect, useRef, useState } from "react";
import { topRisk } from "@/lib/engine";
import { int, pct, plural } from "@/lib/format";
import { rampCss } from "@/lib/ramps";
import { useStore } from "@/lib/store";
import { Catalog } from "@/ui/Catalog";
import { RightPanel } from "@/ui/Inspector";
import { Section, StarRow } from "@/ui/Panel";
import styles from "./views.module.css";

export function Observe() {
  const universe = useStore((s) => s.universe);
  const reading = useStore((s) => s.reading);
  if (!universe || !reading) return null;
  return (
    <>
      <Catalog />
      <RightPanel>
        <Overview />
      </RightPanel>
    </>
  );
}

function Overview() {
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const focus = useStore((s) => s.focus);
  const stats = useStore((s) => s.stats);
  const lens = useStore((s) => s.lens);

  const con = focus !== null ? universe.constellations[focus] : null;
  const st = con ? stats[con.id] : null;
  const share = st ? st.share : reading.lit / reading.total;
  const total = st ? st.total : reading.total;
  const ids = con ? con.fns : null;
  const asks = (ids ? topRisk(reading, 400).filter((i) => universe.fns[i].constellation === con!.id) : topRisk(reading, 3)).slice(0, 3);

  return (
    <>
      <div className={styles.lead}>
        <h2>
          {lens === "authorship" ? (
            <>Git sees an author for all {int(total)} functions. It cannot see who still understands them.</>
          ) : con ? (
            <>
              {pct(share)} of {con.name} is understood by someone.
            </>
          ) : (
            <>{pct(share)} of this code is understood by someone.</>
          )}
        </h2>
        {con && <p>{con.purpose}.</p>}
      </div>
      <Section title="Distribution" aside={plural(total, "function")}>
        <Histogram fns={ids} />
      </Section>
      <Section title={asks.length === 3 ? "Three stars worth asking about" : "Worth asking about"}>
        {asks.length ? (
          asks.map((i) => <StarRow key={i} fn={i} note={`${universe.constellations[universe.fns[i].constellation].name}, ${universe.fns[i].callers.length} callers, ${universe.fns[i].changes} changes`} />)
        ) : (
          <p className={styles.quiet}>Everything here is lit. Nothing to ask today.</p>
        )}
      </Section>
      {!con && <AgentSession />}
    </>
  );
}

function Histogram({ fns }: { fns: number[] | null }) {
  const reading = useStore((s) => s.reading)!;
  const [hover, setHover] = useState<number | null>(null);
  const bins = new Array<number>(20).fill(0);
  const each = (i: number) => reading.alive[i] && bins[Math.min(19, Math.floor(reading.light[i] * 20))]++;
  if (fns) fns.forEach(each);
  else for (let i = 0; i < reading.light.length; i++) each(i);
  const max = Math.max(...bins, 1);
  return (
    <figure className={styles.hist}>
      <div onPointerLeave={() => setHover(null)}>
        {bins.map((b, i) => (
          <span key={i} onPointerEnter={() => setHover(i)} data-dim={hover !== null && hover !== i}>
            <i style={{ height: `${Math.max(b ? 2 : 0, (b / max) * 100)}%`, background: rampCss("understanding", (i + 0.5) / 20) }} />
          </span>
        ))}
      </div>
      <figcaption>
        {hover === null ? (
          <>
            <span>Dark</span>
            <span>Lit</span>
          </>
        ) : (
          <span className="num">
            {plural(bins[hover], "function")} at {hover * 5} to {hover * 5 + 5}%
          </span>
        )}
      </figcaption>
    </figure>
  );
}

/** A recorded agent session: twelve functions arrive, and nobody has read them. */
function AgentSession() {
  const universe = useStore((s) => s.universe)!;
  const born = useStore((s) => s.agentBorn);
  const [running, setRunning] = useState(false);
  const log = useRef<HTMLOListElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const fns = universe.fns.filter((f) => f.agent);
  const s = useStore.getState();

  useEffect(() => {
    if (!running) return;
    if (born >= fns.length) {
      setRunning(false);
      useStore.getState().set({ announce: `${fns.length} new functions, none of them understood.` });
      return;
    }
    const t = setTimeout(() => useStore.getState().setAgentBorn(born + 1), born === 0 ? 1500 : 520 + (born % 3) * 180);
    return () => clearTimeout(t);
  }, [running, born, fns.length]);

  useEffect(() => {
    log.current?.scrollTo({ top: 9999, behavior: "smooth" });
    if (born === fns.length) end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [born, fns.length]);

  const start = () => {
    s.setDay(0);
    s.setLens("understanding");
    s.setAgentBorn(0);
    s.fly({ kind: "star", fn: fns[5].id, close: true });
    setRunning(true);
  };
  const done = born >= fns.length;

  return (
    <Section title={born === 0 && !running ? "Watch an agent work" : "Add split tender to payments"} aside={born ? `${born} of ${fns.length}` : undefined}>
      {born === 0 && !running ? (
        <p className={styles.quiet}>Replay a recorded session that adds a feature to Payments. Each function it writes arrives dark.</p>
      ) : (
        <ol ref={log} className={styles.log}>
          {fns.slice(0, born).map((f) => (
            <li key={f.id}>
              <button onClick={() => s.select(f.id)}>
                <b>+{f.loc}</b> <span className="mono">{f.name}</span>
              </button>
            </li>
          ))}
          {running && <li className={styles.writing}>Writing</li>}
        </ol>
      )}
      {done && <p className={styles.after}>{int(fns.reduce((a, f) => a + f.loc, 0))} lines arrived. 0 humans understand them.</p>}
      <div className={styles.row} ref={end}>
        <button className="btn" onClick={start} disabled={running}>
          {done ? "Replay" : running ? "Agent is writing" : "Replay session"}
        </button>
        {done && (
          <button className="btn bare" onClick={() => (s.setAgentBorn(0), s.fly({ kind: "home" }))}>
            Undo
          </button>
        )}
      </div>
    </Section>
  );
}
