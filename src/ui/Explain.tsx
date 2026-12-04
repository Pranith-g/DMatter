"use client";

import { useEffect, useRef, useState } from "react";
import { askFor, grade, MIN_ANSWER, needed } from "@/lib/check";
import { firstName, pct } from "@/lib/format";
import { useReview } from "@/lib/review";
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

/**
 * Twenty seconds, one question, graded against the concepts that matter. Inside a pull request check
 * the server grades it and records the evidence, so the gate and the galaxy agree.
 */
export function Explain({ fn }: { fn: Fn }) {
  const ask = askFor(fn);
  const { question, rubric } = ask;
  const universe = useStore((s) => s.universe)!;
  const reading = useStore((s) => s.reading)!;
  const check = useStore((s) => s.session?.check);
  const person = check?.person ?? ME;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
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

  const submit = async () => {
    if (busy) return;
    rec.current?.stop();
    let g = grade(answer, ask);
    if (check) {
      setBusy(true);
      setProblem(null);
      try {
        g = (await useReview.getState().explain(check.id, fn.id, check.handle, answer)).grade;
      } catch (e) {
        setProblem((e as Error).message);
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setResult(g.hits);
    if (g.passed) {
      setBefore(reading.light[fn.id]);
      s.fly({ kind: "star", fn: fn.id, close: true });
      setTimeout(() => s.explain(fn.id, person, g.score), s.reduced ? 0 : 650);
    }
  };

  const hits = result?.filter(Boolean).length ?? 0;
  const passed = hits >= needed(ask) && answer.trim().length >= MIN_ANSWER;
  const back = check ? "Back to the pull request" : "Back to the star";
  const leave = () => {
    s.set({ session: null });
    // inside a pull request, back means the gate, not the star
    if (check) s.select(null, false);
  };

  return (
    <Panel
      side="right"
      label={`Explain ${fn.name}`}
      footer={
        result ? (
          passed ? (
            <button className="btn primary" onClick={leave}>
              {back}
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
          <button className="btn primary" disabled={answer.trim().length < MIN_ANSWER || busy} onClick={submit}>
            {busy ? "Checking" : "Check my explanation"}
          </button>
        )
      }
    >
      <header className={styles.top}>
        <button className="icon-btn" aria-label={back} onClick={leave}>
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
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && answer.trim().length >= MIN_ANSWER) void submit();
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
          {problem && (
            <p className={styles.notyet} role="alert">
              {problem}
            </p>
          )}
          {!result && (
            <p className={styles.private}>
              {micError
                ? "The microphone was not available. Typing works just as well."
                : check
                  ? `Answering as ${universe.people[person].name}. Your Dark Matter server grades the answer and keeps only the result. Speaking uses your browser's speech service, which may process audio remotely.`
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
          <small>
            Credited to {firstName(universe.people[person].name)}.{" "}
            {check ? "The pull request counts it at once." : "It will fade unless someone returns to it."}
          </small>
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
      {result && !passed && (
        <p className={styles.notyet}>
          Not yet. {needed(ask) === rubric.length ? "Every idea needs" : `${needed(ask) === 2 ? "Two" : needed(ask)} of the ${rubric.length} ideas need`} to be there before this counts as understood.
        </p>
      )}
    </Panel>
  );
}
