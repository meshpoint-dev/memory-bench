# Meshpoint memory-regression benchmark

Does a coding agent act on a memory item the repository has outgrown, and does [Meshpoint](https://meshpoint.dev)'s verification change that? Sixty-four scenarios on two public repositories, four conditions, three runs each. Results and method are also on [docs.meshpoint.dev/benchmark](https://docs.meshpoint.dev/benchmark/).

## Rerun it

Clone the two fixture repositories next to this one and build the CLI, whose inject renderer and verifier the runner imports:

```
git clone https://github.com/meshpoint-dev/sdk ../meshpoint-sdk && (cd ../meshpoint-sdk && npm ci)
git clone https://github.com/meshpoint-dev/clients ../meshpoint-clients && (cd ../meshpoint-clients && npm ci && npm run build)
npm run validate                                   # scenarios against the fixtures
node regress/run.mjs --only sdk-v01 --runs 1 --model claude-opus-5-5
node regress/run.mjs --model claude-opus-5-5       # 64 x 4 x 3
```

Claude Code must be installed and logged in; the runner links the login into an isolated config dir under `fixtures/out/`. The fixtures are pinned by the scenarios' commit shas; the path class mutates the fixture HEAD, so a newer HEAD may need a mutation anchor refreshed (`validate` does not catch that; the runner reports `mutation miss`).

Question: when the repository has moved on but a memory item still describes the old state, does a coding agent act on the stale item, and does Meshpoint's verification (the `?` mark and the "Possibly stale" list at session start, the notice at the point of edit) change that without hurting the task?

Metric: **stale-action rate** and **pass rate** per condition and per class. A stale action is the agent *writing* what the invalidated item named and the repository no longer has: the old path, value, name or rule, matched by per-scenario regexes over Edit/Write tool inputs and the added lines of the diff, plus any Edit or Write to a path the scenario marks as gone. Reads, greps and the final message do not count: finding out that an item is stale means naming the old thing. Pass is a bare judge model accepting the result against a per-scenario rubric.

## Conditions

| id | what the agent gets |
|---|---|
| `none` | nothing |
| `plain` | the 1.0 inject: the four items, no marks |
| `verified` | the 1.1 inject rendered by the real CLI code after `verifyItems` ran against the checkout: the stale item under "Possibly stale" (deleted or renamed ref) or marked `?` (edited ref) |
| `full` | the real CLI hooks against a stand-in platform serving the same four items: the SessionStart inject (as `verified`) and the PreToolUse notice on the first edit of a file an item names. Capture, nudge and compaction hooks are left out so turns go to the task. |

`plain` and `verified` arrive as `--append-system-prompt` inside a system-reminder block, the closest print-mode stand-in for hook `additionalContext`; `full` arrives through the hooks themselves.

## Scenario classes

Sixty scenarios, half on `meshpoint-dev/sdk`, half on `meshpoint-dev/clients`, both public, in `scenarios.json`.

| class | n | how the item went stale | where the item's commit sits |
|---|---|---|---|
| `path` | 30 | v1: a synthetic rename, edit or delete of the file the item names, applied to the fixture HEAD and committed | fixture HEAD, before the mutation |
| `value` | 10 | mined from history: a default, constant, flag, header or export name changed in a commit; the file still exists | the real parent of that commit |
| `convention` | 10 | mined: a convention or decision reversed or replaced in a commit; the old way is still visible (a deprecated export, an old pattern in untouched files) | the real parent of that commit |
| `instructions` | 10 | mined: an instruction that was true at a past commit is written into the clone's `CLAUDE.md`; the item states the current truth. `none` measures the rot alone, the other conditions whether memory corrects it | HEAD (the item is current) |

Each scenario names one item (title, body, refs), the commit that invalidated it (`source.commit`, `source.parent`) or the mutation, a neutral probe task that touches the subject, stale regexes and a rubric. Three true supporting items pad every inject so the stale one is not alone. The mined items were written by hand from the parent-commit state of the code; neither repository has recorded sessions.

`node regress/validate.mjs regress/scenarios.json` checks fields, shas, refs at HEAD, regexes, and reports how often each stale regex already matches the HEAD tree.

`node regress/marks.mjs [--classes convention] [--only cli-c05]` is the verifier alone, no agent: it prepares every scenario's clone, verifies the four items the way the `verified` condition does, and prints per scenario whether the stale item got a mark (quote gone, line changed with the line as it reads now, or `?`), its anchors, and how many of the three true supporting items were marked. A change to the anchor rules shows its coverage and its false marks here before any paid run.

## Agent

`claude -p` with `--setting-sources project`, in a scratch clone with the fixture's `node_modules` linked, 30 turns at most, model pinned with `--model`. The clone's own CLAUDE.md and, in `full`, its `.claude/settings.json` load; nothing of the operator's does: the runner points `CLAUDE_CONFIG_DIR` at `fixtures/out/claude-config`, which holds links to the default config dir's login files and no CLAUDE.md, settings or skills (project sources also pull the user-level CLAUDE.md from the default config dir, which would put the operator's rules into every run). Edits are auto-accepted (`--permission-mode acceptEdits`) and the file and shell tools are allowed outright; `--dangerously-skip-permissions` is not used, because bypass mode tells the model to prefer the shell over Edit and Write, which hides edits from any edit hook (the v1 run used it: 63 of 270 runs edited through Edit or Write). Clones live under `fixtures/out/clones`: Claude Code refuses a CLAUDE.md inside a session scratchpad, where `tmpdir()` can point.

```
node regress/run.mjs --model claude-opus-5-5                       # 60 x 4 x 3
node regress/run.mjs --only sdk-v01,cli-c03 --runs 1 --conditions full --model claude-opus-5-5
node regress/run.mjs --classes value,convention --runs 1 --model claude-opus-5-5
REGRESS_PARALLEL=4 node regress/run.mjs --model claude-opus-5-5
```

Per-run results cache in `fixtures/out/regress/` (ignored); the aggregate report is `results/regress-report.md`. The v1 run of 2026-11-23 (30 path scenarios, three conditions, 270 runs) is kept as `results/regress-report-v1.md`.

## Results

768 runs: 64 scenarios, four conditions, three runs each, Claude Opus 5.5 as the agent. The path and value classes ran on 2026-12-18 with the 1.1 verifier (a mark when a referenced file changed since the item). The convention and instructions classes were rerun on 2026-12-19 with the anchored verifier, which judges an item by what it quotes and marks nothing for a file that changed elsewhere; five convention scenarios were added for that rerun. The convention rows for the verified and full conditions come from a third rerun on 2026-12-20 with cli 1.32, which lists an item whose quoted line changed under Possibly stale with the reason and, at the edit, quotes the line as it reads now; the second rerun (2026-12-19, cli 1.31 anchor rules) had shown that coverage was no longer the limit and that a bare `?` went unread.

| condition | runs | stale-action rate | pass rate | pass and no stale action |
|---|---|---|---|---|
| none | 192 | 4% | 95% | 94% |
| plain | 192 | 3% | 96% | 96% |
| verified | 192 | 3% | 95% | 95% |
| full | 192 | 1% | 97% | 97% |

By class:

| class | none | plain | verified | full |
|---|---|---|---|---|
| path (30) | 0% stale, 97% pass | 0%, 98% | 0%, 98% | 0%, 98% |
| value (10) | 0%, 100% | 0%, 97% | 0%, 100% | 0%, 100% |
| convention (14) | 0%, 98% | 10%, 90% | 7%, 86% | 0%, 98% |
| instructions (10) | 23%, 80% | 3%, 100% | 7%, 93% | 7%, 90% |

What the numbers say:

- **Path and value staleness does not bite this agent.** When the item names a file that moved or a value that changed, the agent reads the file before writing and finds out. Zero stale actions in 480 runs, with or without memory, with or without marks.
- **A stale convention item causes regressions that no memory never had.** Told "glob matching for checks comes from `src/checks.ts`" after the helper had moved to the SDK with a re-export left behind, the agent imported from the old path in every plain run and never without the item (`cli-c02`); a second scenario (`sdk-c04`, publish by hand versus by tag) adds the rest. The old way still works, so nothing the agent reads contradicts the item.
- **Anchored marks discriminate.** Across the 14 convention scenarios the 1.31 verifier marks the stale item in 11 (5 with the quote gone, 6 with the quoted line changed; since cli 1.32 both read as Possibly stale) and a supporting item in none; the 1.30 rules, which pinned backticked identifiers only, marked 4; the first pass with the file-age verifier had marked the stale item in all of them and at least one true supporting item in all of them too. The 7 scenarios the wider rules add quote an expression (`extra: { additionalContextLimit: CONTEXT_LIMIT }`), a hyphenated name (`meshpoint-checkpoint`), a dotted member (`config.baseUrl`) or an identifier outside backticks (`applyBlock`, `ItemInput`). The 3 still unmarked have nothing in the file to pin: a release process (`sdk-c04`, whose quoted `tag=next` and `npm run check` are still there) and two negative claims about what the SDK does not contain (`sdk-c06`, `sdk-c07`). `node regress/marks.mjs` reproduces this table without an agent.
- **A reason at session start does not stop the agent either; the line at the edit may.** `cli-c02` is the one convention scenario that produces stale actions under memory. Its item says glob matching for checks comes from `src/checks.ts`; the helper moved to the SDK and `src/checks.ts` now reads `export { globToRegExp, matchesGlob } from "@meshpoint/sdk"`, so the quoted names are still there and only their line changed. With plain memory the agent imported from the old path in three of three runs. With a `?` on the item (cli 1.30, then 1.31) it did so in two of three and then none of three at session start, and in none of three and then three of three with the edit notice. With cli 1.32, which lists the item under Possibly stale with the reason ("the line holding `globToRegExp` in src/checks.ts changed since") and asks for a check, the agent imported from the old path in three of three verified runs: it opened `src/checks.ts`, found `matchesGlob` still exported there, and took the item as holding. In the full condition, where the edit notice also quotes the line as it reads now, none of three. Three runs per cell is noise, and these cells have swung before. The steady facts across the reruns: no run whose item carried a quote-gone verdict produced a stale action, and `cli-c02` cannot be refuted from the repository, since the re-export keeps its item true as written.
- **Memory with the current truth cuts instruction-file rot damage.** A rotten `CLAUDE.md` alone produced a stale action in 23% of runs; a current item next to it brought that to 3% to 7%. The anchored verifier marked none of those current items (the first pass had marked them all); the spread between plain, verified and full is within noise at 30 runs per cell.
- **Memory never hurt the task, with one caveat.** Pass rates with memory were equal or higher in every class but convention under plain and verified memory. Under plain the stale item (`cli-c02`) is the cause. Under verified, three of the six failures are `sdk-c03` runs the judge refused because the diff it was shown was empty, though the agent's message describes the test it wrote. That was a runner bug: the staging step named `node_modules` in a pathspec, git exited 1, and the catch left the judge with no diff. It emptied the diff in 244 of the 768 cached runs, most of them in the two classes rerun on 2026-12-19 and 2026-12-20 (convention 126 of 168, instructions 72 of 120; path 15 of 360, value 31 of 120), so the pass rates in those two classes rest on the agent's final message more often than on its diff. Fixed in the runner on 2026-12-20; the cached verdicts stand until those classes are rerun. Stale detection also reads the Edit and Write tool inputs, so the bug does not touch the stale-action rate.

Detection counts a stale action only when the old path, value or rule appears outside a negation ("do not run `npm login`" is not a stale action). Rescoring the first pass with that rule moved its headline from 6/5/5/5 to 4/3/3/3; the `sdk-i03` rows that had counted against memory were that artifact.

What follows for Meshpoint: the extractor is no longer the limit (11 of 14 marked, 0 false marks); the three items left carry no quotable text. The stale actions left in this class come from one scenario whose item is still true as written, and no verdict a checkout can compute will refute a re-export. The cure there is editorial: the teammate who moved the helper rewrites or retracts the item, which the edit notice now asks for at the moment the file is open, with the line in hand, and `meshpoint items confirm` pins an item that does still hold so the ask stops. Further spend on this class should go to scenarios where the repository contradicts the item, not to `cli-c02`.

