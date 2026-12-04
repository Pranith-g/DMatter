"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import { DARK } from "@/lib/types";
import { rampCss } from "@/lib/ramps";
import { bridge } from "./bridge";
import { RISK_BOX, type Sim } from "./sim";
import styles from "./labels.module.css";

interface Item {
  id: string;
  kind: "con" | "star" | "axis";
  fn?: number;
  pos?: [number, number, number];
  lift: number;
  priority: number;
  title: string;
  value?: string;
  color?: string;
  onClick?: () => void;
  onHover?: (on: boolean) => void;
  strong?: boolean;
  /** only worth reading from this close */
  within?: number;
}

const registry = new Map<string, { el: HTMLElement; item: Item; w: number; h: number }>();

function useItems(): Item[] {
  const universe = useStore((s) => s.universe);
  const reading = useStore((s) => s.reading);
  const stats = useStore((s) => s.stats);
  const view = useStore((s) => s.view);
  const focus = useStore((s) => s.focus);
  const hoverCon = useStore((s) => s.hoverCon);
  const selected = useStore((s) => s.selected);
  const hovered = useStore((s) => s.hovered);
  const frames = useStore((s) => s.frames);
  const marked = useStore((s) => s.marked);
  const lens = useStore((s) => s.lens);
  const phase = useStore((s) => s.phase);

  return useMemo(() => {
    if (!universe || !reading || phase !== "ready") return [];
    const items: Item[] = [];
    const star = (fn: number, priority: number, strong = false) => {
      if (!reading.alive[fn] || items.some((i) => i.fn === fn)) return;
      const f = universe.fns[fn];
      items.push({
        id: `s${fn}`,
        kind: "star",
        fn,
        lift: 0,
        priority,
        title: f.name,
        value: strong ? `${Math.round(reading.light[fn] * 100)}%` : undefined,
        color: rampCss("understanding", Math.max(0.12, reading.light[fn])),
        strong,
        onClick: () => useStore.getState().select(fn),
      });
    };

    if (selected !== null) star(selected, 100, true);
    if (hovered !== null && hovered !== selected) star(hovered, 90, true);
    frames.forEach((f) => f.fn !== null && star(f.fn, 80));
    marked.forEach((fn, i) => star(fn, 85 - i * 0.1, true));
    if (selected !== null) {
      const f = universe.fns[selected];
      [...f.calls.map((c) => [c, 1] as const), ...f.callers.slice(0, 6).map((c) => [c, 0] as const)].forEach(([c]) => star(c, 20 + universe.fns[c].centrality));
    }
    if (focus !== null && view !== "risk") {
      universe.constellations[focus].fns
        .slice()
        .sort((a, b) => universe.fns[b].centrality + reading.risk[b] - universe.fns[a].centrality - reading.risk[a])
        .slice(0, 9)
        .forEach((fn, i) => star(fn, 40 - i));
    }

    if (selected === null && view === "observe") {
      universe.fns.forEach((f) => {
        if (!f.agent || !reading.alive[f.id]) return;
        star(f.id, 35);
        const item = items[items.length - 1];
        if (item?.fn === f.id) item.within = 70;
      });
    }

    if (view === "risk") {
      const { x, y, z } = RISK_BOX;
      const axis = (id: string, pos: [number, number, number], title: string, value?: string) =>
        items.push({ id, kind: "axis", pos, lift: 0, priority: 60, title, value });
      axis("ax0", [-x * 0.8, -y - 8, z + 6], "Understood");
      axis("ax1", [x * 0.62, -y - 8, z + 6], "Dark");
      axis("ay0", [x, y + 4, -z], "Everything calls it");
      axis("ay1", [x + 4, -y + 14, -z - 2], "Rarely called");
      axis("az0", [x + 10, -y - 8, -z * 0.66], "Stable");
      axis("az1", [x + 10, -y - 8, z * 0.62], "Changes weekly");
      useStore
        .getState()
        .wells.slice(0, 5)
        .forEach((w, i) => star(w.fn, 50 - i));
    } else if ((frames.length === 0 && marked.length === 0) || selected === null) {
      universe.constellations.forEach((c) => {
        const st = stats[c.id];
        if (!st || (focus !== null && focus !== c.id)) return;
        if (selected !== null && focus === null) return;
        items.push({
          id: `c${c.id}`,
          kind: "con",
          pos: c.center,
          lift: view === "signals" ? 9 : Math.min(13, 4 + c.radius * 0.3),
          priority: c.id === hoverCon ? 95 : 10 + c.fns.length / 100,
          title: c.name,
          value: lens === "understanding" && view !== "signals" ? `${Math.round(st.share * 100)}%` : undefined,
          color: rampCss("understanding", Math.max(0.1, st.mean)),
          strong: st.mean < DARK * 2,
          onClick: () => useStore.getState().setFocus(focus === c.id ? null : c.id),
          onHover: (on) => useStore.getState().setHoverCon(on ? c.id : null),
        });
      });
    }
    return items;
  }, [universe, reading, stats, view, focus, hoverCon, selected, hovered, frames, marked, lens, phase]);
}

