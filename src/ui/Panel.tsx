"use client";

import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { Icon } from "./Icon";
import shell from "./shell.module.css";
import styles from "./panel.module.css";

/** A wall of the observatory. On phones it becomes a sheet that can be pulled up. */
export function Panel({
  side,
  wide,
  label,
  catalog,
  secondary,
  children,
  footer,
}: {
  side: "left" | "right";
  wide?: boolean;
  label: string;
  catalog?: boolean;
  /** on phones, hide this panel unless a star is selected */
  secondary?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const open = useStore((s) => s.sheetOpen);
  const catalogOpen = useStore((s) => s.catalogOpen);
  const selected = useStore((s) => s.selected);
  return (
    <aside
      aria-label={label}
      className={[side === "left" ? shell.left : shell.right, wide ? shell.wide : "", catalog ? shell.catalog : ""].join(" ")}
      data-open={catalog ? catalogOpen : undefined}
      data-sheet={open && !catalog ? "open" : "peek"}
      data-covered={side === "left" && selected !== null}
      data-secondary={!!secondary && selected === null}
    >
      {!catalog && (
        <button
          className={styles.grip}
          aria-label={open ? "Collapse panel" : "Expand panel"}
          onClick={() => useStore.getState().set({ sheetOpen: !open })}
        >
          <i />
        </button>
      )}
      <div className={shell.scroll}>{children}</div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </aside>
  );
}

export function Section({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.section}>
      {title && (
        <header className={styles.head}>
          <h3>{title}</h3>
          {aside && <span>{aside}</span>}
        </header>
      )}
      {children}
    </section>
  );
}

/** A row that leads to a star. Used everywhere a function is listed. */
export function StarRow({ fn, note, right }: { fn: number; note?: ReactNode; right?: ReactNode }) {
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const selected = useStore((s) => s.selected);
  const f = universe.fns[fn];
  const s = useStore.getState();
  return (
    <button
      className={styles.star}
      aria-current={selected === fn}
      onClick={() => s.select(fn)}
      onPointerEnter={() => s.hover(fn)}
      onPointerLeave={() => s.hover(null)}
      onFocus={() => s.hover(fn)}
      onBlur={() => s.hover(null)}
    >
      <Glint light={reading.light[fn]} />
      <span className={styles.starText}>
        <span className="mono">{f.name}</span>
        <small>{note ?? universe.files[f.file].path}</small>
      </span>
      {right !== undefined ? <span className={styles.starRight}>{right}</span> : <Icon name="chevron" size={12} />}
    </button>
  );
}

import { rampCss } from "@/lib/ramps";

/** The star itself, at text size. Dark ones are a rim around nothing. */
export function Glint({ light, size = 8 }: { light: number; size?: number }) {
  const dark = light < 0.15;
  return (
    <i
      className={styles.glint}
      style={{
        width: size,
        height: size,
        background: dark ? "transparent" : rampCss("understanding", light),
        borderColor: dark ? "var(--ember)" : "transparent",
      }}
    />
  );
}

export function Bar({ value, color = "var(--ink)", ghost }: { value: number; color?: string; ghost?: number }) {
  return (
    <span className={styles.bar}>
      {ghost !== undefined && <i className={styles.ghost} style={{ transform: `scaleX(${ghost})` }} />}
      <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, value))})`, background: color }} />
    </span>
  );
}
