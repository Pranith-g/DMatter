/**
 * Source excerpts, guided tours and explain-back questions.
 * Every function in the demo resolves to one of these, so each star can actually be
 * read, toured and explained.
 */

export interface TourStop {
  /** inclusive, zero-based line range in the excerpt */
  lines: [number, number];
  title: string;
  text: string;
}

export interface RubricItem {
  concept: string;
  /** Any stem that counts as evidence the concept was mentioned */
  any: string[];
}

export interface Source {
  code: (fn: string, entity: string) => string;
  tour: TourStop[];
  question: string;
  rubric: RubricItem[];
}

const S: Record<string, Source> = {
  /* ---------- authored hero functions ---------- */
  drift: {
    code: () => `export async function reconcileLedgerDrift(batch: Batch) {
  const posted = await ledger.sum(batch.id);
  const settled = await processor.settled(batch.ref);
  let drift = posted - settled;

  for (const fx of batch.fxLegs) {
    // processor rounds each leg, the ledger rounds the total
    drift -= bankersRound(fx.amount * fx.rate, 2) - fx.posted;
  }

  if (Math.abs(drift) <= tolerance(batch.currency)) {
    return ledger.writeOff(batch.id, drift);
  }
  if (batch.attempt < 3) return requeue(batch, batch.attempt + 1);

  throw new UnhandledSettlementError(batch.id, drift);
}`,
    tour: [
      {
        lines: [0, 3],
        title: "Two sources of truth",
        text: "The ledger says what we posted. The processor says what it settled. Drift is the gap between them, and at this point some gap is expected.",
      },
      {
        lines: [5, 8],
        title: "The part nobody remembers",
        text: "The processor rounds each currency leg on its own. Our ledger rounds only the total. This loop removes that rounding noise, and it assumes banker's rounding on both sides.",
      },
      {
        lines: [10, 12],
        title: "Small drift is forgiven",
        text: "Anything inside the currency's tolerance is written off quietly. A wrong tolerance here hides real losses rather than raising an error.",
      },
      {
        lines: [13, 13],
        title: "Retry, with the same inputs",
        text: "Three attempts, but nothing about the batch changes between them. If the processor file is final, every retry computes the same drift.",
      },
      {
        lines: [15, 15],
        title: "Where your incident comes from",
        text: "This is the throw in the trace. It means the rounding correction was not enough: look for a leg whose rate was refreshed after posting.",
      },
    ],
    question: "Why can a batch fail here three times with exactly the same drift, and what would actually fix it?",
    rubric: [
      { concept: "Retries use unchanged inputs", any: ["same input", "unchanged", "nothing change", "identical", "same data", "does not change", "doesn't change", "same batch", "deterministic"] },
      { concept: "Per-leg versus total rounding", any: ["round", "banker", "per leg", "each leg", "fx leg"] },
      { concept: "A stale or refreshed FX rate", any: ["rate", "refresh", "stale", "exchange"] },
    ],
  },
  idempotency: {
    code: () => `export async function applyIdempotencyWindow(req: Request, run: Run) {
  const key = hash(req.merchant, req.key, req.amount);
  const seen = await window.get(key);

  if (seen?.state === "done") return seen.response;
  if (seen?.state === "running") {
    if (clock.now() - seen.at < LEASE_MS) throw new InFlight(key);
    // lease expired: the first worker is presumed dead
  }

  await window.put(key, { state: "running", at: clock.now() });
  const response = await run(req);
  await window.put(key, { state: "done", response });
  return response;
}`,
    tour: [
      { lines: [1, 2], title: "The key includes the amount", text: "Reusing a key with a different amount is treated as a new request. That is deliberate, and it surprises every client team." },
      { lines: [4, 4], title: "Replay", text: "A finished request returns its stored response. No second charge is made." },
      { lines: [5, 8], title: "The lease", text: "A running request blocks duplicates until its lease expires. After that we presume the first worker is dead, even if it is only slow." },
      { lines: [10, 13], title: "Not atomic", text: "The check and the put are separate calls. Two workers can both pass an expired lease and both run the charge." },
    ],
    question: "Describe the sequence in which a customer gets charged twice despite this function.",
    rubric: [
      { concept: "The lease expires on a slow worker", any: ["lease", "expire", "slow", "timeout", "presumed dead"] },
      { concept: "Check and write are not atomic", any: ["atomic", "race", "both pass", "two workers", "concurrent", "between the"] },
      { concept: "The charge runs twice", any: ["twice", "double", "second charge", "both run", "duplicate"] },
    ],
  },
  settle: {
    code: () => `export async function settleBatch(batch: Batch) {
  const lock = await acquire("settle:" + batch.merchant);
  try {
    const captures = await capturesFor(batch);
    const net = captures.reduce((sum, c) => sum + c.amount - c.fee, 0n);
    await ledger.post(batch.id, net);
    await reconcileLedgerDrift(batch);
    return markSettled(batch, net);
  } finally {
    await lock.release();
  }
}`,
    tour: [
      { lines: [1, 1], title: "One merchant at a time", text: "The lock is per merchant, not per batch, because two batches can share a capture." },
      { lines: [3, 4], title: "Net of fees", text: "Amounts are big integers in minor units. Fees are subtracted before posting, so the ledger never sees gross." },
      { lines: [5, 7], title: "Post, then verify", text: "The ledger is written before drift is checked. If reconciliation throws, the posting stays." },
    ],
    question: "If reconciliation throws, what state is the ledger left in, and why?",
    rubric: [
      { concept: "The ledger was already posted", any: ["posted", "already written", "before", "post first", "stays"] },
      { concept: "The batch is not marked settled", any: ["not settled", "unsettled", "never marked", "not marked", "marksettled"] },
      { concept: "The lock is still released", any: ["lock", "finally", "release"] },
    ],
  },

  /* ---------- templates ---------- */
  validate: {
    code: (f, e) => `export function ${f}(input: unknown): ${e} {
  const parsed = ${e}Schema.safeParse(input);
  if (!parsed.success) {
    throw new InvalidInput("${e}", parsed.error.issues);
  }

  const value = parsed.data;
  if (value.validFrom > value.validTo) {
    throw new InvalidInput("${e}", "inverted range");
  }
  if (RETIRED.has(value.kind) && !value.grandfathered) {
    throw new Retired(value.kind);
  }
  return Object.freeze(value);
}`,
    tour: [
      { lines: [1, 4], title: "Shape first", text: "The schema rejects malformed input before any business rule is considered." },
      { lines: [6, 9], title: "Then meaning", text: "A well-formed value can still be impossible. An inverted date range is caught here." },
      { lines: [10, 13], title: "The grandfather clause", text: "Retired kinds are refused unless the record predates the retirement. The result is frozen so nothing downstream can undo that." },
    ],
    question: "A retired kind passes this check in production. How is that possible?",
    rubric: [
      { concept: "The grandfathered flag", any: ["grandfather", "legacy flag", "exempt"] },
      { concept: "Shape and meaning are separate checks", any: ["schema", "shape", "parse", "safeparse"] },
      { concept: "The result cannot be mutated", any: ["freeze", "frozen", "immutab", "mutat"] },
    ],
  },
  load: {
    code: (f, e) => `export async function ${f}(id: Id, opts: LoadOptions = {}) {
  const cached = cache.get(id);
  if (cached && !opts.fresh) {
    if (cached.age > SOFT_TTL) void revalidate(id);
    return cached.value;
  }

  const row = await db.${e[0].toLowerCase() + e.slice(1)}.find(id);
  if (!row) throw new NotFound("${e}", id);

  const value = hydrate(row);
  cache.set(id, value, HARD_TTL);
  return value;
}`,
    tour: [
      { lines: [1, 5], title: "Stale is acceptable", text: "Past the soft limit the old value is still returned, and a refresh starts in the background." },
      { lines: [7, 8], title: "The database is the last resort", text: "Only a cold or explicitly fresh read reaches the table." },
      { lines: [10, 12], title: "Misses are not cached", text: "NotFound is thrown before the cache is written, so a missing id hits the database every time." },
    ],
    question: "When does a caller receive out-of-date data, and how would they avoid it?",
    rubric: [
      { concept: "Soft limit returns the stale value", any: ["soft", "stale", "old value", "ttl"] },
      { concept: "Refresh happens in the background", any: ["background", "revalidat", "async", "void"] },
      { concept: "The fresh option bypasses the cache", any: ["fresh", "bypass", "skip the cache"] },
    ],
  },
  compute: {
    code: (f, e) => `export function ${f}(items: ${e}[], at: Instant): Money {
  let total = 0n;
  for (const item of items) {
    const rule = ruleFor(item, at);
    const base = BigInt(item.quantity) * item.unitMinor;
    total += rule.kind === "tiered"
      ? tiered(base, rule.steps)
      : (base * rule.bps) / 10_000n;
  }
  // division truncates: the remainder belongs to the last line
  return allocateRemainder(total, items.at(-1));
}`,
    tour: [
      { lines: [2, 4], title: "Rules are looked up in time", text: "The rule depends on the instant, not on now. Recomputing an old order gives the old answer." },
      { lines: [5, 7], title: "Two kinds of rule", text: "Tiered rules walk their steps. Flat rules are basis points on a whole number of minor units." },
      { lines: [9, 10], title: "Where the missing cent goes", text: "Integer division truncates, so the remainder is added to the last line to keep the total exact." },
    ],
    question: "Why does the order of the items change the per-line amounts but not the total?",
    rubric: [
      { concept: "Integer division truncates", any: ["truncat", "integer", "division", "round"] },
      { concept: "The remainder goes to the last line", any: ["remainder", "last", "allocate"] },
      { concept: "The total is preserved", any: ["total", "sum", "exact"] },
    ],
  },
  publish: {
    code: (f, e) => `export async function ${f}(event: ${e}Event, tx: Tx) {
  await tx.outbox.insert({
    topic: "${e.toLowerCase()}.changed",
    key: event.aggregateId,
    body: encode(event),
  });

  tx.afterCommit(() => {
    relay.nudge(event.aggregateId);
  });
}`,
    tour: [
      { lines: [1, 5], title: "Written, not sent", text: "The event goes into the outbox inside the caller's transaction. If that rolls back, the event never existed." },
      { lines: [7, 9], title: "The nudge is only a hint", text: "The relay polls anyway. Nudging shortens the wait, and losing a nudge loses nothing." },
    ],
    question: "What happens to the event if the process dies right after the commit?",
    rubric: [
      { concept: "It is already in the outbox", any: ["outbox", "insert", "row", "stored", "persist"] },
      { concept: "The relay polls for it", any: ["relay", "poll", "pick", "later"] },
      { concept: "Same transaction as the change", any: ["transaction", "commit", "tx", "roll"] },
    ],
  },
  retry: {
    code: (f, e) => `export async function ${f}<T>(op: () => Promise<T>): Promise<T> {
  let delay = BASE_MS;
  for (let attempt = 1; ; attempt++) {
    try {
      return await breaker.for("${e}").run(op);
    } catch (err) {
      if (!isTransient(err) || attempt >= MAX) throw err;
      await sleep(delay + jitter(delay));
      delay = Math.min(delay * 2, CEILING_MS);
    }
  }
}`,
    tour: [
      { lines: [4, 4], title: "The breaker is inside the loop", text: "Each attempt is counted separately, so one caller's retries can open the circuit for everyone." },
      { lines: [6, 6], title: "Only transient failures", text: "Anything else is rethrown at once. An error classified wrongly here is either hammered or dropped." },
      { lines: [7, 8], title: "Jitter", text: "Without jitter every client that failed together retries together." },
    ],
    question: "How can one unlucky caller make this dependency fail for everyone else?",
    rubric: [
      { concept: "The circuit breaker is shared", any: ["breaker", "circuit", "shared"] },
      { concept: "Each retry counts as a failure", any: ["each attempt", "every attempt", "each retry", "counts", "inside the loop", "retries"] },
      { concept: "The open circuit rejects others", any: ["open", "reject", "trip", "everyone", "other callers"] },
    ],
  },
  resolve: {
    code: (f, e) => `export function ${f}(subject: Subject, target: ${e}): Decision {
  const path = ancestry(target);
  for (const node of path) {
    const deny = grants.find(subject, node, "deny");
    if (deny) return { allow: false, because: deny };
  }
  for (const node of path.reverse()) {
    const allow = grants.find(subject, node, "allow");
    if (allow) return { allow: true, because: allow };
  }
  return { allow: false, because: DEFAULT_DENY };
}`,
    tour: [
      { lines: [2, 5], title: "Any deny wins", text: "Denies are searched first across the whole ancestry. A deny at the root beats an allow on the leaf." },
      { lines: [6, 9], title: "Closest allow explains", text: "The path is reversed in place, so the most specific allow is the one that gets reported." },
      { lines: [10, 10], title: "Silence means no", text: "With no grant at all the answer is a default deny." },
    ],
    question: "A user has an explicit allow on a record and is still refused. Why?",
    rubric: [
      { concept: "Denies are checked first", any: ["deny", "denied", "first", "wins", "precede"] },
      { concept: "A deny on an ancestor applies", any: ["ancest", "parent", "root", "inherit", "higher"] },
      { concept: "The default is to refuse", any: ["default"] },
    ],
  },
  schedule: {
    code: (f, e) => `export async function ${f}(now: Instant) {
  const due = await jobs.claim({
    kind: "${e}",
    before: now,
    limit: BATCH,
    skipLocked: true,
  });

  for (const job of due) {
    const late = now - job.runAt;
    if (late > job.graceMs) {
      await jobs.skip(job, "missed window");
      continue;
    }
    await dispatch(job);
  }
}`,
    tour: [
      { lines: [1, 6], title: "Claim, don't read", text: "Locked rows are skipped, so several workers can drain the queue without seeing the same job." },
      { lines: [9, 13], title: "Too late is never", text: "A job past its grace period is skipped rather than run late. After an outage, work disappears by design." },
      { lines: [14, 14], title: "Sequential", text: "Jobs run one at a time per worker, so one slow job delays the rest of its batch past their grace." },
    ],
    question: "After a two-hour outage some jobs never ran. Is that a bug?",
    rubric: [
      { concept: "Late jobs are skipped on purpose", any: ["skip", "by design", "purpose", "intend", "not a bug"] },
      { concept: "The grace period decides", any: ["grace", "window", "late"] },
      { concept: "Slow jobs push others out", any: ["slow", "sequential", "one at a time", "batch", "delay"] },
    ],
  },
  persist: {
    code: (f, e) => `export async function ${f}(next: ${e}, expected: Version) {
  const changed = await db.update("${e.toLowerCase()}")
    .set({ ...serialize(next), version: expected + 1 })
    .where({ id: next.id, version: expected });

  if (changed === 0) {
    const current = await db.version(next.id);
    throw new Conflict(next.id, { expected, current });
  }
  audit.record(next.id, expected + 1);
}`,
    tour: [
      { lines: [1, 3], title: "The version is the lock", text: "The update applies only if nobody has changed the row since it was read." },
      { lines: [5, 8], title: "Losing is an answer", text: "Zero rows means someone else won. The caller is told both versions and decides whether to merge." },
      { lines: [9, 9], title: "Audit is outside", text: "The audit call is not awaited and not in the transaction. It can be lost." },
    ],
    question: "Two people save at once. What does each of them see?",
    rubric: [
      { concept: "The first save wins", any: ["first", "one succeed", "wins", "one of them"] },
      { concept: "The second gets a conflict", any: ["conflict", "error", "reject", "zero rows"] },
      { concept: "The version decides", any: ["version", "expected", "optimistic"] },
    ],
  },
  build: {
    code: (f, e) => `export function ${f}(source: ${e}, locale: Locale): Document {
  const draft = new Draft(locale);
  for (const section of layoutFor(source.kind)) {
    if (section.when && !section.when(source)) continue;
    const text = messages.get(section.key, locale)
      ?? messages.get(section.key, FALLBACK);
    draft.add(section.slot, interpolate(text, source));
  }
  return draft.seal();
}`,
    tour: [
      { lines: [2, 3], title: "Layout is data", text: "Which sections appear depends on the kind and on a predicate, not on code here." },
      { lines: [4, 5], title: "The silent fallback", text: "A missing translation falls back to the default language without any warning." },
      { lines: [6, 8], title: "Sealed", text: "Slots may be filled once. Sealing throws if a required slot is still empty." },
    ],
    question: "A customer receives a document in the wrong language. Where would you look first?",
    rubric: [
      { concept: "The message falls back", any: ["fallback", "fall back", "default lang"] },
      { concept: "A translation is missing", any: ["missing", "translation", "message", "locale"] },
      { concept: "Nothing warns about it", any: ["silent", "no warn", "without", "no error", "quiet"] },
    ],
  },
  merge: {
    code: (f, e) => `export function ${f}(base: ${e}, ours: ${e}, theirs: ${e}) {
  const out = { ...base };
  const conflicts: string[] = [];
  for (const key of keys(base)) {
    const a = !equal(ours[key], base[key]);
    const b = !equal(theirs[key], base[key]);
    if (a && b && !equal(ours[key], theirs[key])) {
      conflicts.push(key);
    }
    out[key] = b ? theirs[key] : ours[key];
  }
  return { value: out, conflicts };
}`,
    tour: [
      { lines: [4, 5], title: "Three-way", text: "A field only counts as changed relative to the shared base." },
      { lines: [6, 8], title: "Conflicts are reported", text: "Both sides changed the field to different values. It is listed, but the merge continues." },
      { lines: [9, 9], title: "Theirs wins anyway", text: "The output already contains their value. A caller that ignores the list silently drops ours." },
    ],
    question: "What happens to our change when a caller ignores the conflict list?",
    rubric: [
      { concept: "Their value is used", any: ["theirs", "their value", "overwrit", "other side"] },
      { concept: "Ours is dropped silently", any: ["lost", "lose", "drop", "silent", "discard"] },
      { concept: "Change is relative to the base", any: ["base", "three-way", "three way"] },
    ],
  },
};

export const SOURCES = S;
export const sourceOf = (key: string): Source => S[key] ?? S.load;

/** Template verbs. The verb in a function's name decides which source it resolves to. */
export const VERBS: Record<string, string[]> = {
  validate: ["validate", "assert", "check"],
  load: ["load", "fetch", "find"],
  compute: ["compute", "price", "score"],
  publish: ["publish", "emit", "announce"],
  retry: ["retry", "attempt", "guard"],
  resolve: ["resolve", "decide", "match"],
  schedule: ["schedule", "drain", "sweep"],
  persist: ["persist", "save", "commit"],
  build: ["build", "render", "compose"],
  merge: ["merge", "reconcile", "fold"],
};
