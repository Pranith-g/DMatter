"use client";

import { useEffect, useRef, useState } from "react";
import { sourceOf } from "@/lib/data/sources";
import { useStore } from "@/lib/store";
import type { Fn } from "@/lib/types";
import { Code } from "./Code";
import { Icon } from "./Icon";
import { Panel } from "./Panel";
import styles from "./session.module.css";

const TOTAL = 90;

/** Ninety seconds through one function, split by how much there is to read at each stop. */
export function Tour({ fn }: { fn: Fn }) {
  const { tour } = sourceOf(fn.source);
  const universe = useStore((s) => s.universe)!;
  const [stop, setStop] = useState(0);
  const [playing, setPlaying] = useState(!useStore.getState().reduced);
  const [aloud, setAloud] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const s = useStore.getState();

  const weight = tour.map((t) => t.title.length + t.text.length);
  const sum = weight.reduce((a, b) => a + b, 0);
  const seconds = Math.min(22, (TOTAL * weight[stop]) / sum);
  const last = stop === tour.length - 1;

  useEffect(() => {
    if (!playing || aloud) return;
    const t = setTimeout(() => (last ? setPlaying(false) : setStop(stop + 1)), seconds * 1000);
    const a = bar.current?.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: seconds * 1000, fill: "forwards" });
    return () => {
      clearTimeout(t);
      a?.cancel();
    };
  }, [stop, playing, aloud, seconds, last]);

  // only voices installed on this machine, so the code is never sent anywhere
  const localVoice = () => speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith("en"));
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const check = () => setCanSpeak(!!localVoice());
    check();
    speechSynthesis.addEventListener("voiceschanged", check);
    return () => speechSynthesis.removeEventListener("voiceschanged", check);
  }, []);
  useEffect(() => {
    if (!aloud || !playing) return;
    const u = new SpeechSynthesisUtterance(`${tour[stop].title}. ${tour[stop].text}`);
    u.voice = localVoice() ?? null;
    u.onend = () => (last ? setPlaying(false) : setStop(stop + 1));
    speechSynthesis.speak(u);
    return () => {
      u.onend = null;
      speechSynthesis.cancel();
    };
  }, [aloud, playing, stop, last, tour]);

  const go = (i: number) => {
    setStop(Math.max(0, Math.min(tour.length - 1, i)));
  };

  return (
    <Panel
      side="right"
      label={`Tour of ${fn.name}`}
      footer={
        <>
          <button className="btn primary" onClick={() => s.set({ session: { mode: "explain", fn: fn.id, check: useStore.getState().session?.check } })}>
            Explain it back
          </button>
        </>
      }
    >
      <header className={styles.top}>
        <button
          className="icon-btn"
          aria-label={useStore.getState().session?.check ? "Back to the pull request" : "Back to the star"}
          onClick={() => {
            const inCheck = !!useStore.getState().session?.check;
            s.set({ session: null });
            if (inCheck) s.select(null, false);
          }}
        >
          <Icon name="back" />
        </button>
        <div>
          <h2 className="mono">{fn.name}</h2>
          <p className="mono">{universe.files[fn.file].path}</p>
        </div>
      </header>

      <div className={styles.progress} role="group" aria-label="Stops">
        {tour.map((t, i) => (
          <button key={i} aria-label={`Stop ${i + 1}: ${t.title}`} aria-current={i === stop} onClick={() => go(i)}>
            <i ref={i === stop ? bar : undefined} data-state={i < stop ? "done" : i === stop && playing && !aloud ? "run" : i === stop ? "done" : "next"} />
          </button>
        ))}
      </div>

      <div className={styles.stop} key={stop}>
        <h3>{tour[stop].title}</h3>
        <p>{tour[stop].text}</p>
      </div>

      <div className={styles.controls}>
        <button className="icon-btn" aria-label="Previous stop" disabled={stop === 0} onClick={() => go(stop - 1)}>
          <Icon name="back" />
        </button>
        <button
          className="icon-btn"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => {
            if (!playing && last) setStop(0);
            setPlaying(!playing);
          }}
        >
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <button className="icon-btn" aria-label="Next stop" disabled={last} onClick={() => go(stop + 1)}>
          <Icon name="chevron" />
        </button>
        {canSpeak && (
          <button className="btn bare" aria-pressed={aloud} onClick={() => setAloud(!aloud)}>
            <Icon name="sound" size={14} />
            {aloud ? "Stop reading" : "Read aloud"}
          </button>
        )}
      </div>

      <div className={styles.source}>
        <Code fn={fn} focus={tour[stop].lines} />
      </div>
    </Panel>
  );
}
