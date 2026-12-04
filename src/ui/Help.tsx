"use client";

import { useEffect, useRef } from "react";
import { useStore, type Quality } from "@/lib/store";
import { rampGradient } from "@/lib/ramps";
import { Icon } from "./Icon";
import styles from "./help.module.css";

const READINGS: [string, string][] = [
  ["A star", "One function"],
  ["A grain of dust", "One line of that function"],
  ["Colour", "Understanding, on a cooling curve"],
  ["Size", "How much of the system calls it"],
  ["Gas", "Understanding summed over a region"],
  ["Bent light", "Risk gathered in a region nobody understands"],
];
const KEYS: [string, string][] = [
  ["Ctrl K", "Find anything"],
  ["1 to 6", "Switch view"],
  ["G", "Show every call"],
  ["+ and -", "Approach and retreat"],
  ["Esc", "Step back out"],
];

export function Help() {
  const open = useStore((s) => s.help);
  const quality = useStore((s) => s.quality);
  const reduced = useStore((s) => s.reduced);
  const ref = useRef<HTMLDialogElement>(null);
  const s = useStore.getState();
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  const close = () => s.set({ help: false });

  return (
    <dialog ref={ref} className={styles.help} onClose={close} onClick={(e) => e.target === e.currentTarget && close()} aria-labelledby="help-title">
      <header>
        <h2 id="help-title">How to read the galaxy</h2>
        <button className="icon-btn" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      <div className={styles.cols}>
        <section>
          <dl>
            {READINGS.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className={styles.ramp}>
            <i style={{ background: rampGradient("understanding") }} />
            <p>
              <span>Dark, below 15%</span>
              <span>Fading</span>
              <span>Lit, from 50%</span>
            </p>
          </div>
        </section>
        <section>
          <dl>
            {KEYS.map(([k, v]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <fieldset>
            <legend>Rendering</legend>
            {(["auto", "high", "low"] as Quality[]).map((q) => (
              <label key={q}>
                <input type="radio" name="quality" checked={quality === q} onChange={() => s.set({ quality: q })} />
                {q === "auto" ? "Automatic" : q === "high" ? "Full" : "Light"}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Motion</legend>
            <label>
              <input type="checkbox" checked={!reduced} onChange={(e) => s.set({ reduced: !e.target.checked })} />
              Camera flights and light waves
            </label>
          </fieldset>
        </section>
      </div>
      <p className={styles.note}>kestrel/platform is synthetic demo data. The scores, fading, risk and simulations are computed from its evidence in this browser.</p>
    </dialog>
  );
}
