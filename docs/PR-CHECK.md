# The pull request check

> "This AI-written diff touches 3 dark, heavily used functions. Neither the author nor the reviewer has context."

On every pull request, Dark Matter works out which functions the diff touches, how well anyone understands
them, how much depends on them, and whether the author or a reviewer has context. When an agent-written
diff touches dark, load-bearing code that nobody on the pull request understands, it can hold the merge
until someone explains that code back. That takes one question per function, about twenty seconds each.

The galaxy is where you explore. This check is the part a team meets every day, in the place they already work.

## How it decides

| Term | Meaning | Default |
|---|---|---|
| Dark | The best-informed person on the team is below this understanding | 0.15 |
| Heavily used | Call-graph centrality in the top 30%, or at least this many callers | 0.70 / 8 |
| Context | A person at or above this understanding | 0.50 |
| Agent-written | Half the commits or more carry an agent signal, or the branch, author or description does | |

Understanding is measured from evidence, not authorship: code written by hand, edits, debugging, reviews,
reading and explain-backs, each fading on its own forgetting curve. Accepting an agent's diff counts for
almost nothing. That is the point: the author of an AI-written diff often never read it.

Agent provenance comes from what agents leave behind: co-author trailers (`Co-Authored-By: Claude
<noreply@anthropic.com>`, Copilot, Cursor Agent, Codex, Devin, Gemini, Aider, Amp…), "generated with"
footers, bot accounts and branch prefixes (`claude/`, `copilot/`, `codex/`…). Patterns match an agent's
own address or product name, never a first name, so a colleague called Claude or Devin is not flagged.
Every signal in the report says where it came from.

**The gate.** The check asks about at most three functions (`maxAsks`): the riskiest touched functions
that are dark, heavily used and have nobody on the pull request with context. The questions are fixed when
the check opens, so answering one never makes another appear. The gate clears when someone on the pull
request **measurably has context** on each. An explain-back is the quickest way to get there, but it is
not the only way: if the author has worked on the code, there is nothing to ask.

A passing explain-back is recorded as evidence. The function lights up in the galaxy for everyone, and the
next pull request that touches it has nothing to ask.

## Set it up

1. **Run the server** somewhere your CI can reach: `npm run build && npm start`, a container, or any Node host.
   Set `DARK_MATTER_TOKEN` to a long random string.
2. **Add the workflow** as `.github/workflows/dark-matter.yml`. See [`examples/dark-matter.yml`](examples/dark-matter.yml).
   Store the server address as the repository variable `DARK_MATTER_URL`, and the token as the secret `DARK_MATTER_TOKEN`.
3. **Require the status** `dark-matter/understanding` in branch protection, if you want the gate to block merges.
4. Optionally, **tune the policy** in `.github/dark-matter.json`. See [`examples/dark-matter.json`](examples/dark-matter.json).

The workflow uses the `pull_request` trigger and checks out the **base** commit, so the policy file comes
from the base branch and a pull request cannot loosen its own policy. The action never runs code from the
pull request: it reads the diff through the GitHub API.

**Pull requests from forks.** GitHub gives fork pull requests a read-only token and no secrets under
`pull_request`, so the check runs but cannot comment or set the status (it warns instead). To cover forks,
switch the trigger to `pull_request_target`. Since December 2, 2026 GitHub blocks that trigger on public
repositories by default, and a run fails with "Startup failure" until a repository admin allows it:
**Settings → Actions → Policies**, then create an event policy that permits `pull_request_target`.
The action stays safe under that trigger for the same reason as above: it never executes pull request code.

To turn the status green the moment the last explanation lands, give the server a `GITHUB_TOKEN`
(a fine-grained token with "Commit statuses: write" on the repositories). Without it, the status updates
the next time the workflow runs, for example when a review is submitted.

### Other CI, or your terminal

```bash
# check your branch before you push it
node bin/dark-matter-check.mjs --server http://localhost:3000 --author your-login --base origin/main --strict
```

`--strict` exits with 2 while an explain-back is needed. Any pipeline can also call the API directly.

## Policy

```jsonc
{
  "mode": "require",            // "off" | "comment" (report only) | "require" (pending status until cleared)
  "requireFor": "agent-written",// or "all"
  "who": "anyone",              // who can clear it: "author" | "reviewers" | "anyone" on the pull request
  "dark": 0.15,
  "context": 0.5,
  "central": 0.7,
  "callers": 8,
  "maxAsks": 3,
  "ignore": ["**/__generated__/**", "**/*.lock"]
}
```

Unknown or invalid settings fall back to the defaults, and the report says which.

## API

All bodies are JSON. Reports carry `"schema": "dark-matter.check/v1"`.

| Method | Path | Does |
|---|---|---|
| `POST` | `/api/check` | Opens or updates the check for a pull request. Bearer token required when `DARK_MATTER_TOKEN` is set. |
| `GET` | `/api/check` | Recent checks, newest first. |
| `GET` | `/api/check/:id` | The check re-read against current evidence. `?format=markdown` for the comment. |
| `POST` | `/api/check/:id/explain` | `{ fn, handle, answer }`. Graded on the server. A pass is recorded as evidence. |
| `DELETE` | `/api/check/demo` | Demo only: forgets the demo explain-backs. |

`POST /api/check` takes:

```json
{
  "repo": "acme/platform", "number": 482, "title": "…", "body": "…", "branch": "claude/split-tender",
  "sha": "e4731f42…", "url": "https://github.com/…", "author": "tomas-vidal", "reviewers": ["ines-okafor"],
  "commits": [{ "sha": "…", "message": "…\n\nCo-Authored-By: Claude <noreply@anthropic.com>", "author": "tomas-vidal" }],
  "diff": "diff --git a/…",
  "policy": { "mode": "require" }
}
```

It answers with `{ id, report, markdown, links: { review, api } }`. A second call for the same `repo#number`
updates the same check, so the link in the comment never changes.

People are matched to the index by `Person.handles` (GitHub login first, then commit emails). An author
or reviewer who is not linked is named in the report's warnings, and cannot be credited until they are.

## Privacy and trust

- **Local-first.** Checks and explain-back results live in `.dark-matter/state.json` beside the server
  (or `DARK_MATTER_DATA`). Nothing is sent anywhere else. The only outbound call is the optional commit
  status to GitHub.
- **Answers are not kept.** The server grades an explanation and stores the result, not the text.
- **It measures code, not people.** The comment shows who has context on a function so the right person
  is asked; it never ranks individuals.
- **Fails open.** If the server is unreachable the action warns and the merge is not blocked, unless you
  set `fail-on-error: true`.

## What is not built yet

- **Identity.** Explain-back credit trusts the "answering as" choice among the pull request's author and
  reviewers. Sign in with GitHub, so that only that person can answer as themselves, is next.
- **LLM grading.** Answers are graded against a concept rubric, deterministically. An indexer can supply
  per-function questions and rubrics (`Fn.ask`), and an LLM grader can replace `grade()` behind the same signature.
- **A real index.** The server scores the seeded demo repository. A real indexer (tree-sitter, agent logs,
  the VS Code extension) only has to return the `Universe` type from `server/checks.ts → universe()`.
- **A hosted store.** On a read-only host (serverless), the store falls back to memory and the interface says so.
  Production on such a host needs a database behind `server/store.ts`.
