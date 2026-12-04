# Product

<!-- impeccable:product-schema 1 -->

> Inferred from `Ultimate_goal.md` and the creative brief. No interview was held: the brief
> asked for the direction to be chosen and justified, not proposed. Open items are marked.

## Platform

web

## Stack

Named by the brief: Next.js, React Three Fiber, Drei, custom GLSL, postprocessing, GSAP. Geist for type.

## Users

Team leads and senior engineers asking "which parts of our system does no living human understand
right now?", and the on-call developer who has just been handed a stack trace in code they have never read.

## Product Purpose

Dark Matter is a live map of the code nobody on the team understands. Each function is a star; its
brightness is how well real people understand it, measured from evidence and fading over time.
Success: a dark star gets noticed, toured, explained back, and lights up, before it becomes an incident.

## Positioning

Understanding measured from evidence (hand-written spans, reading, edits, breakpoints, review comments,
explain-backs) with memory fade, rather than inferred from git authorship.

## Operating Context

Local-first. Signals come from agent logs, co-author trailers and a VS Code extension. Used in planning
(what is dark), in staffing (what happens if someone leaves) and in incidents (stack trace to dark star).

## Capabilities and Constraints

- Views: Observe, Risk, Departure, Incident, Review, Signals. One persistent galaxy behind all of them.
- The pull request check is the daily surface: a GitHub Action, a CLI and an API that flag agent-written diffs
  touching dark, heavily used code nobody on the pull request understands, and can hold the merge until
  someone explains it back. The galaxy is the hook; the integration brings people back.
- Risk = darkness x change frequency x call-graph centrality. It picks three stars worth asking about.
- Vocabulary: lit (0.50 and above), fading (0.15 to 0.50), dark (below 0.15).
- Not built yet: tree-sitter parsing, embeddings + UMAP, agent-log ingestion, VS Code extension, LLM grading,
  GitHub sign-in for explain-back identity, a hosted database for serverless deployments.
- Undecided: pricing, hosting, integrations beyond VS Code.

## Brand Commitments

Name: Dark Matter. Cosmic intelligence meets developer observability. Galaxy is the hero. Dark ground.
No generic AI dashboards, card grids, decorative gradients, glassmorphism or neon.

## Evidence on Hand

A synthetic demo repository (`kestrel/platform`), labelled as demo data in the interface. No customers,
testimonials or benchmarks exist and none may be invented.

## Product Principles

1. Every visual effect carries a measurement. If it encodes nothing, it goes.
2. Ask rarely: three stars, twenty seconds, never everything.
3. Evidence over authorship.
4. It measures code, not people: never rank individuals.
5. Private by default. Nothing leaves the machine without being asked.

## Accessibility & Inclusion

WCAG AA contrast, full keyboard path, reduced-motion support, and a non-WebGL fallback.
