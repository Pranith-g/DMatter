"use client";

import { LENS_ORDER, rampGradient } from "@/lib/ramps";
import { useStore } from "@/lib/store";
import type { Lens } from "@/lib/types";
import { Icon } from "./Icon";
import styles from "./stagetools.module.css";

const LENS: Record<Lens, { label: string; lo: string; hi: string; says: string }> = {
  understanding: { label: "Understanding", lo: "Dark", hi: "Lit", says: "How well the best-informed person understands it today" },
  authorship: { label: "Authorship", lo: "", hi: "", says: "Every function has an author, so git says everything is known" },
  provenance: { label: "Provenance", lo: "By hand", hi: "By agent", says: "Share of lines written by an agent" },
  churn: { label: "Change", lo: "Stable", hi: "Weekly", says: "How often it changed in the last 90 days" },
};

export function StageTools() {
  const lens = useStore((s) => s.lens);
  const view = useStore((s) => s.view);
  const callGraph = useStore((s) => s.callGraph);
  const focus = useStore((s) => s.focus);
  const selected = useStore((s) => s.selected);
  const touched = useStore((s) => s.touched);
  const insets = useStore((s) => s.insets);
  const sheet = useStore((s) => s.sheetOpen);
  const s = useStore.getState();
  if (view === "signals") return null;

  return (
    <div className={styles.tools} data-sheet={sheet} style={{ left: insets.l, right: insets.r, bottom: insets.b }}>
      {view === "observe" ? (
        <div className={styles.lens}>
          <div className={styles.tabs} role="radiogroup" aria-label="Lens">
            {LENS_ORDER.map((l) => (
              <button key={l} role="radio" aria-checked={l === lens} onClick={() => s.setLens(l)}>
                {LENS[l].label}
              </button>
            ))}
          </div>
          <div className={styles.legend}>
            {LENS[lens].lo && (
              <>
                <span>{LENS[lens].lo}</span>
                <i style={{ background: rampGradient(lens) }} />
                <span>{LENS[lens].hi}</span>
              </>
            )}
            <p>{LENS[lens].says}</p>
          </div>
        </div>
      ) : (
        <span />
      )}

      {!touched && view === "observe" && selected === null && <p className={styles.hint}>Drag to orbit, scroll to approach, click a star</p>}

      <div className={styles.cam}>
        {view !== "risk" && (
          <button className="icon-btn" aria-label="Show every call" title="Call graph (G)" aria-pressed={callGraph} onClick={() => s.set({ callGraph: !callGraph })}>
            <Icon name="graph" />
          </button>
        )}
        <button
          className="icon-btn"
          aria-label="Whole galaxy"
          title="Whole galaxy (Esc)"
          onClick={() => {
            if (selected !== null) s.select(null, false);
            if (focus !== null) s.setFocus(null, false);
            s.fly({ kind: "home" });
          }}
        >
          <Icon name="home" />
        </button>
        <button className="icon-btn" aria-label="Approach" title="Approach (+)" onClick={() => s.fly({ kind: "zoom", by: 0.7 })}>
          <Icon name="plus" />
        </button>
        <button className="icon-btn" aria-label="Retreat" title="Retreat (-)" onClick={() => s.fly({ kind: "zoom", by: 1.4 })}>
          <Icon name="minus" />
        </button>
      </div>
    </div>
  );
}
