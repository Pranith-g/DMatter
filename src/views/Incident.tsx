"use client";

import { useEffect, useRef, useState } from "react";
import { firstName, pct, plural } from "@/lib/format";
import { useStore } from "@/lib/store";
import { SAMPLE_TRACE } from "@/lib/trace";
import { DARK } from "@/lib/types";
import { RightPanel } from "@/ui/Inspector";
import { Glint, Panel, Section } from "@/ui/Panel";
import styles from "./views.module.css";

export function Incident() {
  const universe = useStore((s) => s.universe);
  const engine = useStore((s) => s.engine);
  const reading = useStore((s) => s.reading);
  const frames = useStore((s) => s.frames);
  const frame = useStore((s) => s.frame);
  const day = useStore((s) => s.day);
  const [text, setText] = useState("");
  const [miss, setMiss] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const s = useStore.getState();

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      useStore.getState().clearTrace();
    },
    [],
  );

  if (!universe || !engine || !reading) return null;

  /* walk from the outermost call down to the throw */
  const trace = (input: string) => {
    clearTimeout(timer.current);
    const n = s.openTrace(input);
    setMiss(n === 0);
    if (!n) return;
    const list = useStore.getState().frames;
    const order = list.map((f, i) => [f, i] as const).filter(([f]) => f.fn !== null).map(([, i]) => i).reverse();
    if (useStore.getState().reduced) {
      s.setFrame(order[order.length - 1]);
      return;
    }
    s.fly({ kind: "home" });
    const step = (k: number) => {
      useStore.getState().setFrame(order[k]);
      if (k + 1 < order.length) timer.current = setTimeout(() => step(k + 1), 1500);
    };
    timer.current = setTimeout(() => step(0), 1300);
  };

  const matched = frames.filter((f) => f.fn !== null);
  const throwAt = frames.find((f) => f.fn !== null);
  const darkest = throwAt?.fn != null ? reading.light[throwAt.fn] : 1;
  const keep = new Float32Array(engine.p).fill(1);
  const help = throwAt?.fn != null ? engine.witnesses(throwAt.fn, day, keep)[0] : undefined;

  return (
    <>
      <Panel side="left" wide label="Incident">
        {matched.length === 0 ? (
          <div className={styles.lead}>
            <h2>Where did it break, and who knows that code?</h2>
            <p>Paste a stack trace. The frames are matched here, in this browser.</p>
            <textarea
              className={styles.paste}
              rows={11}
              spellCheck={false}
              value={text}
              aria-label="Stack trace"
              placeholder={"TypeError: …\n    at functionName (path/file.ts:10:5)\n\nJavaScript, TypeScript and Python traces"}
              onChange={(e) => {
                setText(e.target.value);
                setMiss(false);
              }}
            />
            {miss && (
              <p className={styles.problem} role="alert">
                No frame in that trace matches a function in {universe.repo}. Check that it comes from this repository.
              </p>
            )}
            <div className={styles.row}>
              <button className="btn primary" disabled={!text.trim()} onClick={() => trace(text)}>
                Trace it
              </button>
              <button
                className="btn bare"
                onClick={() => {
                  setText(SAMPLE_TRACE);
                  trace(SAMPLE_TRACE);
                }}
              >
                Use the sample trace
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className={styles.lead}>
              <h2>{darkest < DARK ? "It broke in the dark." : darkest < 0.5 ? "It broke in fading code." : "It broke in code someone knows."}</h2>
              <p>{text.split("\n")[0].trim()}</p>
              <div className={styles.row}>
                <button
                  className="btn"
                  onClick={() => {
                    clearTimeout(timer.current);
                    s.clearTrace();
                  }}
                >
                  New trace
                </button>
              </div>
            </div>
            <Section title="Path" aside={`${matched.length} of ${plural(frames.length, "frame")} placed`}>
              <ol className={styles.frames}>
                {frames.map((f, i) => (
                  <li key={i} data-off={f.fn === null}>
                    <button
                      disabled={f.fn === null}
                      aria-current={i === frame}
                      onClick={() => {
                        clearTimeout(timer.current);
                        s.setFrame(i);
                      }}
                    >
                      {f.fn !== null ? <Glint light={reading.light[f.fn]} size={9} /> : <i className={styles.offdot} />}
                      <span>
                        <span className="mono">{f.name}</span>
                        <small>
                          {f.fn !== null ? `${universe.files[universe.fns[f.fn].file].path}:${f.line}` : "outside the repository"}
                        </small>
                      </span>
                      {f.fn !== null && <b className="num">{pct(reading.light[f.fn])}</b>}
                    </button>
                  </li>
                ))}
              </ol>
            </Section>
            <Section title="Who to call">
              <p className={styles.quiet}>
                {help && help.score >= 0.5
                  ? `${universe.people[help.person].name} understands this best, at ${pct(help.score)}.`
                  : help
                    ? `Nobody understands it. ${universe.people[help.person].name} comes closest, at ${pct(help.score)}, so the tour is faster than asking ${firstName(universe.people[help.person].name)}.`
                    : "Nobody has any evidence of reading it. Take the tour."}
              </p>
            </Section>
          </>
        )}
      </Panel>
      <RightPanel secondary>
        <div className={styles.lead}>
          <h2>From a trace to someone who understands it.</h2>
        </div>
        <Section>
          <ol className={styles.how}>
            <li>The camera follows the call path to the star that threw.</li>
            <li>A 90-second tour walks the code that matters.</li>
            <li>You explain it back, and the star lights up for the next person.</li>
          </ol>
        </Section>
      </RightPanel>
    </>
  );
}
