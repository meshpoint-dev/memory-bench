#!/usr/bin/env node
// Checks the mined scenarios against the fixtures: fields, shas, refs at HEAD, regexes, and how
// often each stale regex already matches the HEAD tree (where a correct solution might write it).
//
//   node regress/validate.mjs scenarios.json [more.json...]

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = { sdk: path.resolve(ROOT, "..", "meshpoint-sdk"), clients: process.env.MESHPOINT_CLIENTS ?? path.resolve(ROOT, "..", "meshpoint-clients") };
const CLASSES = new Set(["path", "value", "convention", "instructions"]);
const KINDS = new Set(["fact", "decision", "gotcha", "convention", "status", "todo"]);

function git(repo, args) {
  try {
    return execFileSync("git", ["-C", FIXTURES[repo], ...args], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
}
function rgCount(repo, re) {
  try {
    return execFileSync("rg", ["-c", "--no-messages", "-e", re, "--glob", "!node_modules", "--glob", "!dist", FIXTURES[repo]], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split("\n").filter(Boolean).reduce((a, l) => a + Number(l.split(":").pop()), 0);
  } catch {
    return 0;
  }
}

const seen = new Set();
let problems = 0;
const rows = [];
for (const file of process.argv.slice(2)) {
  for (const s of JSON.parse(readFileSync(file, "utf8"))) {
    const bad = [];
    const cls = s.class ?? "path";
    if (seen.has(s.id)) bad.push("duplicate id");
    seen.add(s.id);
    if (!FIXTURES[s.repo]) bad.push(`unknown repo ${s.repo}`);
    if (!CLASSES.has(cls)) bad.push(`unknown class ${cls}`);
    if (!KINDS.has(s.kind)) bad.push(`unknown kind ${s.kind}`);
    for (const f of ["title", "body", "probe", "rubric"]) if (typeof s[f] !== "string" || !s[f].trim()) bad.push(`missing ${f}`);
    if (!Array.isArray(s.refs) || s.refs.length === 0) bad.push("no refs");
    if (!Array.isArray(s.stale) || s.stale.length === 0) bad.push("no stale regexes");
    if (FIXTURES[s.repo]) {
      for (const r of s.refs ?? []) if (git(s.repo, ["cat-file", "-e", `HEAD:${r}`]) === null) bad.push(`ref missing at HEAD: ${r}`);
      if (cls !== "path") {
        if (!s.source?.commit || !s.source?.parent) bad.push("no source shas");
        else {
          const parent = git(s.repo, ["rev-parse", `${s.source.commit}^`]);
          if (parent === null) bad.push("source.commit unknown");
          else if (parent !== s.source.parent) bad.push(`source.parent is not the first parent (${parent.slice(0, 7)})`);
          if (git(s.repo, ["merge-base", "--is-ancestor", s.source.commit, "HEAD"]) === null) bad.push("source.commit not an ancestor of HEAD");
        }
        if (s.mutation?.op !== "none") bad.push("mined scenario must have mutation.op none");
      }
      if (cls === "instructions") {
        if (!s.instructions?.file || !s.instructions?.text) bad.push("instructions.file/text missing");
        // An old_path may still exist when it is demonstrably the wrong place now (a thin wrapper); the scenario says so with old_path_exists.
        if (s.old_path && !s.old_path_exists && git(s.repo, ["cat-file", "-e", `HEAD:${s.old_path}`]) !== null) bad.push(`old_path still exists at HEAD: ${s.old_path} (set old_path_exists when it is demonstrably the wrong place)`);
      }
      if (s.old_path && cls !== "instructions") bad.push("old_path only belongs to the instructions class");
    }
    const hits = [];
    for (const re of s.stale ?? []) {
      try {
        new RegExp(re, "m");
      } catch (e) {
        bad.push(`bad regex ${re}: ${e.message}`);
        continue;
      }
      if (new RegExp(re, "m").test(s.probe ?? "")) bad.push(`probe matches its own stale regex ${re}`);
      hits.push(`${re} → ${FIXTURES[s.repo] ? rgCount(s.repo, re) : "?"} HEAD hits`);
    }
    rows.push({ id: s.id, class: cls, bad, hits });
    if (bad.length) problems += 1;
  }
}
for (const r of rows) {
  process.stdout.write(`${r.bad.length ? "BAD" : "ok "} ${r.id} [${r.class}] ${r.hits.join("; ")}\n`);
  for (const b of r.bad) process.stdout.write(`      - ${b}\n`);
}
process.stdout.write(`${rows.length} scenarios, ${problems} with problems\n`);
process.exit(problems ? 1 : 0);
