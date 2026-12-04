"use client";

import { useEffect, useState } from "react";
import { int, pct } from "@/lib/format";
import { useStore } from "@/lib/store";
import styles from "./arrival.module.css";

/**
 * The argument of the product, made once: git says everything is known; evidence disagrees.
 * Any key, click or wheel goes straight in.
 */
export function Arrival() {
  const phase = useStore((s) => s.phase);
  const error = useStore((s) => s.error);
  const reading = useStore((s) => s.reading);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (phase === "authored") {
      const t = setTimeout(() => useStore.getState().setPhase("draining"), 4200);
      return () => clearTimeout(t);
    }
    if (phase === "draining") {
      const t = setTimeout(() => setLeaving(true), 5600);
      return () => clearTimeout(t);
    }
  }, [phase]);

  useEffect(() => {
    if (!leaving) return;
    sessionStorage.setItem("dm-arrived", "1");
    const t = setTimeout(() => useStore.getState().setPhase("ready"), 500);
    return () => clearTimeout(t);
  }, [leaving]);

  useEffect(() => {
    if (phase !== "authored" && phase !== "draining") return;
    const skip = () => setLeaving(true);
    const onKey = (e: KeyboardEvent) => e.key !== "Tab" && skip();
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", skip, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", skip);
    };
  }, [phase]);

  if (phase === "ready") return null;

  return (
    <div className={styles.arrival} data-leaving={leaving} onPointerDown={() => (phase === "authored" || phase === "draining") && setLeaving(true)}>
      {phase === "loading" && <p className={styles.loading}>Opening kestrel/platform</p>}
      {phase === "error" && (
        <div className={styles.error}>
          <h1>The index did not load.</h1>
          <p>{error} Check that the local server is running, then try again.</p>
          <button className="btn primary" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      )}
      {reading && (phase === "authored" || phase === "draining") && (
        <>
          <div className={styles.title} key={phase}>
            {phase === "authored" ? (
              <h1>
                <span>Git says every one of these</span>
                <span>{int(reading.total)} functions has an author.</span>
              </h1>
            ) : (
              <h1>
                <span>Evidence says someone still</span>
                <span>understands {pct(reading.lit / reading.total)} of them.</span>
              </h1>
            )}
          </div>
          <button className={styles.skip}>Enter now</button>
        </>
      )}
    </div>
  );
}
