import type { Fn, Universe } from "./types";

export interface TraceFrame {
  raw: string;
  name: string;
  path: string;
  line: number | null;
  /** resolved star, or null when the frame is outside the repository */
  fn: number | null;
}

/** Understands V8 ("at fn (path:line:col)") and Python ('File "path", line n, in fn') frames. */
export function parseTrace(text: string, u: Universe): TraceFrame[] {
  const frames: TraceFrame[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const raw = rawLine.trim();
    let name = "";
    let path = "";
    let line: number | null = null;

    const v8 = /^at\s+(?:async\s+)?(?:new\s+)?([\w$.<>]+)\s+\(?(.+?):(\d+)(?::\d+)?\)?$/.exec(raw);
    const anon = /^at\s+(?:async\s+)?(\S+?):(\d+)(?::\d+)?$/.exec(raw);
    const py = /^File "(.+?)", line (\d+), in (\w+)/.exec(raw);
    if (v8) {
      name = v8[1].split(".").pop()!;
      path = v8[2];
      line = Number(v8[3]);
    } else if (py) {
      path = py[1];
      line = Number(py[2]);
      name = py[3];
    } else if (anon) {
      path = anon[1];
      line = Number(anon[2]);
    } else continue;

    path = path.replace(/\\/g, "/");
    const byName = name ? u.fns.filter((f) => f.name === name) : [];
    let hit: Fn | undefined = byName.find((f) => path.endsWith(u.files[f.file].path)) ?? byName[0];
    if (!hit && line !== null) {
      const file = u.files.find((f) => path.endsWith(f.path));
      hit = file?.fns.map((i) => u.fns[i]).find((f) => line! >= f.line && line! < f.line + f.loc);
    }
    frames.push({ raw, name: name || (hit?.name ?? "anonymous"), path, line, fn: hit ? hit.id : null });
  }
  return frames;
}

export const SAMPLE_TRACE = `UnhandledSettlementError: ledger drift 412.07 exceeds tolerance for batch bt_9f21
    at reconcileLedgerDrift (services/reconciliation/drift.ts:88:13)
    at async settleBatch (services/payments/settle.ts:138:5)
    at async runSettlementWindow (services/ledger/window.ts:61:7)
    at async dispatchJob (services/kernel/scheduler.ts:126:5)
    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)`;
