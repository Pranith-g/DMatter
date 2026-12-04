"use client";

import { useState } from "react";
import { pct } from "@/lib/format";
import { rampCss } from "@/lib/ramps";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";
import { Glint, Panel } from "./Panel";
import styles from "./catalog.module.css";

type Order = "place" | "dark" | "name";

/** Every constellation, file and function. Also the accessible equivalent of the galaxy. */
export function Catalog() {
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const stats = useStore((s) => s.stats);
  const focus = useStore((s) => s.focus);
  const hoverCon = useStore((s) => s.hoverCon);
  const selected = useStore((s) => s.selected);
  const [order, setOrder] = useState<Order>("dark");
  const [openFile, setOpenFile] = useState<number | null>(null);
  const s = useStore.getState();

  const rows = universe.constellations
    .slice()
    .sort((a, b) => (order === "name" ? a.name.localeCompare(b.name) : order === "dark" ? stats[a.id].share - stats[b.id].share : a.arm - b.arm || a.id - b.id));

  return (
    <Panel side="left" label="Constellations" catalog>
      <header className={styles.head}>
        <h2>Constellations</h2>
        <select value={order} aria-label="Order by" onChange={(e) => setOrder(e.target.value as Order)}>
          <option value="dark">Darkest first</option>
          <option value="place">By position</option>
          <option value="name">By name</option>
        </select>
      </header>
      <ul className={styles.list}>
        {rows.map((c) => {
          const st = stats[c.id];
          const open = focus === c.id;
          return (
            <li key={c.id} data-open={open}>
              <button
                className={styles.con}
                aria-expanded={open}
                data-hot={hoverCon === c.id}
                onClick={() => {
                  setOpenFile(null);
                  if (selected !== null) s.select(null, false);
                  s.setFocus(open ? null : c.id);
                }}
                onPointerEnter={() => s.setHoverCon(c.id)}
                onPointerLeave={() => s.setHoverCon(null)}
              >
                <span>{c.name}</span>
                <Spectrum bins={st.bins} total={st.total} />
                <b className="num">{pct(st.share)}</b>
              </button>
              {open && (
                <ul className={styles.files}>
                  {universe.files
                    .filter((f) => f.constellation === c.id && f.fns.some((i) => reading.alive[i]))
                    .map((f) => {
                      const live = f.fns.filter((i) => reading.alive[i]);
                      const mean = live.reduce((a, i) => a + reading.light[i], 0) / live.length;
                      const on = openFile === f.id;
                      return (
                        <li key={f.id}>
                          <button className={styles.file} aria-expanded={on} onClick={() => setOpenFile(on ? null : f.id)}>
                            <Icon name="chevron" size={10} />
                            <span className="mono">{f.path.split("/")[1]}</span>
                            <Glint light={mean} size={6} />
                          </button>
                          {on && (
                            <ul className={styles.fns}>
                              {live.map((i) => (
                                <li key={i}>
                                  <button
                                    aria-current={selected === i}
                                    onClick={() => s.select(i)}
                                    onPointerEnter={() => s.hover(i)}
                                    onPointerLeave={() => s.hover(null)}
                                  >
                                    <Glint light={reading.light[i]} size={6} />
                                    <span className="mono">{universe.fns[i].name}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** An absorption spectrum: how understanding is spread inside the constellation. */
function Spectrum({ bins, total }: { bins: number[]; total: number }) {
  return (
    <span className={styles.spectrum} aria-hidden="true">
      {bins.map((b, i) => (
        <i key={i} style={{ flexGrow: total ? b / total : 0, background: rampCss("understanding", (i + 0.5) / bins.length) }} />
      ))}
    </span>
  );
}
