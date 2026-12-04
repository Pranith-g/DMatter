"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import type { View } from "@/lib/types";
import { Icon, Mark } from "./Icon";
import styles from "./topbar.module.css";

export const VIEWS: { id: View; href: string; label: string }[] = [
  { id: "observe", href: "/", label: "Observe" },
  { id: "risk", href: "/risk", label: "Risk" },
  { id: "departure", href: "/departure", label: "Departure" },
  { id: "incident", href: "/incident", label: "Incident" },
  { id: "review", href: "/review", label: "Review" },
  { id: "signals", href: "/signals", label: "Signals" },
];

export function TopBar({ view }: { view: View }) {
  const universe = useStore((s) => s.universe);
  const focus = useStore((s) => s.focus);
  const selected = useStore((s) => s.selected);
  const s = useStore.getState();

  const fn = selected !== null ? universe?.fns[selected] : null;
  const con = fn ? universe!.constellations[fn.constellation] : focus !== null ? universe?.constellations[focus] : null;

  return (
    <header className={styles.bar}>
      <div className={styles.brand}>
        <button className={`icon-btn ${styles.menu}`} aria-label="Constellations" onClick={() => s.set({ catalogOpen: !s.catalogOpen })} hidden={view !== "observe"}>
          <Icon name="menu" />
        </button>
        <Link href="/" className={styles.mark}>
          <Mark />
          <span>Dark Matter</span>
        </Link>
        <nav className={styles.crumbs} aria-label="Position">
          <button onClick={() => (s.select(null, false), s.setFocus(null))}>{universe?.repo ?? "kestrel/platform"}</button>
          {con && (
            <>
              <i>/</i>
              <button onClick={() => (s.select(null, false), s.setFocus(con.id))}>{con.name}</button>
            </>
          )}
          {!con && universe?.demo && <em title="A synthetic repository. Scores are computed live, the code and people are invented.">demo data</em>}
        </nav>
      </div>

      <nav className={styles.views} aria-label="Views">
        {VIEWS.map((v) => (
          <Link key={v.id} href={v.href} aria-current={v.id === view ? "page" : undefined}>
            {v.label}
          </Link>
        ))}
      </nav>

      <div className={styles.tools}>
        <button className={styles.search} onClick={() => s.set({ palette: true })}>
          <Icon name="search" size={14} />
          <span>Find a star</span>
          <kbd>Ctrl K</kbd>
        </button>
        <button className="icon-btn" aria-label="Help and settings" onClick={() => s.set({ help: true })}>
          <Icon name="sliders" />
        </button>
      </div>
    </header>
  );
}
