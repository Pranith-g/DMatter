"use client";

import { useEffect, useMemo, useRef } from "react";
import { sourceOf } from "@/lib/data/sources";
import { makeRng } from "@/lib/rng";
import type { Fn } from "@/lib/types";
import styles from "./code.module.css";

const TOKEN =
  /(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b(export|async|function|const|let|for|of|if|return|throw|new|await|try|catch|finally|void|continue)\b|\b(\d[\d_]*n?)\b|([A-Za-z_$][\w$]*)(?=\()/g;

function paint(line: string) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    if (m.index! > last) out.push(line.slice(last, m.index));
    const cls = m[1] ? styles.c : m[2] ? styles.s : m[3] ? styles.k : m[4] ? styles.n : styles.f;
    out.push(
      <span key={m.index} className={cls}>
        {m[0]}
      </span>,
    );
    last = m.index! + m[0].length;
  }
  out.push(line.slice(last));
  return out;
}

export const codeLines = (fn: Fn) => sourceOf(fn.source).code(fn.name, fn.entity).split("\n");

/** Which lines an agent wrote: contiguous spans, stable per function. */
function agentLines(fn: Fn, count: number): boolean[] {
  const target = Math.round(fn.ai * count);
  const out = new Array<boolean>(count).fill(false);
  if (!target) return out;
  if (target >= count) return out.fill(true);
  const start = Math.floor(makeRng(fn.id + 3).next() * (count - target + 1));
  return out.fill(true, start, start + target);
}

export function Code({ fn, focus }: { fn: Fn; focus?: [number, number] }) {
  const lines = useMemo(() => codeLines(fn), [fn]);
  const agent = useMemo(() => agentLines(fn, lines.length), [fn, lines]);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (!focus || !box.current) return;
    const el = box.current.children[focus[0]] as HTMLElement | undefined;
    if (el) box.current.scrollTo({ top: el.offsetTop - 40, behavior: "smooth" });
  }, [focus]);

  return (
    <figure className={styles.code}>
      <pre ref={box} tabIndex={0} aria-label={`Source of ${fn.name}`}>
        {lines.map((l, i) => (
          <code key={i} data-agent={agent[i]} data-dim={focus ? i < focus[0] || i > focus[1] : false}>
            <i>{fn.line + i}</i>
            <span>{paint(l)}</span>
          </code>
        ))}
      </pre>
      <figcaption>
        {fn.ai > 0 && (
          <span>
            <i data-agent="true" /> Agent
          </span>
        )}
        {fn.ai < 1 && (
          <span>
            <i /> By hand
          </span>
        )}
        {fn.loc > lines.length && <span>{lines.length} of {fn.loc} lines</span>}
      </figcaption>
    </figure>
  );
}
