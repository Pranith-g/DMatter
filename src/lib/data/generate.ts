import { makeRng, type Rng } from "../rng";
import type { Constellation, Evidence, EvidenceKind, Fn, Person, SourceFile, Universe } from "../types";
import { VERBS } from "./sources";

const PEOPLE: Omit<Person, "id">[] = [
  { name: "Priya Raman", initials: "PR", role: "Payments" },
  { name: "Tomás Vidal", initials: "TV", role: "Commerce" },
  { name: "Ines Okafor", initials: "IO", role: "Checkout" },
  { name: "Daniel Cho", initials: "DC", role: "Identity" },
  { name: "Mei Lindqvist", initials: "ML", role: "Pricing" },
  { name: "Sam Adeyemi", initials: "SA", role: "Platform" },
  { name: "Yuki Tanaka", initials: "YT", role: "Catalog" },
  { name: "Lena Brandt", initials: "LB", role: "Search" },
  { name: "Omar Haddad", initials: "OH", role: "Logistics" },
];

interface Spec {
  slug: string;
  name: string;
  purpose: string;
  arm: number;
  n: number;
  /** share of functions written by an agent */
  ai: number;
  /** engagement per owner over 200 days */
  act: number;
  owners: [person: number, weight: number][];
  nouns: string[];
}

