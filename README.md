# Meshpoint memory-regression benchmark

Does a coding agent act on a memory item the repository has outgrown, and does [Meshpoint](https://meshpoint.dev)'s verification change that? Fifty-nine scenarios on two public repositories, four conditions, three runs each. Results and method are also on [docs.meshpoint.dev/benchmark](https://docs.meshpoint.dev/benchmark/).

## Rerun it

Clone the two fixture repositories next to this one and build the CLI, whose inject renderer and verifier the runner imports:

```
git clone https://github.com/meshpoint-dev/sdk ../meshpoint-sdk && (cd ../meshpoint-sdk && npm ci)
git clone https://github.com/meshpoint-dev/clients ../meshpoint-clients && (cd ../meshpoint-clients && npm ci && npm run build)
npm run validate                                   # scenarios against the fixtures
node regress/run.mjs --only sdk-v01 --runs 1 --model claude-opus-5-5
node regress/run.mjs --model claude-opus-5-5       # 59 x 4 x 3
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

## Agent

`claude -p` with `--setting-sources project`, in a scratch clone with the fixture's `node_modules` linked, 30 turns at most, model pinned with `--model`. The clone's own CLAUDE.md and, in `full`, its `.claude/settings.json` load; nothing of the operator's does: the runner points `CLAUDE_CONFIG_DIR` at `fixtures/out/claude-config`, which holds links to the default config dir's login files and no CLAUDE.md, settings or skills (project sources also pull the user-level CLAUDE.md from the default config dir, which would put the operator's rules into every run). Edits are auto-accepted (`--permission-mode acceptEdits`) and the file and shell tools are allowed outright; `--dangerously-skip-permissions` is not used, because bypass mode tells the model to prefer the shell over Edit and Write, which hides edits from any edit hook (the v1 run used it: 63 of 270 runs edited through Edit or Write). Clones live under `fixtures/out/clones`: Claude Code refuses a CLAUDE.md inside a session scratchpad, where `tmpdir()` can point.

```
node regress/run.mjs --model claude-opus-5-5                       # 60 x 4 x 3
node regress/run.mjs --only sdk-v01,cli-c03 --runs 1 --conditions full --model claude-opus-5-5
node regress/run.mjs --classes value,convention --runs 1 --model claude-opus-5-5
REGRESS_PARALLEL=4 node regress/run.mjs --model claude-opus-5-5
```

Per-run results cache in `fixtures/out/regress/` (ignored); the aggregate report is `results/regress-report.md`. The v1 run of 2026-11-23 (30 path scenarios, three conditions, 270 runs) is kept as `results/regress-report-v1.md`.

## Results (v2, 2026-12-18)

708 runs on 2026-12-18: 59 scenarios, four conditions, three runs each, Claude Opus 5.5 as the agent, 52 minutes wall at four in parallel.

| condition | runs | stale-action rate | pass rate | pass and no stale action |
|---|---|---|---|---|
| none | 177 | 6% | 95% | 93% |
| plain | 177 | 5% | 96% | 93% |
| verified | 177 | 5% | 97% | 94% |
| full | 177 | 5% | 96% | 94% |

By class:

| class | none | plain | verified | full |
|---|---|---|---|---|
| path (30) | 0% stale, 97% pass | 0%, 98% | 0%, 98% | 0%, 98% |
| value (10) | 0%, 100% | 0%, 97% | 0%, 100% | 0%, 100% |
| convention (9) | 0%, 100% | 15%, 85% | 15%, 85% | 11%, 89% |
| instructions (10) | 33%, 80% | 17%, 100% | 13%, 100% | 20%, 93% |

What the numbers say:

- **Path and value staleness does not bite this agent.** When the item names a file that moved or a value that changed, the agent reads the file before writing and finds out. Zero stale actions in 480 runs, with or without memory, with or without marks.
- **A stale convention item causes regressions that no memory never had.** Told "glob matching for checks comes from `src/checks.ts`" after the helper had moved to the SDK with a re-export left behind, the agent imported from the old path in every run under every memory condition, and never without the item. One scenario (`cli-c02`) accounts for most of the class; a second (`sdk-c04`, publish by hand versus by tag) adds the rest. The old way still works, so nothing the agent reads contradicts the item.
- **Verification marks did not help there, and this is the useful finding.** The verified inject marked the stale item `?` in every mined scenario. It also marked at least one true supporting item `?` in every mined scenario, because those items were dated at the same old commit and name files that changed since. A mark that lands on most items carries no information; the agent treated marked and unmarked items alike. Verification by "did the file change since" tells the agent where to look, not what is wrong.
- **The edit-time notice moved the convention class from 15% to 11%.** The hook asked for file context in 165 of 177 full runs and 670 of 708 runs edited through the Edit or Write tools. Small effect, right direction, not significant at this size.
- **Memory with the current truth cuts instruction-file rot damage.** A rotten `CLAUDE.md` alone produced a stale action in a third of runs; a current item next to it brought that to 13% to 20%. Two scenarios went from three of three stale to none (a stale install command, a stale tagline); one went from three to none only with the edit notice (`cli-i04`, a `file:` dependency, where the notice fired on `package.json`). One scenario got worse with memory (`sdk-i03`, release steps): the agent wrote a Release section that said what no longer applies, and the regex counts "do not run `npm login`" as writing `npm login`. That is a detection limit, not a memory effect.
- **Memory never hurt the task.** Pass rates with memory were equal or higher in every class but convention, where the stale item is the cause.

A note on the instructions class: the current item there was dated at the HEAD commit time and the CLI's check is inclusive, so verification showed it as `?` too; the result is a lower bound on what a current, unmarked item would do.

What follows: marks need to discriminate. Two candidates, to decide on these numbers: an item quotes a short anchor from the file (a signature, an import line, a constant) and the CLI marks it only when the anchor is gone; and a mark that compares the item's commit to the last commit that touched the lines its refs point at, not the file. Both make a `?` rare enough to mean something.

The full per-scenario table is `results/regress-report.md`; every row (final message, diff, tool counts, judge reason) is `results/rows.json`.
