import { DARK, LIT } from "../types";

/**
 * What a repository asks of a pull request. Lives in `.github/dark-matter.json`; every field is optional.
 */
export interface Policy {
  /**
   * off: no report. comment: report only, never blocks.
   * require: a commit status stays pending until someone on the pull request has context.
   */
  mode: "off" | "comment" | "require";
  /** which diffs the explain-back gate applies to */
  requireFor: "agent-written" | "all";
  /** who can satisfy the gate by having context */
  who: "author" | "reviewers" | "anyone";
  /** understanding below this is dark */
  dark: number;
  /** a person at or above this understanding has context */
  context: number;
  /** "heavily used": centrality rank at or above this ... */
  central: number;
  /** ... or at least this many callers */
  callers: number;
  /** at most this many explain-backs per pull request: ask rarely */
  maxAsks: number;
  /** path globs the check ignores, such as generated code */
  ignore: string[];
}

export const DEFAULT_POLICY: Policy = {
  mode: "require",
  requireFor: "agent-written",
  who: "anyone",
  dark: DARK,
  context: LIT,
  central: 0.7,
  callers: 8,
  maxAsks: 3,
  ignore: ["**/*.lock", "**/package-lock.json", "**/*.min.js", "**/__generated__/**", "**/*.snap"],
};

const one = <T extends string>(v: unknown, options: readonly T[]): T | undefined =>
  typeof v === "string" && (options as readonly string[]).includes(v) ? (v as T) : undefined;

const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined;

/** Reads a policy file. Unknown or invalid fields fall back to the default and are reported. */
export function parsePolicy(input: unknown): { policy: Policy; warnings: string[] } {
  const warnings: string[] = [];
  const policy: Policy = { ...DEFAULT_POLICY, ignore: [...DEFAULT_POLICY.ignore] };
  if (input === undefined || input === null) return { policy, warnings };
  if (typeof input !== "object" || Array.isArray(input)) return { policy, warnings: ["The policy is not an object, so the defaults apply."] };
  const o = input as Record<string, unknown>;
  const take = <K extends keyof Policy>(key: K, value: Policy[K] | undefined, expected: string) => {
    if (!(key in o)) return;
    if (value === undefined) warnings.push(`"${key}" should be ${expected}; using ${JSON.stringify(DEFAULT_POLICY[key])}.`);
    else policy[key] = value;
  };
  take("mode", one(o.mode, ["off", "comment", "require"] as const), '"off", "comment" or "require"');
  take("requireFor", one(o.requireFor, ["agent-written", "all"] as const), '"agent-written" or "all"');
  take("who", one(o.who, ["author", "reviewers", "anyone"] as const), '"author", "reviewers" or "anyone"');
  take("dark", num(o.dark, 0, 1), "a number from 0 to 1");
  take("context", num(o.context, 0, 1), "a number from 0 to 1");
  take("central", num(o.central, 0, 1), "a number from 0 to 1");
  take("callers", num(o.callers, 0, 10000), "a whole number of callers");
  take("maxAsks", num(o.maxAsks, 0, 10), "a number from 0 to 10");
  take(
    "ignore",
    Array.isArray(o.ignore) && o.ignore.every((g) => typeof g === "string") ? (o.ignore as string[]).slice(0, 200) : undefined,
    "a list of path globs",
  );
  const known = new Set(Object.keys(DEFAULT_POLICY));
  for (const k of Object.keys(o)) if (!known.has(k) && k !== "$schema") warnings.push(`"${k}" is not a policy setting and was ignored.`);
  policy.maxAsks = Math.round(policy.maxAsks);
  policy.callers = Math.round(policy.callers);
  return { policy, warnings };
}

/** `**` crosses folders, `*` and `?` stay inside one. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function ignored(path: string, globs: string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(path) || globToRegExp(g).test(path.split("/").pop()!));
}