/** DOM half: real text, real buttons. */
export function LabelLayer() {
  const items = useItems();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bridge.labels = ref.current;
  }, []);
  return (
    <div ref={ref} className={styles.layer} aria-hidden="true">
      {items.map((it) => (
        <div
          key={it.id}
          ref={(el) => {
            if (el) registry.set(it.id, { el, item: it, w: el.offsetWidth, h: el.offsetHeight });
            else registry.delete(it.id);
          }}
          className={`${styles.label} ${styles[it.kind]} ${it.strong ? styles.strong : ""}`}
          onClick={it.onClick}
          onPointerEnter={() => it.onHover?.(true)}
          onPointerLeave={() => it.onHover?.(false)}
        >
          {it.kind !== "axis" && <i style={{ background: it.color }} />}
          <span>{it.title}</span>
          {it.value && <b>{it.value}</b>}
        </div>
      ))}
    </div>
  );
}

const v = new THREE.Vector3();

/** Render-loop half: projects, then keeps the highest-priority labels that do not collide. */
export function LabelDriver({ sim }: { sim: Sim }) {
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const shown = useRef(new Map<string, number>());

  useFrame((_, dt) => {
    const { insets, view, selected } = useStore.getState();
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const list = [...registry.values()].sort((a, b) => b.item.priority - a.item.priority);
    for (const { el, item, w, h } of list) {
      if (item.fn !== undefined) sim.positionOf(item.fn, v);
      else v.set(item.pos![0], item.pos![1] + item.lift, item.pos![2]);
      const far = item.within !== undefined && v.distanceTo(camera.position) > item.within;
      v.project(camera);
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      const dx = item.kind === "star" ? (item.fn === selected ? 32 : 12) : -w / 2;
      const dy = item.kind === "star" ? -h / 2 : -h;
      const X = x + dx;
      const Y = y + dy;
      const pad = item.kind === "con" ? 3 : 1;
      let ok =
        !far &&
        v.z < 1 &&
        X > insets.l + 8 &&
        X + w < size.width - insets.r - 8 &&
        Y > insets.t + (view === "departure" ? 92 : 2) &&
        Y + h < size.height - insets.b - 4;
      if (item.kind === "axis") ok = ok && sim.morph > 0.7;
      if (item.kind === "con" && view === "risk") ok = false;
      if (ok) {
        for (const q of placed) {
          if (X < q.x1 + pad && X + w > q.x0 - pad && Y < q.y1 + pad && Y + h > q.y0 - pad) {
            ok = item.fn !== undefined && item.fn === selected;
            if (!ok) break;
          }
        }
      }
      const prev = shown.current.get(item.id) ?? 0;
      const next = prev + ((ok ? 1 : 0) - prev) * (1 - Math.exp(-dt * 11));
      shown.current.set(item.id, next);
      if (ok) placed.push({ x0: X, y0: Y, x1: X + w, y1: Y + h });
      el.style.transform = `translate3d(${X.toFixed(1)}px, ${Y.toFixed(1)}px, 0)`;
      el.style.opacity = next < 0.02 ? "0" : next.toFixed(2);
      el.style.pointerEvents = ok && item.kind !== "axis" ? "auto" : "none";
    }

    const r = bridge.reticle;
    if (r) {
      if (selected === null) r.style.opacity = "0";
      else {
        sim.positionOf(selected, v).project(camera);
        const on = v.z < 1;
        r.style.opacity = on ? "1" : "0";
        r.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px, 0)`;
      }
    }
  });
  return null;
}

export function Reticle() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bridge.reticle = ref.current;
  }, []);
  return (
    <div ref={ref} className={styles.reticle} aria-hidden="true">
      <svg width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor">
        <path d="M28 2v9M28 45v9M2 28h9M45 28h9" />
        <circle cx="28" cy="28" r="17" opacity=".45" />
      </svg>
    </div>
  );
}
