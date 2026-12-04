/**
 * The pull request check: which functions a diff touches, how dark and load-bearing they are, whether
 * anyone on the pull request has context, and what must be explained back before merge.
 * Pure and isomorphic: the same code runs in the browser, on the server and in CI.
 */
export { runCheck, priorOf, personOf, resolveFile, SCHEMA } from "./analyze";
export type { CheckInput, CheckReport, CheckFile, Party, Prior, TouchedFn, Verdict } from "./analyze";
export { parseDiff, oldSideLines } from "./diff";
export type { DiffFile, Hunk, Change, FileStatus } from "./diff";
export { detectAgents } from "./provenance";
export type { Commit, AgentSignal, Provenance } from "./provenance";
export { DEFAULT_POLICY, parsePolicy, globToRegExp, ignored } from "./policy";
export type { Policy } from "./policy";
export { askFor, grade, needed, MIN_ANSWER } from "./grade";
export type { Grade } from "./grade";
export { toMarkdown, COMMENT_MARKER } from "./markdown";

/** The commit status a repository makes required in branch protection. */
export const STATUS_CONTEXT = "dark-matter/understanding";
