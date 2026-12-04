"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { pct } from "@/lib/format";
import { useStore } from "@/lib/store";
import { Glint } from "./Panel";
import { VIEWS } from "./TopBar";
import styles from "./palette.module.css";

interface Hit {
  key: string;
  label: string;
  sub: string;
  light?: number;
  mono?: boolean;
  run: () => void;
}

/** Subsequence match that rewards starts, camel humps and runs. */
function score(q: string, text: string): number {
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at === 0) return 100 - t.length * 0.1;
  if (at > 0) return 70 - at * 0.5 - t.length * 0.05;
  let i = 0;
  let s = 0;
  let last = -2;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] === q[i]) {
      s += last === j - 1 ? 4 : text[j] !== t[j] ? 3 : 1;
      last = j;
      i++;
    }
  }
  return i === q.length ? s : -1;
}

export function Palette() {
  const open = useStore((s) => s.palette);
  return open ? <Body /> : null;
}

function Body() {
  const router = useRouter();
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const stats = useStore((s) => s.stats);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const s = useStore.getState();
  const close = () => s.set({ palette: false });

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const hits = useMemo<Hit[]>(() => {
    const query = q.trim().toLowerCase();
    const star = (id: number): Hit => {
      const f = universe.fns[id];
      return {
        key: `f${id}`,
        label: f.name,
        sub: universe.files[f.file].path,
        light: reading.light[id],
        mono: true,
        run: () => {
          if (s.view === "signals") router.push("/");
          s.select(id, true, true);
        },
      };
    };
    const cons = universe.constellations.map<Hit>((c) => ({
      key: `c${c.id}`,
      label: c.name,
      sub: `${c.fns.length} functions, ${pct(stats[c.id].share)} lit`,
      light: stats[c.id].mean,
      run: () => {
        if (s.view !== "observe") router.push("/");
        setTimeout(() => s.setFocus(c.id), 60);
      },
    }));
    const views = VIEWS.map<Hit>((v, i) => ({ key: v.id, label: v.label, sub: `View ${i + 1}`, run: () => router.push(v.href) }));
    if (!query) {
      const risky = Array.from(reading.risk.keys())
        .filter((i) => reading.alive[i] && reading.light[i] < 0.5)
        .sort((a, b) => reading.risk[b] - reading.risk[a])
        .slice(0, 5)
        .map(star);
      return [...risky, ...views];
    }
    const scored: [number, Hit][] = [];
    for (const f of universe.fns) {
      if (!reading.alive[f.id]) continue;
      const sc = Math.max(score(query, f.name), score(query, universe.files[f.file].path) - 25);
      if (sc > 4) scored.push([sc + f.centrality * 3, star(f.id)]);
    }
    for (const h of [...cons, ...views]) {
      const sc = score(query, h.label);
      if (sc > 4) scored.push([sc + 12, h]);
    }
    return scored
      .sort((a, b) => b[0] - a[0])
      .slice(0, 40)
      .map((x) => x[1]);
  }, [q, universe, reading, stats, router, s]);

  useEffect(() => setAt(0), [q]);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const go = (h: Hit) => {
    close();
    h.run();
  };

  return (
    <dialog ref={dialog} className={styles.palette} onClose={close} onClick={(e) => e.target === e.currentTarget && close()} aria-label="Find">
      <input
        autoFocus
        value={q}
        placeholder="Function, file, constellation or view"
        onChange={(e) => setQ(e.target.value)}
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={hits[at] ? `p-${hits[at].key}` : undefined}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setAt((a) => Math.min(hits.length - 1, a + 1));
          else if (e.key === "ArrowUp") setAt((a) => Math.max(0, a - 1));
          else if (e.key === "Enter" && hits[at]) go(hits[at]);
          else return;
          e.preventDefault();
        }}
      />
      {!q && <p className={styles.group}>Darkest right now</p>}
      <ul ref={list} id="palette-list" role="listbox">
        {hits.map((h, i) => (
          <li key={h.key} id={`p-${h.key}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => go(h)}>
            {h.light !== undefined ? <Glint light={h.light} /> : <i className={styles.noglint} />}
            <span className={h.mono ? "mono" : ""}>{h.label}</span>
            <small>{h.sub}</small>
          </li>
        ))}
      </ul>
      {hits.length === 0 && <p className={styles.none}>Nothing in this repository matches “{q}”.</p>}
    </dialog>
  );
}
