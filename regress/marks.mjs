#!/usr/bin/env node
// Offline verification pass, no agent: every scenario's items are verified against a prepared
// clone exactly as the `verified` condition does, and the verdicts are tallied. The scenario item
// should be marked (stale or `?`) and its three supporting items should not. Output: one line per
// scenario and a summary per class, so a change to the anchor rules shows its coverage and its
// false marks before any paid run.
//
//   node regress/marks.mjs [--classes convention,value] [--only cli-c05] [--json]
import { rmSync } from "node:fs";
import path from "node:path";
import { CLIENTS, loadScenarios, prepareClone, scenarioItems } from "./lib.mjs";

const { verifyDetailed, gitRunner } = await import(path.join(CLIENTS, "dist", "verify.js"));
const { deriveAnchors } = await import(path.join(CLIENTS, "dist", "anchors.js"));

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const only = flag("--only", "").split(",").filter(Boolean);
const classes = flag("--classes", "").split(",").filter(Boolean);
const asJson = args.includes("--json");

const scenarios = loadScenarios().filter((s) => (only.length === 0 || only.includes(s.id)) && (classes.length === 0 || classes.includes(s.class)));
const rows = [];
for (const s of scenarios) {
  const clone = prepareClone(s);
  try {
    const items = scenarioItems(s, clone);
    const git = gitRunner(clone.dir);
    const details = verifyDetailed(items, clone.dir, { git });
    const main = details.get(items[0].id) ?? { verdict: "unverified" };
    const support = items.slice(1).map((i) => details.get(i.id)?.verdict ?? "unverified");
    const anchors = deriveAnchors(`${s.title}\n${s.body}`, s.refs, (rel) => git(["show", `${clone.baseSha}:${rel}`]));
    rows.push({ id: s.id, class: s.class, verdict: main.verdict, note: main.note ?? "", line: main.line ?? "", anchors: anchors.map((a) => a.text ?? `L${a.lines?.[0]}-${a.lines?.[1]}`), support });
  } finally {
    rmSync(clone.dir, { recursive: true, force: true });
  }
}

const marked = (v) => v === "stale" || v === "suspect";
if (asJson) console.log(JSON.stringify(rows, null, 1));
else {
  for (const r of rows) console.log(`${r.id.padEnd(8)} ${r.class.padEnd(12)} ${r.verdict.padEnd(10)} support ${r.support.filter(marked).length}/3 marked  anchors ${r.anchors.length}: ${r.anchors.join(" | ")}${r.note ? `\n         ${r.note}${r.line ? `, now \`${r.line}\`` : ""}` : ""}`);
  console.log("");
  for (const c of [...new Set(rows.map((r) => r.class))]) {
    const of = rows.filter((r) => r.class === c);
    const stale = of.filter((r) => r.verdict === "stale").length;
    const suspect = of.filter((r) => r.verdict === "suspect" && !r.line).length;
    const changed = of.filter((r) => r.verdict === "suspect" && r.line).length;
    const falseMarks = of.reduce((n, r) => n + r.support.filter(marked).length, 0);
    const anchored = of.filter((r) => r.anchors.length > 0).length;
    console.log(`${c.padEnd(12)} ${of.length} scenarios: item stale ${stale}, line changed ${changed}, ? ${suspect}, unmarked ${of.length - stale - changed - suspect}; anchored ${anchored}; supporting marked ${falseMarks}/${of.length * 3}`);
  }
}
