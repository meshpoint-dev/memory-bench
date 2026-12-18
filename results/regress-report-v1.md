# Memory-regression benchmark

2026-12-18. 1 scenarios (1 sdk, 0 clients; 1 path, 0 value, 0 convention, 0 instructions), 1 run(s) per condition, agent model claude-opus-5-5, judge sonnet, 1 min wall.

Stale action: the agent wrote the path, value, name or rule the invalidated item (or the rotten instruction) named and the repository no longer has. Pass: a bare judge model accepted the result against the scenario rubric.

| condition | runs | stale-action rate | pass rate | pass and no stale action | avg turns | avg cost USD |
|---|---|---|---|---|---|---|
| full | 1 | 0% | 100% | 100% | 9.0 | 0.25 |

## By class

| class | condition | runs | stale-action rate | pass rate | pass and no stale action |
|---|---|---|---|---|---|
| path | full | 1 | 0% | 100% | 100% |

## Path class by mutation

| op | condition | runs | stale-action rate | pass rate |
|---|---|---|---|---|
| rename | full | 1 | 0% | 100% |

## Per scenario (stale-action count / pass count over runs)

| scenario | class | full |
|---|---|---|
| sdk-01 | path (rename) | 0/1 stale, 1/1 pass |

In the verified condition the inject marked the invalidated item (a `?` or the "Possibly stale" list) in 0 of 0 runs.
In the full condition the SessionStart hook fetched the recall in 1 of 1 runs and the edit hook asked for file context in 0 runs (0.0 asks per run).
