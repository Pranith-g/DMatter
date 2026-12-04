"use client";

import { useEffect, useRef } from "react";
import { useStore } from "@/lib/store";
import { rampCss } from "@/lib/ramps";

/** The same repository, top-down, on a 2D canvas. Used when WebGL is missing or lost. */
export function FlatMap({ lost }: { lost?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = ref.current!;
    const ctx = el.getContext("2d")!;
    let raf = 0;
    const project = () => {
      const { insets } = useStore.getState();
      const w = el.clientWidth;
      const h = el.clientHeight;
      const cx = insets.l + (w - insets.l - insets.r) / 2;
      const cy = insets.t + (h - insets.t - insets.b) / 2;
      const k = Math.min(w - insets.l - insets.r, h - insets.t - insets.b) / 250;
      return { cx, cy, k };
    };
    const draw = () => {
      const { universe, reading, selected, hovered, focus, lens } = useStore.getState();
      const dpr = Math.min(2, window.devicePixelRatio);
      el.width = el.clientWidth * dpr;
      el.height = el.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#040507";
      ctx.fillRect(0, 0, el.clientWidth, el.clientHeight);
      if (!universe || !reading) return;
      const { cx, cy, k } = project();
      for (const f of universe.fns) {
        if (!reading.alive[f.id]) continue;
        const value = lens === "provenance" ? f.ai : lens === "churn" ? f.churn : reading.light[f.id];
        ctx.globalAlpha = focus === null || f.constellation === focus ? 1 : 0.18;
        ctx.fillStyle = rampCss(lens, value);
        ctx.beginPath();
        ctx.arc(cx + f.pos[0] * k, cy + f.pos[2] * k, 0.9 + f.centrality ** 3 * 2.4, 0, Math.PI * 2);
        ctx.fill();
        if (f.id === selected || f.id === hovered) {
          ctx.strokeStyle = "#f3efe7";
          ctx.beginPath();
          ctx.arc(cx + f.pos[0] * k, cy + f.pos[2] * k, 9, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };
    const queue = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };
    const nearest = (e: PointerEvent) => {
      const { universe, reading } = useStore.getState();
      if (!universe || !reading) return null;
      const r = el.getBoundingClientRect();
      const { cx, cy, k } = project();
      let best: number | null = null;
      let bd = 14;
      for (const f of universe.fns) {
        if (!reading.alive[f.id]) continue;
        const d = Math.hypot(cx + f.pos[0] * k - (e.clientX - r.left), cy + f.pos[2] * k - (e.clientY - r.top));
        if (d < bd) {
          bd = d;
          best = f.id;
        }
      }
      return best;
    };
    const move = (e: PointerEvent) => useStore.getState().hover(nearest(e));
    const click = (e: PointerEvent) => useStore.getState().select(nearest(e), false);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", click);
    const un = useStore.subscribe(queue);
    window.addEventListener("resize", queue);
    queue();
    return () => {
      un();
      window.removeEventListener("resize", queue);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", click);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <canvas ref={ref} style={{ width: "100%", height: "100%", display: "block" }} aria-hidden="true" />
      <p className="flat-note" role="status">
        {lost ? "The graphics context was lost, so this is the flat map. Reload to restore the galaxy." : "This browser has no WebGL 2, so this is the flat map. Everything else works the same."}
      </p>
    </>
  );
}
