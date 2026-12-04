"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BAND } from "@/lib/ramps";
import { int, longDate, pct, shortDate } from "@/lib/format";
import { useStore } from "@/lib/store";
import { HISTORY_END, HISTORY_START } from "@/lib/types";
import { Icon } from "./Icon";
import styles from "./timerail.module.css";

const SPAN = HISTORY_END - HISTORY_START;
const W = 1000;
const H = 52;
const xOf = (day: number) => ((day - HISTORY_START) / SPAN) * W;

/** The repository's light curve, and the control that moves through it. */
export function TimeRail() {
  const history = useStore((s) => s.history);
  const day = useStore((s) => s.day);
  const playing = useStore((s) => s.playing);
  const reading = useStore((s) => s.reading);
  const view = useStore((s) => s.view);
  const track = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const s = useStore.getState();
  // these views describe the present; scrubbing them would mix two questions
  const fixed = view === "departure" || view === "incident" || view === "review";

  const paths = useMemo(() => {
    if (history.length < 2) return null;
    const line = (f: (h: (typeof history)[number]) => number) => history.map((h) => `${xOf(h.day).toFixed(1)},${(H - f(h) * H).toFixed(2)}`);
    const lit = line((h) => h.lit / h.total);
    const upper = line((h) => (h.lit + h.fading) / h.total);
    return {
      lit: `M0,${H} L${lit.join(" L")} L${W},${H} Z`,
      litEdge: `M${lit.join(" L")}`,
      fading: `M${upper.join(" L")} L${[...lit].reverse().join(" L")} Z`,
    };
  }, [history]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (t: number) => {
      const st = useStore.getState();
      const next = st.day + ((t - last) / 1000) * 24;
      last = t;
      if (next >= HISTORY_END) {
        st.setDay(HISTORY_END);
        st.setPlaying(false);
        return;
      }
      st.setDay(next);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const dayAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const d = HISTORY_START + ((clientX - r.left) / r.width) * SPAN;
    const c = Math.max(HISTORY_START, Math.min(HISTORY_END, d));
    return Math.abs(c) < 2.5 ? 0 : Math.round(c);
  };

  const at = hover !== null ? history.reduce((a, b) => (Math.abs(b.day - hover) < Math.abs(a.day - hover) ? b : a), history[0]) : null;
  const pos = ((day - HISTORY_START) / SPAN) * 100;

  return (
    <footer className={styles.rail} data-fixed={fixed}>
      <button
        className={`icon-btn ${styles.play}`}
        aria-label={playing ? "Pause" : "Play through time"}
        disabled={fixed}
        onClick={() => {
          if (!playing && day >= HISTORY_END - 1) s.setDay(HISTORY_START);
          s.setPlaying(!playing);
        }}
      >
        <Icon name={playing ? "pause" : "play"} />
      </button>

      <div className={styles.now}>
        <strong>{longDate(day)}</strong>
        <span>
          {day > 0.5 ? "Forecast, if nobody reads a thing" : day < -0.5 ? "As it was" : "Today"}
          {day !== 0 && !fixed && (
            <button
              onClick={() => {
                s.setPlaying(false);
                s.setDay(0);
              }}
            >
              Return to today
            </button>
          )}
        </span>
      </div>

      <div
        ref={track}
        className={styles.track}
        role="slider"
        tabIndex={fixed ? -1 : 0}
        aria-label="Time"
        aria-disabled={fixed}
        aria-valuemin={HISTORY_START}
        aria-valuemax={HISTORY_END}
        aria-valuenow={Math.round(day)}
        aria-valuetext={`${longDate(day)}, ${reading ? pct(reading.lit / reading.total) : ""} lit`}
        onKeyDown={(e) => {
          if (fixed) return;
          const d = { ArrowLeft: -3, ArrowRight: 3, PageDown: -30, PageUp: 30 }[e.key];
          if (d) s.setDay(Math.max(HISTORY_START, Math.min(HISTORY_END, Math.round(day + d))));
          else if (e.key === "Home") s.setDay(HISTORY_START);
          else if (e.key === "End") s.setDay(HISTORY_END);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (fixed) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          s.setPlaying(false);
          s.setDay(dayAt(e.clientX));
        }}
        onPointerMove={(e) => {
          if (fixed) return;
          setHover(dayAt(e.clientX));
          if (e.buttons) s.setDay(dayAt(e.clientX));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id="past">
              <rect x="0" y="0" width={xOf(0)} height={H} />
            </clipPath>
            <clipPath id="future">
              <rect x={xOf(0) + 2} y="0" width={W - xOf(0)} height={H} />
            </clipPath>
          </defs>
          {paths &&
            (["past", "future"] as const).map((k) => (
              <g key={k} clipPath={`url(#${k})`} opacity={k === "future" ? 0.5 : 1}>
                <rect width={W} height={H} fill={BAND.dark} opacity=".2" />
                <path d={paths.fading} fill={BAND.fading} opacity=".3" />
                <path d={paths.lit} fill={BAND.lit} opacity=".26" />
                <path d={paths.litEdge} fill="none" stroke={BAND.lit} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
        </svg>
        <i className={styles.today} style={{ left: `${(-HISTORY_START / SPAN) * 100}%` }} />
        <i className={styles.head} style={{ left: `${pos}%` }} />
        {at && (
          <div className={styles.tip} style={{ left: `${Math.max(9, Math.min(91, ((at.day - HISTORY_START) / SPAN) * 100))}%` }}>
            <strong>{shortDate(at.day)}</strong>
            <span>
              <i style={{ background: BAND.lit }} />
              {int(at.lit)} lit
            </span>
            <span>
              <i style={{ background: BAND.fading }} />
              {int(at.fading)} fading
            </span>
            <span>
              <i style={{ background: BAND.dark }} />
              {int(at.dark)} dark
            </span>
          </div>
        )}
        <div className={styles.ticks} aria-hidden="true">
          {[-180, -120, -60, 0, 60].map((d) => (
            <span key={d} style={{ left: `${((d - HISTORY_START) / SPAN) * 100}%` }}>
              {d === 0 ? "Today" : shortDate(d)}
            </span>
          ))}
        </div>
      </div>

      {reading && (
        <dl className={styles.sum}>
          {(["lit", "fading", "dark"] as const).map((b) => (
            <div key={b}>
              <dt>
                <i style={{ background: BAND[b] }} />
                {b}
              </dt>
              <dd>{int(reading[b])}</dd>
            </div>
          ))}
        </dl>
      )}
    </footer>
  );
}
