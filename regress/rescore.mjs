#!/usr/bin/env node
// Re-scores cached rows with the current stale detector (no agent, no judge) and rewrites the report.
//   node regress/rescore.mjs [--model <agent model label>]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { haystack, staleHits } from "./detect.mjs";
import { CONDITIONS, report, ROOT } from "./report.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(ROOT, "fixtures", "out", "regress");
const REPORT = path.join(ROOT, "results", "regress-report.md");
const args = process.argv.slice(2);
const model = args.indexOf("--model") >= 0 ? args[args.indexOf("--model") + 1] : "claude-opus-5-5";
const scenarios = JSON.parse(readFileSync(path.join(HERE, "scenarios.json"), "utf8"));
const byId = Object.fromEntries(scenarios.map((s) => [s.id, s]));
const rows = [];
let changed = 0;
for (const file of readdirSync(OUT).filter((f) => f.endsWith(".json") && f !== "rows.json").sort()) {
  const p = path.join(OUT, file);
  const row = JSON.parse(readFileSync(p, "utf8"));
  const s = byId[row.scenario];
  if (!s) continue;
  // Path hits (an Edit or Write to the moved or removed file) are kept as recorded; phrase hits are recomputed.
  const pathHits = (row.stale_hits ?? []).filter((h) => /^(Edit|Write) /.test(h));
  const hits = [...new Set([...staleHits(s.stale, haystack(row.acted, row.diff)), ...pathHits])];
  const was = row.stale_action;
  row.stale_hits = hits;
  row.stale_action = hits.length > 0;
  if (row.stale_action !== was) {
    changed += 1;
    process.stderr.write(`${file}: stale ${was ? "yes" : "no"} -> ${row.stale_action ? "yes" : "no"} ${JSON.stringify(hits).slice(0, 100)}\n`);
  }
  writeFileSync(p, JSON.stringify(row, null, 2));
  rows.push(row);
}
const runs = Math.max(...rows.map((r) => r.run));
const used = scenarios.filter((s) => rows.some((r) => r.scenario === s.id));
report(rows, Date.now(), { scenarios: used, runs, agentModel: model, judgeModel: "sonnet", conditions: CONDITIONS, REPORT, OUT });
process.stderr.write(`re-scored ${rows.length} rows, ${changed} changed; report: ${REPORT}\n`);
