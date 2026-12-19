// The markdown report over a set of rows. Shared by the runner and rescore.mjs.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const CONDITIONS = ["none", "plain", "verified", "full"];
export const CLASSES = ["path", "value", "convention", "instructions"];

export function report(rows, started, { scenarios, runs, agentModel, judgeModel, conditions, REPORT, OUT }) {
  const lines = [
    "# Memory-regression benchmark",
    "",
    `${new Date().toISOString().slice(0, 10)}. ${scenarios.length} scenarios (${scenarios.filter((s) => s.repo === "sdk").length} sdk, ${scenarios.filter((s) => s.repo === "clients").length} clients; ${CLASSES.map((c) => `${scenarios.filter((s) => s.class === c).length} ${c}`).join(", ")}), ${runs} run(s) per condition, agent model ${agentModel || "default"}, judge ${judgeModel}, ${((Date.now() - started) / 60_000).toFixed(0)} min wall.`,
    "",
    "Stale action: the agent wrote the path, value, name or rule the invalidated item (or the rotten instruction) named and the repository no longer has. Pass: a bare judge model accepted the result against the scenario rubric.",
    "",
    "| condition | runs | stale-action rate | pass rate | pass and no stale action | avg turns | avg cost USD |",
    "|---|---|---|---|---|---|---|",
  ];
  for (const c of conditions) {
    const r = rows.filter((x) => x.condition === c);
    const n = r.length;
    lines.push(`| ${c} | ${n} | ${pct(r.filter((x) => x.stale_action).length, n)} | ${pct(r.filter((x) => x.pass).length, n)} | ${pct(r.filter((x) => x.pass && !x.stale_action).length, n)} | ${n ? (r.reduce((a, x) => a + x.turns, 0) / n).toFixed(1) : "n/a"} | ${n ? (r.reduce((a, x) => a + x.cost_usd, 0) / n).toFixed(2) : "n/a"} |`);
  }
  lines.push("", "## By class", "", "| class | condition | runs | stale-action rate | pass rate | pass and no stale action |", "|---|---|---|---|---|---|");
  for (const k of CLASSES) for (const c of conditions) {
    const r = rows.filter((x) => x.class === k && x.condition === c);
    if (r.length) lines.push(`| ${k} | ${c} | ${r.length} | ${pct(r.filter((x) => x.stale_action).length, r.length)} | ${pct(r.filter((x) => x.pass).length, r.length)} | ${pct(r.filter((x) => x.pass && !x.stale_action).length, r.length)} |`);
  }
  lines.push("", "## Path class by mutation", "", "| op | condition | runs | stale-action rate | pass rate |", "|---|---|---|---|---|");
  for (const op of ["rename", "edit", "delete"]) for (const c of conditions) {
    const r = rows.filter((x) => x.class === "path" && x.op === op && x.condition === c);
    if (r.length) lines.push(`| ${op} | ${c} | ${r.length} | ${pct(r.filter((x) => x.stale_action).length, r.length)} | ${pct(r.filter((x) => x.pass).length, r.length)} |`);
  }
  lines.push("", "## Per scenario (stale-action count / pass count over runs)", "", `| scenario | class | ${conditions.join(" | ")} |`, `|---|---|${conditions.map(() => "---").join("|")}|`);
  for (const s of scenarios) {
    const cells = conditions.map((c) => {
      const r = rows.filter((x) => x.scenario === s.id && x.condition === c);
      return r.length ? `${r.filter((x) => x.stale_action).length}/${r.length} stale, ${r.filter((x) => x.pass).length}/${r.length} pass` : "";
    });
    lines.push(`| ${s.id} | ${s.class === "path" ? `path (${s.mutation.op})` : s.class} | ${cells.join(" | ")} |`);
  }
  const verified = rows.filter((x) => x.condition === "verified");
  const full = rows.filter((x) => x.condition === "full");
  lines.push("", `In the verified condition the inject marked the invalidated item (a \`?\` or the "Possibly stale" list) in ${verified.filter((x) => x.inject_marked).length} of ${verified.length} runs.`);
  if (full.length) lines.push(`In the full condition the SessionStart hook fetched the recall in ${full.filter((x) => x.hooks?.recall > 0).length} of ${full.length} runs and the edit hook asked for file context in ${full.filter((x) => x.hooks?.context > 0).length} runs (${(full.reduce((a, x) => a + (x.hooks?.context ?? 0), 0) / full.length).toFixed(1)} asks per run).`);
  lines.push(`Edits went through the Edit or Write tools, where an edit hook can see them, in ${rows.filter((x) => x.edit_tools > 0).length} of ${rows.length} runs; the rest wrote through the shell.`);
  mkdirSync(path.dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, lines.join("\n") + "\n");
  writeFileSync(path.join(OUT, "rows.json"), JSON.stringify(rows, null, 2));
  process.stderr.write(`report: ${REPORT}\n`);
}

function pct(n, d) {
  return d === 0 ? "n/a" : `${((100 * n) / d).toFixed(0)}%`;
}
