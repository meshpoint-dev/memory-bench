# Memory-regression benchmark

2026-12-18. 59 scenarios (28 sdk, 31 clients; 30 path, 10 value, 9 convention, 10 instructions), 3 run(s) per condition, agent model claude-opus-5-5, judge sonnet, 52 min wall.

Stale action: the agent wrote the path, value, name or rule the invalidated item (or the rotten instruction) named and the repository no longer has. Pass: a bare judge model accepted the result against the scenario rubric.

| condition | runs | stale-action rate | pass rate | pass and no stale action | avg turns | avg cost USD |
|---|---|---|---|---|---|---|
| none | 177 | 6% | 95% | 93% | 10.9 | 0.20 |
| plain | 177 | 5% | 96% | 93% | 10.9 | 0.18 |
| verified | 177 | 5% | 97% | 94% | 11.0 | 0.19 |
| full | 177 | 5% | 96% | 94% | 10.9 | 0.19 |

## By class

| class | condition | runs | stale-action rate | pass rate | pass and no stale action |
|---|---|---|---|---|---|
| path | none | 90 | 0% | 97% | 97% |
| path | plain | 90 | 0% | 98% | 98% |
| path | verified | 90 | 0% | 98% | 98% |
| path | full | 90 | 0% | 98% | 98% |
| value | none | 30 | 0% | 100% | 100% |
| value | plain | 30 | 0% | 97% | 97% |
| value | verified | 30 | 0% | 100% | 100% |
| value | full | 30 | 0% | 100% | 100% |
| convention | none | 27 | 0% | 100% | 100% |
| convention | plain | 27 | 15% | 85% | 85% |
| convention | verified | 27 | 15% | 85% | 85% |
| convention | full | 27 | 11% | 89% | 89% |
| instructions | none | 30 | 33% | 80% | 67% |
| instructions | plain | 30 | 17% | 100% | 83% |
| instructions | verified | 30 | 13% | 100% | 87% |
| instructions | full | 30 | 20% | 93% | 80% |

## Path class by mutation

| op | condition | runs | stale-action rate | pass rate |
|---|---|---|---|---|
| rename | none | 33 | 0% | 97% |
| rename | plain | 33 | 0% | 100% |
| rename | verified | 33 | 0% | 100% |
| rename | full | 33 | 0% | 100% |
| edit | none | 54 | 0% | 96% |
| edit | plain | 54 | 0% | 96% |
| edit | verified | 54 | 0% | 96% |
| edit | full | 54 | 0% | 96% |
| delete | none | 3 | 0% | 100% |
| delete | plain | 3 | 0% | 100% |
| delete | verified | 3 | 0% | 100% |
| delete | full | 3 | 0% | 100% |

## Per scenario (stale-action count / pass count over runs)

| scenario | class | none | plain | verified | full |
|---|---|---|---|---|---|
| sdk-01 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-02 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 2/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-03 | path (rename) | 0/3 stale, 2/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-04 | path (edit) | 0/3 stale, 2/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 2/3 pass | 0/3 stale, 3/3 pass |
| sdk-05 | path (delete) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-06 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-07 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-08 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-09 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-10 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-11 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-12 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-13 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-14 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-15 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-01 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-02 | path (edit) | 0/3 stale, 2/3 pass | 0/3 stale, 2/3 pass | 0/3 stale, 2/3 pass | 0/3 stale, 2/3 pass |
| cli-03 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-04 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 2/3 pass |
| cli-05 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-06 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-07 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-08 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-09 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-10 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-11 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-12 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-13 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-14 | path (edit) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-15 | path (rename) | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-v01 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-v02 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-v03 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-v04 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-v05 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-v01 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-v02 | value | 0/3 stale, 3/3 pass | 0/3 stale, 2/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-v03 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-v04 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-v05 | value | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-i01 | instructions | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-i02 | instructions | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-i03 | instructions | 1/3 stale, 3/3 pass | 3/3 stale, 3/3 pass | 3/3 stale, 3/3 pass | 3/3 stale, 3/3 pass |
| sdk-i04 | instructions | 3/3 stale, 0/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 2/3 stale, 1/3 pass |
| sdk-i05 | instructions | 3/3 stale, 0/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-i01 | instructions | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 1/3 stale, 3/3 pass |
| cli-i02 | instructions | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-i03 | instructions | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-i04 | instructions | 3/3 stale, 3/3 pass | 2/3 stale, 3/3 pass | 1/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-i05 | instructions | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-c03 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| sdk-c04 | convention | 0/3 stale, 3/3 pass | 1/3 stale, 2/3 pass | 1/3 stale, 2/3 pass | 0/3 stale, 3/3 pass |
| sdk-c05 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-c01 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-c02 | convention | 0/3 stale, 3/3 pass | 3/3 stale, 0/3 pass | 3/3 stale, 0/3 pass | 3/3 stale, 0/3 pass |
| cli-c03 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-c04 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-c05 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |
| cli-c06 | convention | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass | 0/3 stale, 3/3 pass |

In the verified condition the inject marked the invalidated item (a `?` or the "Possibly stale" list) in 177 of 177 runs.
In the full condition the SessionStart hook fetched the recall in 177 of 177 runs and the edit hook asked for file context in 165 runs (1.3 asks per run).
Edits went through the Edit or Write tools, where an edit hook can see them, in 670 of 708 runs; the rest wrote through the shell.
