"use client";

import { useMemo, useState } from "react";
import { topRisk } from "@/lib/engine";
import { useStore } from "@/lib/store";
import { RightPanel } from "@/ui/Inspector";
import { Bar, Glint, Panel, Section, StarRow } from "@/ui/Panel";
import styles from "./views.module.css";

type Key = "risk" | "dark" | "churn" | "central";

export function Risk() {
  const universe = useStore((s) => s.universe);
  const reading = useStore((s) => s.reading);
  const selected = useStore((s) => s.selected);
  const [key, setKey] = useState<Key>("risk");
  const [limit, setLimit] = useState(40);
  const s = useStore.getState();

  const rows = useMemo(() => {
    if (!universe || !reading) return [];
    const pool = topRisk(reading, 300);
    const by: Record<Key, (i: number) => number> = {
      risk: (i) => reading.risk[i],
      dark: (i) => 1 - reading.light[i],
      churn: (i) => universe.fns[i].churn,
      central: (i) => universe.fns[i].centrality,
    };
    return pool.sort((a, b) => by[key](b) - by[key](a));
  }, [universe, reading, key]);

  if (!universe || !reading) return null;
  const top = topRisk(reading, 3);
  const heads: [Key, string][] = [
    ["risk", "Risk"],
    ["dark", "Dark"],
    ["churn", "Change"],
    ["central", "Central"],
  ];

  return (
    <>
      <Panel side="left" wide label="Risk queue">
        <div className={styles.lead}>
          <h2>Dark, busy and load-bearing.</h2>
          <p>Risk is darkness multiplied by change and by centrality. A function has to be all three to rank.</p>
        </div>
        <table className={styles.queue}>
          <thead>
            <tr>
              <th scope="col">Function</th>
              {heads.map(([k, label]) => (
                <th key={k} scope="col" aria-sort={key === k ? "descending" : "none"}>
                  <button onClick={() => setKey(k)}>{label}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((i) => {
              const f = universe.fns[i];
              return (
                <tr
                  key={i}
                  aria-selected={selected === i}
                  onClick={() => s.select(i)}
                  onPointerEnter={() => s.hover(i)}
                  onPointerLeave={() => s.hover(null)}
                >
                  <th scope="row">
                    <button>
                      <Glint light={reading.light[i]} size={7} />
                      <span>
                        <span className="mono">{f.name}</span>
                        <small>{universe.constellations[f.constellation].name}</small>
                      </span>
                    </button>
                  </th>
                  <td className="num">
                    <b>{Math.round(reading.risk[i] * 100)}</b>
                  </td>
                  {[1 - reading.light[i], f.churn, f.centrality].map((v, k) => (
                    <td key={k} title={`${Math.round(v * 100)}`}>
                      <Bar value={v} color="var(--ink-2)" />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {limit < rows.length && (
          <button className={`btn bare ${styles.more}`} onClick={() => setLimit(limit + 60)}>
            Show {Math.min(60, rows.length - limit)} more
          </button>
        )}
      </Panel>
      <RightPanel secondary>
        <div className={styles.lead}>
          <h2>Only three are worth a question today.</h2>
          <p>Asking about everything teaches people to stop answering. These three carry the most unlit weight.</p>
        </div>
        <Section>
          {top.map((i) => (
            <StarRow key={i} fn={i} note={`${universe.constellations[universe.fns[i].constellation].name}, ${universe.fns[i].callers.length} callers`} right={Math.round(reading.risk[i] * 100)} />
          ))}
        </Section>
        <Section title="Where the weight is">
          <ByConstellation />
        </Section>
      </RightPanel>
    </>
  );
}

function ByConstellation() {
  const universe = useStore((s) => s.universe)!;
  const stats = useStore((s) => s.stats);
  const rows = universe.constellations
    .map((c) => ({ c, risk: stats[c.id].risk }))
    .sort((a, b) => b.risk - a.risk)
    .slice(0, 9);
  return (
    <ul className={styles.weights}>
      {rows.map(({ c, risk }) => (
        <li key={c.id}>
          <span>{c.name}</span>
          <Bar value={risk / rows[0].risk} color="var(--ember)" />
          <b className="num">{risk.toFixed(1)}</b>
        </li>
      ))}
    </ul>
  );
}
