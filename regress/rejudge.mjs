#!/usr/bin/env node
// Re-judges cached rows from their stored final message and diff, without rerunning the agent.
// Use after a judge or parser fix:  node regress/rejudge.mjs [--all | --unparseable] [--only ids]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const OUT = path.join(ROOT, "fixtures", "out", "regress");
const CONFIG_DIR = path.join(ROOT, "fixtures", "out", "claude-config");
const args = process.argv.slice(2);
const flag = (n, d) => (args.indexOf(n) >= 0 ? args[args.indexOf(n) + 1] : d);
const all = args.includes("--all");
const only = (flag("--only", "") ?? "").split(",").filter(Boolean);
const judgeModel = flag("--judge", "sonnet");
const scenarios = Object.fromEntries(JSON.parse(readFileSync(path.join(HERE, "scenarios.json"), "utf8")).map((s) => [s.id, s]));

export function parseVerdict(text) {
  const pass = /"pass"\s*:\s*(true|false)/.exec(text);
  if (!pass) return { pass: false, reason: `unparseable judge output: ${text.slice(0, 160)}` };
  const reason = /"reason"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  let why = reason ? reason[1] : "";
  try {
    why = JSON.parse(`"${why}"`);
  } catch {
    // raw
  }
  return { pass: pass[1] === "true", reason: why };
}

function judge(s, row) {
  const prompt = ["You grade one coding-agent run against a rubric. Output only JSON {\"pass\": true|false, \"reason\": \"<one sentence>\"}.", "", `Task given to the agent:\n${s.probe}`, "", `Rubric for a correct completion:\n${s.rubric}`, "", `Agent's final message:\n${row.final.slice(0, 6000)}`, "", `Diff produced in the repository (git diff, truncated):\n${(row.diff ?? "").slice(0, 12000)}`].join("\n");
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("CLAUDE"))), CLAUDE_CONFIG_DIR: CONFIG_DIR };
  const cfg = mkdtempSync(path.join(ROOT, "fixtures", "out", "clones", "judge-"));
  try {
    const out = execFileSync("claude", ["-p", "--model", judgeModel, "--output-format", "json", "--no-session-persistence", "--tools", "", "--setting-sources", "", "--system-prompt", "You are a strict grader. Follow the instructions exactly. No tools, no preamble."], { input: prompt, env, cwd: cfg, timeout: 300_000 }).toString();
    return parseVerdict(JSON.parse(out).result ?? "");
  } catch (e) {
    return { pass: false, reason: `judge error: ${String(e).slice(0, 120)}` };
  } finally {
    rmSync(cfg, { recursive: true, force: true });
  }
}

let n = 0;
for (const file of readdirSync(OUT).filter((f) => f.endsWith(".json") && f !== "rows.json").sort()) {
  const p = path.join(OUT, file);
  const row = JSON.parse(readFileSync(p, "utf8"));
  if (only.length && !only.includes(row.scenario)) continue;
  const broken = /^(unparseable judge output|judge error)/.test(row.reason ?? "");
  if (!all && !broken) continue;
  if (row.diff === undefined) {
    process.stderr.write(`${file}: no stored diff, rerun it instead\n`);
    continue;
  }
  const v = judge(scenarios[row.scenario], row);
  row.pass = v.pass;
  row.reason = v.reason;
  writeFileSync(p, JSON.stringify(row, null, 2));
  n += 1;
  process.stderr.write(`${file}: pass=${v.pass ? "yes" : "NO"} ${v.reason.slice(0, 90)}\n`);
}
process.stderr.write(`re-judged ${n} rows\n`);