const SPECS: Spec[] = [
  { slug: "kernel", name: "Kernel", purpose: "Runtime, configuration and shared types", arm: -1, n: 200, ai: 0.12, act: 1.9, owners: [[5, 0.9], [1, 0.55], [3, 0.4], [0, 0.3]], nouns: ["Config", "Context", "Result", "Clock", "Registry", "Trace", "Span", "Buffer", "Codec", "Lease", "Flag", "Secret", "Signal", "Scope"] },
  { slug: "payments", name: "Payments", purpose: "Captures, refunds and settlement", arm: 0, n: 210, ai: 0.22, act: 1.45, owners: [[0, 1], [2, 0.06]], nouns: ["Capture", "Refund", "Batch", "Charge", "Mandate", "Dispute", "Payout", "Tender", "Processor", "Token", "Fee", "Receipt", "Hold", "Merchant"] },
  { slug: "ledger", name: "Ledger", purpose: "Double-entry postings and balances", arm: 0, n: 150, ai: 0.25, act: 1.1, owners: [[0, 0.85], [3, 0.16]], nouns: ["Posting", "Account", "Journal", "Balance", "Entry", "Period", "Currency", "Accrual", "Transfer", "Statement"] },
  { slug: "reconciliation", name: "Reconciliation", purpose: "Matches postings against processor files", arm: 0, n: 130, ai: 0.78, act: 0.5, owners: [[0, 0.5], [4, 0.15]], nouns: ["Drift", "File", "Match", "Variance", "Window", "Remittance", "Exception", "Cutoff", "Adjustment"] },
  { slug: "checkout", name: "Checkout", purpose: "From cart to confirmed order", arm: 1, n: 190, ai: 0.2, act: 1.6, owners: [[2, 1], [1, 0.5]], nouns: ["Cart", "Order", "Session", "Address", "Quote", "Step", "Basket", "Intent", "Confirmation", "Guest", "Shipping", "Tax"] },
  { slug: "pricing", name: "Pricing", purpose: "Rules, tiers and rounding", arm: 1, n: 150, ai: 0.3, act: 1.35, owners: [[4, 0.9], [1, 0.4]], nouns: ["Rule", "Tier", "Discount", "Markup", "Bundle", "Contract", "Rounding", "Schedule", "Segment", "Margin"] },
  { slug: "promotions", name: "Promotions", purpose: "Campaigns, codes and eligibility", arm: 1, n: 120, ai: 0.72, act: 0.75, owners: [[4, 0.55], [2, 0.25]], nouns: ["Campaign", "Code", "Eligibility", "Budget", "Stack", "Cohort", "Reward", "Voucher", "Limit"] },
  { slug: "identity", name: "Identity", purpose: "Sign-in, sessions and recovery", arm: 2, n: 160, ai: 0.18, act: 1.55, owners: [[3, 1], [5, 0.4]], nouns: ["Session", "Credential", "Passkey", "Challenge", "Recovery", "Device", "Claim", "Profile", "Consent", "Factor", "Login"] },
  { slug: "permissions", name: "Permissions", purpose: "Grants, roles and decisions", arm: 2, n: 120, ai: 0.28, act: 1.2, owners: [[5, 0.85], [3, 0.45]], nouns: ["Grant", "Role", "Policy", "Subject", "Resource", "Scope", "Decision", "Delegation", "Audit"] },
  { slug: "notifications", name: "Notifications", purpose: "Templates, channels and delivery", arm: 2, n: 140, ai: 0.66, act: 0.7, owners: [[6, 0.55], [7, 0.2]], nouns: ["Template", "Channel", "Digest", "Preference", "Delivery", "Bounce", "Message", "Topic", "Quiet", "Push"] },
  { slug: "catalog", name: "Catalog", purpose: "Products, variants and media", arm: 3, n: 170, ai: 0.24, act: 1.4, owners: [[6, 1], [7, 0.35]], nouns: ["Product", "Variant", "Media", "Collection", "Attribute", "Brand", "Listing", "Taxon", "Revision", "Slug", "Facet"] },
  { slug: "search", name: "Search", purpose: "Indexing, ranking and suggestions", arm: 3, n: 140, ai: 0.42, act: 1.15, owners: [[7, 1], [6, 0.2]], nouns: ["Index", "Query", "Ranking", "Synonym", "Suggestion", "Shard", "Token", "Facet", "Boost", "Snippet"] },
  { slug: "inventory", name: "Inventory", purpose: "Stock, reservations and transfers", arm: 3, n: 160, ai: 0.34, act: 1.15, owners: [[8, 0.9], [2, 0.3]], nouns: ["Stock", "Reservation", "Location", "Transfer", "Count", "Threshold", "Lot", "Backorder", "Snapshot", "Supplier"] },
  { slug: "fulfilment", name: "Fulfilment", purpose: "Picking, packing and carriers", arm: 3, n: 140, ai: 0.48, act: 0.85, owners: [[8, 0.75], [6, 0.12]], nouns: ["Shipment", "Parcel", "Carrier", "Label", "Pick", "Route", "Manifest", "Return", "Tracking"] },
  { slug: "legacy-billing", name: "Legacy billing", purpose: "The invoicing system nobody has retired", arm: 4, n: 110, ai: 0.06, act: 0.16, owners: [[8, 0.4], [0, 0.3]], nouns: ["Invoice", "Cycle", "Subscription", "Credit", "Dunning", "Plan", "Proration", "Remark"] },
  { slug: "infrastructure", name: "Infrastructure", purpose: "Migrations, jobs and deploy hooks", arm: 4, n: 115, ai: 0.45, act: 0.95, owners: [[5, 0.85], [1, 0.2]], nouns: ["Migration", "Deploy", "Job", "Queue", "Metric", "Backup", "Quota", "Probe"] },
  { slug: "data-export", name: "Data export", purpose: "Warehouse feeds and partner files", arm: 4, n: 75, ai: 0.85, act: 0.3, owners: [[7, 0.35]], nouns: ["Feed", "Column", "Partition", "Extract", "Schema", "Cursor"] },
];

const SATELLITES: Record<string, [number, number, number]> = {
  "legacy-billing": [-92, 18, 66],
  infrastructure: [98, -11, 58],
  "data-export": [-92, -18, -92],
};

const QUALIFIERS = ["", "", "", "Batch", "ById", "ForMerchant", "Safely", "Since", "Range", "Async"];

const AGENT_FNS: [string, string, number][] = [
  ["splitTenderCapture", "compute", 46],
  ["allocateTenderShares", "compute", 38],
  ["validateTenderSplit", "validate", 27],
  ["persistTenderPlan", "persist", 31],
  ["reverseTenderShare", "merge", 42],
  ["publishTenderSplit", "publish", 22],
  ["retryTenderLeg", "retry", 34],
  ["resolveTenderOrder", "resolve", 29],
  ["loadTenderPlan", "load", 26],
  ["sweepStaleTenders", "schedule", 33],
  ["renderTenderReceipt", "build", 24],
  ["mergeTenderRefunds", "merge", 51],
];

function armPoint(arm: number, u: number): [number, number] {
  const r = 15 + 86 * u;
  const theta = arm * (Math.PI / 2) + 0.3 + 3.0 * Math.pow(u, 0.82);
  return [Math.cos(theta) * r, Math.sin(theta) * r];
}

