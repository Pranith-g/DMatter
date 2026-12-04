"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { LabelLayer, Reticle } from "@/galaxy/Labels";
import { useStore } from "@/lib/store";
import type { Universe, View } from "@/lib/types";
import { Arrival } from "./Arrival";
import { Help } from "./Help";
import { Palette } from "./Palette";
import { StageTools } from "./StageTools";
import { TimeRail } from "./TimeRail";
import { TopBar, VIEWS } from "./TopBar";
import styles from "./shell.module.css";

const Galaxy = dynamic(() => import("@/galaxy/Galaxy"), { ssr: false });

const viewOf = (path: string): View => (VIEWS.find((v) => v.href === path)?.id ?? "observe") as View;

function useInsets(view: View) {
  const setInsets = useStore((s) => s.setInsets);
  const sheetOpen = useStore((s) => s.sheetOpen);
  useEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w <= 860) {
        setInsets({ l: 0, r: 0, t: 48, b: sheetOpen ? Math.round(h * 0.56) : view === "signals" ? Math.round(h * 0.62) : 64 + 52 + 148 });
      } else if (view === "signals") {
        setInsets({ l: 0, r: 0, t: 52, b: Math.round(h * 0.62) + 92 });
      } else {
        const left = view === "observe" ? (w <= 1180 ? 0 : 264) : w <= 1180 ? 300 : 392;
        setInsets({ l: left, r: w <= 1180 ? 320 : 356, t: 52, b: 92 });
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [view, sheetOpen, setInsets]);
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const view = viewOf(path);
  const phase = useStore((s) => s.phase);
  const announce = useStore((s) => s.announce);
  const setView = useStore((s) => s.setView);

  useEffect(() => setView(view), [view, setView]);
  useInsets(view);

  /* data */
  useEffect(() => {
    let gone = false;
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => useStore.getState().set({ reduced: q.matches });
    sync();
    q.addEventListener("change", sync);
    fetch("/api/universe")
      .then((r) => {
        if (!r.ok) throw new Error(`The index answered ${r.status}.`);
        return r.json() as Promise<Universe>;
      })
      .then((u) => {
        if (gone) return;
        const s = useStore.getState();
        s.load(u);
        const params = new URLSearchParams(location.search);
        const seen = sessionStorage.getItem("dm-arrived") || q.matches || location.pathname !== "/" || params.has("skip");
        s.setPhase(seen ? "ready" : "authored");
      })
      .catch((e: Error) => !gone && useStore.getState().fail(e.message));
    return () => {
      gone = true;
      q.removeEventListener("change", sync);
    };
  }, []);

  /* keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const el = e.target as HTMLElement;
      const typing = el.matches("textarea, select, input:not([type=range], [type=radio], [type=checkbox])");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        s.set({ palette: !s.palette });
        return;
      }
      if (e.key === "Escape") {
        if (s.palette || s.help) s.set({ palette: false, help: false });
        else if (s.catalogOpen) s.set({ catalogOpen: false });
        else if (s.session) s.set({ session: null });
        else if (s.selected !== null) s.select(null);
        else if (s.focus !== null) s.setFocus(null);
        else s.fly({ kind: "home" });
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || s.phase !== "ready") return;
      const n = Number(e.key);
      if (n >= 1 && n <= VIEWS.length) router.push(VIEWS[n - 1].href);
      else if (e.key === "/") {
        e.preventDefault();
        s.set({ palette: true });
      } else if (e.key === "?") s.set({ help: true });
      else if (e.key === "+" || e.key === "=") s.fly({ kind: "zoom", by: 0.75 });
      else if (e.key === "-") s.fly({ kind: "zoom", by: 1.33 });
      else if (e.key === "g") s.set({ callGraph: !s.callGraph });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const ready = phase === "ready";
  return (
    <div className={styles.shell} data-phase={phase} data-view={view}>
      <div className={styles.stage}>
        <Galaxy />
      </div>
      <LabelLayer />
      <Reticle />
      <div className={styles.chrome} inert={!ready}>
        <TopBar view={view} />
        <main className={styles.main}>{children}</main>
        <StageTools />
        <TimeRail />
      </div>
      <Arrival />
      {ready && <Palette />}
      {ready && <Help />}
      <div className="sr" role="status" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}
