import { create } from "zustand";
import type { CheckInput, CheckReport, Grade, Verdict } from "./check";

/** Pull request checks, as the server keeps them. The interface only ever reads them through the API. */

export interface CheckSummary {
  id: string;
  repo: string | null;
  number: number | null;
  title: string;
  author: string;
  reviewers: string[];
  demo: boolean;
  updatedAt: string;
  verdict: Verdict;
  headline: string;
  asks: number;
  done: number;
  agent: boolean;
  link: string;
}

export interface CheckView {
  id: string;
  input: CheckInput;
  report: CheckReport;
  markdown: string;
  links: { review: string; api: string };
  persistence: "file" | "memory";
  github: "configured" | "not-configured";
  posted?: { state: string; description: string; at: string; error?: string };
}

interface ReviewState {
  list: CheckSummary[] | null;
  current: CheckView | null;
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  open: (id: string | null) => Promise<void>;
  create: (input: Partial<CheckInput>) => Promise<CheckView>;
  explain: (id: string, fn: number, handle: string, answer: string) => Promise<{ grade: Grade; view: CheckView }>;
  reset: () => Promise<void>;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `The server answered ${res.status}.`);
  return data;
}

let token = 0;

export const useReview = create<ReviewState>((set, get) => ({
  list: null,
  current: null,
  loading: false,
  error: null,

  load: async () => {
    try {
      const { checks } = await call<{ checks: CheckSummary[] }>("/api/check");
      set({ list: checks, error: null });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  open: async (id) => {
    const mine = ++token;
    if (id === null) {
      set({ current: null, loading: false });
      return;
    }
    set({ loading: true, error: null });
    try {
      const v = await call<CheckView>(`/api/check/${encodeURIComponent(id)}`);
      if (mine === token) set({ current: v, loading: false });
    } catch (e) {
      if (mine === token) set({ error: (e as Error).message, loading: false, current: null });
    }
  },

  create: async (input) => {
    const v = await call<CheckView>("/api/check", { method: "POST", body: JSON.stringify(input) });
    set({ current: v });
    void get().load();
    return v;
  },

  explain: async (id, fn, handle, answer) => {
    const r = await call<{ grade: Grade; view: CheckView }>(`/api/check/${encodeURIComponent(id)}/explain`, {
      method: "POST",
      body: JSON.stringify({ fn, handle, answer }),
    });
    if (get().current?.id === id) set({ current: r.view });
    void get().load();
    return r;
  },

  reset: async () => {
    const { checks } = await call<{ checks: CheckSummary[] }>("/api/check/demo", { method: "DELETE" });
    set({ list: checks });
    const id = get().current?.id;
    if (id) await get().open(id);
  },
}));