function rankNormalise(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  order.forEach(([, i], rank) => (out[i] = rank / (values.length - 1)));
  return out;
}

function pickOwner(rng: Rng, owners: Spec["owners"]): number {
  const total = owners.reduce((s, o) => s + o[1], 0);
  let t = rng.next() * total;
  for (const [p, w] of owners) if ((t -= w) <= 0) return p;
  return owners[0][0];
}

export function generateUniverse(): Universe {
  const rng = makeRng(20261204);
  const people: Person[] = PEOPLE.map((p, id) => {
    const login = p.name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z]+/g, "-");
    return { ...p, id, handles: [login, `${login.split("-")[0]}@kestrel.dev`] };
  });
  const constellations: Constellation[] = [];
  const files: SourceFile[] = [];
  const fns: Fn[] = [];
  const evidence: Evidence[] = [];

  const armCounts = [0, 0, 0, 0];
  SPECS.forEach((s) => s.arm >= 0 && s.arm < 4 && armCounts[s.arm]++);
  const armIndex = [0, 0, 0, 0];

  SPECS.forEach((spec, cid) => {
    const c: Constellation = {
      id: cid,
      slug: spec.slug,
      name: spec.name,
      purpose: spec.purpose,
      arm: spec.arm,
      center: [0, 0, 0],
      radius: 0,
      fns: [],
    };
    constellations.push(c);

    let u0 = 0;
    let u1 = 0;
    if (spec.arm >= 0 && spec.arm < 4) {
      const i = armIndex[spec.arm]++;
      u0 = i / armCounts[spec.arm];
      u1 = (i + 1) / armCounts[spec.arm];
    }

    const used = new Set<string>();
    let remaining = spec.n;
    let fileNo = 0;
    while (remaining > 0) {
      const size = Math.min(remaining, rng.int(7, 15));
      remaining -= size;
      const noun = spec.nouns[fileNo % spec.nouns.length];
      const round = Math.floor(fileNo / spec.nouns.length);
      const suffix = ["", "-store", "-policy", "-jobs"][round] ?? `-${round}`;
      const file: SourceFile = {
        id: files.length,
        path: `${spec.slug}/${noun.toLowerCase()}${suffix}.ts`,
        constellation: cid,
        fns: [],
      };
      files.push(file);

      // a file is a knot of stars
      let fx = 0;
      let fy = 0;
      let fz = 0;
      if (spec.arm === -1) {
        fx = rng.gauss() * 6.4;
        fz = rng.gauss() * 6.4;
        fy = rng.gauss() * 3.4;
      } else if (spec.arm === 4) {
        const s = SATELLITES[spec.slug];
        fx = s[0] + rng.gauss() * 6;
        fy = s[1] + rng.gauss() * 4;
        fz = s[2] + rng.gauss() * 6;
      } else {
        const u = u0 + (u1 - u0) * ((fileNo + rng.next()) / Math.ceil(spec.n / 11));
        const [ax, az] = armPoint(spec.arm, Math.min(1.02, u));
        const spread = 2.0 + 3.6 * u;
        fx = ax + rng.gauss() * spread;
        fz = az + rng.gauss() * spread;
        fy = rng.gauss() * 1.1;
      }

      let line = rng.int(6, 18);
      for (let k = 0; k < size; k++) {
        const source = rng.pick(Object.keys(VERBS));
        let name = "";
        let guard = 0;
        do {
          const n2 = rng.next() < 0.55 ? noun : rng.pick(spec.nouns);
          name = `${rng.pick(VERBS[source])}${n2}${guard > 2 ? rng.pick(QUALIFIERS.slice(3)) : rng.pick(QUALIFIERS)}`;
          if (guard++ > 14) name += String.fromCharCode(65 + (guard % 26));
        } while (used.has(name));
        used.add(name);

        const loc = Math.round(6 + Math.pow(rng.next(), 2.2) * 88);
        const isAi = rng.next() < spec.ai;
        const recent = rng.next() < (isAi ? 0.58 : 0.16);
        const born = recent ? -rng.range(4, 178) : -rng.range(180, 620);
        const id = fns.length;
        fns.push({
          id,
          name,
          file: file.id,
          constellation: cid,
          line,
          loc,
          ai: isAi ? rng.range(0.7, 1) : rng.next() < 0.3 ? rng.range(0.05, 0.35) : 0,
          changes: 0,
          churn: 0,
          centrality: 0,
          born,
          source,
          entity: noun,
          calls: [],
          callers: [],
          pos: [fx + rng.gauss() * 1.7, fy + rng.gauss() * 1.1, fz + rng.gauss() * 1.7],
        });
        line += loc + rng.int(2, 6);
        file.fns.push(id);
        c.fns.push(id);
      }
      fileNo++;
    }
  });

  /* Hero functions: the demo narrative hangs on these three. */
  const cidOf = (slug: string) => constellations.findIndex((c) => c.slug === slug);
  const hero = (slug: string, nth: number, name: string, source: string, path: string, line: number, loc: number, ai: number) => {
    const c = constellations[cidOf(slug)];
    const fn = fns[c.fns[nth]];
    Object.assign(fn, { name, source, line, loc, ai, born: ai > 0.5 ? -74 : -410 });
    const taken = files.find((x) => x.path === path);
    if (taken) taken.path = files[fn.file].path;
    files[fn.file].path = path;
    return fn;
  };
  const drift = hero("reconciliation", 40, "reconcileLedgerDrift", "drift", "reconciliation/drift.ts", 73, 64, 0.92);
  const settle = hero("payments", 30, "settleBatch", "settle", "payments/settle.ts", 132, 48, 0);
  const idem = hero("payments", 78, "applyIdempotencyWindow", "idempotency", "payments/idempotency.ts", 41, 57, 0.81);
  const heroes = new Set([drift.id, settle.id, idem.id]);

  /* The recorded agent session: twelve functions, not yet born. */
  const payments = constellations[cidOf("payments")];
  {
    const anchor = fns[payments.fns[payments.fns.length - 12]].pos;
    const file: SourceFile = { id: files.length, path: "payments/split-tender.ts", constellation: payments.id, fns: [] };
    files.push(file);
    let line = 12;
    AGENT_FNS.forEach(([name, source, loc], i) => {
      const a = (i / AGENT_FNS.length) * Math.PI * 2 * 1.6;
      const r = 1.6 + i * 0.42;
      const id = fns.length;
      fns.push({
        id,
        name,
        file: file.id,
        constellation: payments.id,
        line,
        loc,
        ai: 1,
        changes: 1,
        churn: 0,
        centrality: 0,
        born: 0,
        source,
        entity: "Tender",
        calls: [],
        callers: [],
        pos: [anchor[0] + 5 + Math.cos(a) * r, anchor[1] + 2.5 + rng.gauss() * 0.5, anchor[2] + 5 + Math.sin(a) * r],
        agent: true,
      });
      line += loc + 4;
      file.fns.push(id);
      payments.fns.push(id);
    });
  }

  /* Call graph: mostly local, hubs attract. */
  const kernel = constellations[0].fns;
  const hubPick = (pool: number[]) => pool[Math.floor(Math.pow(rng.next(), 2.6) * pool.length)];
  const link = (a: Fn, b: number) => {
    if (a.id === b || a.calls.includes(b)) return;
    a.calls.push(b);
    fns[b].callers.push(a.id);
  };
  for (const f of fns) {
    const local = constellations[f.constellation].fns.filter((i) => !fns[i].agent || f.agent);
    const sat = constellations[f.constellation].arm === 4;
    const n = rng.int(1, 4);
    for (let i = 0; i < n; i++) {
      const t = rng.next();
      if (t < (sat ? 0.9 : 0.66)) link(f, f.agent ? rng.pick(local) : hubPick(local));
      else if (t < 0.88) link(f, hubPick(kernel));
      else {
        const other = rng.pick(constellations.filter((c) => c.arm < 4));
        link(f, hubPick(other.fns.filter((i) => !fns[i].agent)));
      }
    }
  }
  link(settle, drift.id);
  link(idem, settle.id);
  for (let i = 0; i < 34; i++) link(fns[rng.pick(constellations[cidOf("ledger")].fns)], drift.id);
  for (let i = 0; i < 30; i++) link(fns[rng.pick(constellations[cidOf("checkout")].fns)], idem.id);
  for (let i = 0; i < 24; i++) link(fns[rng.pick(payments.fns.filter((i2) => !fns[i2].agent))], settle.id);
  const runWindow = fns[constellations[cidOf("ledger")].fns[22]];
  runWindow.name = "runSettlementWindow";
  files[runWindow.file].path = "ledger/window.ts";
  runWindow.line = 57;
  link(runWindow, settle.id);
  const dispatch = fns[kernel[4]];
  dispatch.name = "dispatchJob";
  dispatch.source = "schedule";
  files[dispatch.file].path = "kernel/scheduler.ts";
  dispatch.line = 112;
  link(dispatch, runWindow.id);

  /* Named functions keep the lines the traces quote; the rest of their file moves after them. */
  for (const pinned of [drift, settle, idem, runWindow, dispatch]) {
    let line = pinned.line + pinned.loc + 3;
    for (const i of files[pinned.file].fns) {
      if (i === pinned.id) continue;
      fns[i].line = line;
      line += fns[i].loc + 3;
    }
  }

  /* Change frequency. */
  for (const f of fns) {
    if (f.agent) continue;
    const spec = SPECS[f.constellation];
    const base = f.ai > 0.5 ? 2.6 : 1.1;
    const hot = rng.next() < 0.08 ? 5 : 0;
    f.changes = rng.poisson(base * (0.4 + spec.act * 0.6) + hot) + (f.born > -90 ? 1 : 0);
  }
  drift.changes = 17;
  idem.changes = 13;
  settle.changes = 9;
  const churn = rankNormalise(fns.map((f) => f.changes + rng.next() * 0.9));
  const central = rankNormalise(fns.map((f) => f.callers.length + rng.next() * 0.9));
  fns.forEach((f, i) => {
    f.churn = heroes.has(i) ? churn[i] : churn[i] * 0.95;
    f.centrality = heroes.has(i) ? central[i] : central[i] * 0.95;
  });

  /* Evidence. */
  const add = (fn: number, person: number, day: number, kind: EvidenceKind) => {
    if (day >= -0.02) return;
    evidence.push({ fn, person, day, kind });
  };
  const kinds: [EvidenceKind, number][] = [
    ["read", 0.4],
    ["edit", 0.24],
    ["review", 0.2],
    ["debug", 0.13],
    ["explain", 0.03],
  ];
  const pickKind = (): EvidenceKind => {
    let t = rng.next();
    for (const [k, p] of kinds) if ((t -= p) <= 0) return k;
    return "read";
  };

  for (const f of fns) {
    if (f.agent) continue;
    const spec = SPECS[f.constellation];
    const owner = pickOwner(rng, spec.owners);
    if (f.ai > 0.5) add(f.id, owner, f.born, "accepted");
    else add(f.id, owner, f.born, "authored");

    if (f === drift) {
      add(f.id, 4, -72, "read");
      continue;
    }
    if (f === idem) {
      add(f.id, 0, -66, "read");
      continue;
    }
    if (f === settle) {
      add(f.id, 0, -38, "edit");
      add(f.id, 0, -19, "debug");
      add(f.id, 0, -6, "review");
      continue;
    }

    const engagement = (f.ai > 0.5 ? 0.32 : 1) * spec.act;
    for (const [p, w] of spec.owners) {
      const n = rng.poisson(engagement * w * (0.75 + f.centrality * 0.9) * 4.0);
      for (let i = 0; i < n; i++) {
        const span = Math.min(320, -f.born);
        add(f.id, p, -Math.pow(rng.next(), 1.15) * span, pickKind());
      }
    }
    if (!heroes.has(f.id) && rng.next() < 0.05) add(f.id, rng.int(0, 8), -rng.range(1, 120), "read");
  }

  /* Centres and radii. */
  for (const c of constellations) {
    const own = c.fns.filter((i) => !fns[i].agent);
    const m = [0, 0, 0];
    own.forEach((i) => fns[i].pos.forEach((v, k) => (m[k] += v / own.length)));
    c.center = [m[0], m[1], m[2]];
    const d = own
      .map((i) => Math.hypot(fns[i].pos[0] - m[0], fns[i].pos[1] - m[1], fns[i].pos[2] - m[2]))
      .sort((a, b) => a - b);
    c.radius = d[Math.floor(d.length * 0.85)];
  }

  return {
    repo: "kestrel/platform",
    branch: "main",
    scannedAt: "2026-12-04T09:14:00Z",
    demo: true,
    people,
    constellations,
    files,
    fns,
    evidence,
  };
}
