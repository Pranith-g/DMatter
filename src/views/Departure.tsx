"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { firstName, int, pct, plural } from "@/lib/format";
import { useStore } from "@/lib/store";
import { LIT } from "@/lib/types";
import { RightPanel } from "@/ui/Inspector";
import { Bar, Panel, Section, StarRow } from "@/ui/Panel";
import styles from "./views.module.css";

export function Departure() {
  const universe = useStore((s) => s.universe);
  const engine = useStore((s) => s.engine);
  const reading = useStore((s) => s.reading);
  const gone = useStore((s) => s.gone);
  const stats = useStore((s) => s.stats);
  const [person, setPerson] = useState(0);
  const s = useStore.getState();

  /* the world as it is, with everyone here */
  const here = useMemo(() => (engine ? engine.read(0, new Float32Array(engine.p).fill(1), s.agentBorn) : null), [engine, s.agentBorn]);

  /* functions each person alone can explain */
  const sole = useMemo(() => {
    if (!universe || !engine || !here) return [];
    const out = universe.people.map(() => 0);
    for (const f of universe.fns) {
      if (here.humans[f.id] !== 1) continue;
      for (const p of universe.people) if (engine.score(f.id, p.id, 0) >= LIT) out[p.id]++;
    }
    return out;
  }, [universe, engine, here]);

  useEffect(() => () => useStore.getState().set({ announce: "" }), []);

  if (!universe || !engine || !reading || !here) return null;
  const p = universe.people[person];
  const amount = gone[person] ?? 0;
  const others = universe.people.filter((x) => x.id !== person && gone[x.id] > 0);

  const pick = (id: number) => {
    setPerson(id);
  };

  const hit = universe.constellations
    .map((c) => {
      let was = 0;
      c.fns.forEach((i) => here.alive[i] && here.light[i] >= LIT && was++);
      return { c, was: was / stats[c.id].total, now: stats[c.id].share, total: stats[c.id].total, out: stats[c.id].total - stats[c.id].lit };
    })
    .sort((a, b) => b.was - b.now - (a.was - a.now));
  const lost = here.lit - reading.lit;
  const worst = hit.filter((h) => h.was > 0.4 && h.now < 0.12)[0];

  const orphans = amount + others.length > 0.02 ? universe.fns.filter((f) => here.alive[f.id] && here.humans[f.id] > 0 && reading.humans[f.id] === 0) : [];
  const keep = Float32Array.from(gone, (g) => 1 - g);
  const handover = orphans
    .slice()
    .sort((a, b) => reading.risk[b.id] - reading.risk[a.id])
    .slice(0, 5)
    .map((f) => ({ f, next: engine.witnesses(f.id, 0, keep)[0] }));

  return (
    <>
      {worst && (
        <div className={styles.alert} role="alert">
          <strong>0 humans understand {pct(worst.out / worst.total)} of {worst.c.name}</strong>
          <span>
            {int(worst.out)} of {int(worst.total)} functions. Today it is {pct(1 - worst.was)}.
          </span>
        </div>
      )}
      <Panel side="left" wide label="Departure">
        <div className={styles.lead}>
          <h2>What if {firstName(p.name)} leaves?</h2>
          <p>Drag to take their knowledge out of the system. Nothing is saved, and nobody is notified.</p>
          <div className={styles.slider}>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(amount * 100)}
              aria-label={`Knowledge that leaves with ${p.name}`}
              aria-valuetext={`${Math.round(amount * 100)} percent gone`}
              style={{ "--fill": `${amount * 100}%` } as CSSProperties}
              onChange={(e) => s.setGone(person, Number(e.target.value) / 100)}
            />
            <div>
              <span>Here</span>
              <span>Gone</span>
            </div>
          </div>
          <div className={styles.row}>
            <button className="btn primary" onClick={() => s.setGone(person, amount > 0.5 ? 0 : 1)}>
              {amount > 0.5 ? `Bring ${firstName(p.name)} back` : `Remove ${firstName(p.name)}`}
            </button>
            {others.length > 0 && (
              <button className="btn bare" onClick={() => s.clearGone()}>
                Bring everyone back
              </button>
            )}
          </div>
        </div>
        <Section title="Who else" aside="only they can explain">
          <ul className={styles.roster} role="radiogroup" aria-label="Person">
            {universe.people.map((x) => (
              <li key={x.id}>
                <button role="radio" aria-checked={x.id === person} data-gone={gone[x.id] > 0.5} onClick={() => pick(x.id)}>
                  <i>{x.initials}</i>
                  <span>
                    {x.name}
                    <small>{gone[x.id] > 0.02 ? `${pct(gone[x.id])} gone` : x.role}</small>
                  </span>
                  <b className="num">{int(sole[x.id])}</b>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </Panel>

      <RightPanel secondary>
        <div className={styles.lead}>
          <h2>
            {lost > 0 ? (
              <>
                {plural(lost, "function")} would lose {lost === 1 ? "its" : "their"} last explainer.
              </>
            ) : (
              <>Nobody has left yet.</>
            )}
          </h2>
          <p>
            {lost > 0
              ? `Lit code falls from ${pct(here.lit / here.total)} to ${pct(reading.lit / reading.total)}.`
              : `${firstName(p.name)} is the only person who can explain ${plural(sole[person], "function")}. Drag the slider to see what that means.`}
          </p>
        </div>
        {lost > 0 && (
          <>
            <Section title="Where it lands" aside="lit, before and after">
              <ul className={styles.impact}>
                {hit
                  .filter((h) => h.was - h.now > 0.004)
                  .slice(0, 6)
                  .map((h) => (
                    <li key={h.c.id}>
                      <button onClick={() => s.setFocus(useStore.getState().focus === h.c.id ? null : h.c.id)}>
                        <span>{h.c.name}</span>
                        <Bar value={h.now} ghost={h.was} color="var(--lit)" />
                        <b className="num">
                          {pct(h.was)} <i>to</i> {pct(h.now)}
                        </b>
                      </button>
                    </li>
                  ))}
              </ul>
            </Section>
            <Section title="Hand these over first" aside="nearest person">
              {handover.map(({ f, next }) => (
                <StarRow
                  key={f.id}
                  fn={f.id}
                  note={universe.files[f.file].path}
                  right={next ? `${firstName(universe.people[next.person].name)} ${pct(next.score)}` : "nobody"}
                />
              ))}
            </Section>
          </>
        )}
      </RightPanel>
    </>
  );
}
