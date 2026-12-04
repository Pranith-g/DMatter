"use client";

import { useEffect, useRef, useState } from "react";
import { sourceOf } from "@/lib/data/sources";
import { firstName, pct } from "@/lib/format";
import { ME, useStore } from "@/lib/store";
import type { Fn } from "@/lib/types";
import { Icon } from "./Icon";
import { Panel } from "./Panel";
import styles from "./session.module.css";

interface Recognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

/** Twenty seconds, one question, graded against the concepts that matter. */
export function Explain({ fn }: { fn: Fn }) {
  const { question, rubric } = sourceOf(fn.source);
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const [answer, setAnswer] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [result, setResult] = useState<boolean[] | null>(null);
  const [before, setBefore] = useState(0);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const s = useStore.getState();

  const Speech =
    typeof window !== "undefined"
      ? ((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition)
      : undefined;

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    return () => rec.current?.stop();
  }, []);

  useEffect(() => {
    if (left === null || left <= 0 || result) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left, result]);

  const begin = () => left === null && setLeft(20);

  const listen = () => {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const r = new (Speech as new () => Recognition)();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
    const base = answer ? `${answer.trim()} ` : "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setAnswer(base + t);
    };
    r.onend = () => setListening(false);
    r.onerror = () => {
      setListening(false);
      setMicError(true);
    };
    rec.current = r;
    setMicError(false);
    setListening(true);
    begin();
    r.start();
  };

  const submit = () => {
    rec.current?.stop();
    const text = answer.toLowerCase();
    const hits = rubric.map((r) => r.any.some((k) => text.includes(k)));
    setResult(hits);
    const n = hits.filter(Boolean).length;
    if (n >= 2) {
      setBefore(reading.light[fn.id]);
      s.fly({ kind: "star", fn: fn.id, close: true });
      setTimeout(() => s.explain(fn.id, ME, n / rubric.length), s.reduced ? 0 : 650);
    }
  };

  const hits = result?.filter(Boolean).length ?? 0;
  const passed = hits >= 2;

  return (
    <Panel
      side="right"
      label={`Explain ${fn.name}`}
      footer={
        result ? (
          passed ? (
            <button className="btn primary" onClick={() => s.set({ session: null })}>
              Back to the star
            </button>
          ) : (
            <>
              <button className="btn primary" onClick={() => setResult(null)}>
                Try again
              </button>
              <button className="btn" onClick={() => s.set({ session: { mode: "tour", fn: fn.id } })}>
                Retake the tour
              </button>
            </>
          )
        ) : (
          <button className="btn primary" disabled={answer.trim().length < 12} onClick={submit}>
            Check my explanation
          </button>
        )
      }
    >
      <header className={styles.top}>
        <button className="icon-btn" aria-label="Back to the star" onClick={() => s.set({ session: null })}>
          <Icon name="back" />
        </button>
        <div>
          <h2 className="mono">{fn.name}</h2>
          <p className="mono">{universe.files[fn.file].path}</p>
        </div>
      </header>

      {!result || !passed ? (
        <div className={styles.ask}>
          <h3>{question}</h3>
          <div className={styles.answer} data-live={left !== null && left > 0 && !result}>
            <textarea
              ref={box}
              rows={6}
              value={answer}
              disabled={!!result}
              aria-label="Your explanation"
              placeholder="In your own words, as you would tell a colleague"
              onChange={(e) => {
                begin();
                setAnswer(e.target.value);
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && answer.trim().length >= 12) submit();
              }}
            />
            <div>
              {!!Speech && (
                <button className="btn bare" onClick={listen} aria-pressed={listening} disabled={!!result}>
                  <Icon name="mic" size={14} />
                  {listening ? "Stop" : "Speak"}
                </button>
              )}
              <span className="num">{left === null ? "About 20 seconds" : left > 0 ? `${left}s` : "Take the time you need"}</span>
            </div>
          </div>
          {!result && (
            <p className={styles.private}>
              {micError
                ? "The microphone was not available. Typing works just as well."
                : "Typed answers stay on this machine. Speaking uses your browser's speech service, which may process audio remotely."}
            </p>
          )}
        </div>
      ) : (
        <div className={styles.lit}>
          <p>{hits === rubric.length ? "The star is lit." : "Mostly there. The star is lit."}</p>
          <strong className="num">
            {pct(before)} <i>to</i> {pct(reading.light[fn.id])}
          </strong>
          <small>Credited to {firstName(universe.people[ME].name)}. It will fade unless someone returns to it.</small>
        </div>
      )}

      {result && (
        <ul className={styles.rubric}>
          {rubric.map((r, i) => (
            <li key={r.concept} data-hit={result[i]}>
              <Icon name={result[i] ? "check" : "miss"} size={14} />
              {r.concept}
              <small>{result[i] ? "covered" : "not mentioned"}</small>
            </li>
          ))}
        </ul>
      )}
      {result && !passed && <p className={styles.notyet}>Not yet. Two of the three ideas need to be there before this counts as understood.</p>}
    </Panel>
  );
}
