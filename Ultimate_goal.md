**My pick: "Dark Matter", a live map of the code nobody on your team actually understands.**

I first checked the obvious ideas, and they're taken. AI that runs your PR and shows what changed in behaviour already exists: Ito spins up a throwaway container for each pull request and reports what actually happened at runtime. Bots that quiz you before merge exist too, like PR Quiz, a GitHub Action that won't let you merge until you pass a quiz on your own PR. So I built the idea around the gap those tools leave.

## The problem
AI now writes a lot of the code, but people's understanding hasn't kept up. In a 2026 Stack Overflow survey reported by one author, 76% of developers using AI tools said they sometimes generate code they don't fully understand, and these were experienced developers. The result: CodeRabbit found 1.7× more bugs in AI-coauthored PRs, and monthly production incidents are up 57.9% year over year. People call this "comprehension debt."

Quiz tools check one PR at a time. Nobody can answer the question a team lead actually has: **"Which parts of our system does no living human understand right now?"** Old "knowledge maps" infer this from git authorship, but with AI the person who committed the code often never really wrote or read it.

## The solution
Dark Matter shows your repo as a glowing galaxy. Each function is a star, and its brightness is how well real humans understand it. It measures that from evidence, not from who committed the code:
- **AI-written vs hand-written spans**, using agent logs and co-author trailers
- **Signs someone engaged with the code**: time spent reading it, edits, breakpoints, real review comments
- **Memory fade**: understanding decays over time, like a forgetting curve
- **A 20-second voice "explain-back"**, asked only for the riskiest dark spots, never for everything

## Approach
1. **Parse:** use tree-sitter to split the code into functions, then embed them and cluster with UMAP so related code forms "constellations."
2. **Score:** keep a per-person, per-function understanding score that rises with evidence and fades over time.
3. **Rank risk:** darkness × how often the code changes × how central it is in the call graph. This picks the 3 stars worth asking about.
4. **GenAI:** generate questions grounded in the actual code, grade spoken answers (speech-to-text plus an LLM rubric), and generate a guided code tour for whoever needs it.
5. **Frontend:** Next.js + react-three-fiber with a bloom glow, plus a VS Code extension to collect the signals. Everything stays local for privacy.

## The demo (the wow moments)
1. Open the galaxy: about 60% is glowing.
2. Let a coding agent add a feature live. New stars appear, **dark and pulsing**.
3. Drag the **"What if Priya leaves?"** slider. The payments cluster goes black, with an alert: "0 humans understand this."
4. Paste a production stack trace. The camera flies to the dark star where the error comes from and plays a 90-second AI tour for the on-call dev. They explain the code back by voice, and **the star lights up**. Judges remember that moment.

One honest caveat: I couldn't find anything that combines these pieces (understanding measured from evidence, memory fade, the leaves-the-team simulation, and incident routing), but I can't promise nothing similar exists.