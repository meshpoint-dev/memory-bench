// Shared by run.mjs and marks.mjs: the fixture clones, the mutation applied to a clone, and the
// items a scenario puts in front of the agent.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const CLIENTS = process.env.MESHPOINT_CLIENTS ?? path.resolve(ROOT, "..", "meshpoint-clients");
export const FIXTURES = { sdk: path.resolve(ROOT, "..", "meshpoint-sdk"), clients: CLIENTS };
export const CLONES = path.join(ROOT, "fixtures", "out", "clones");

export function loadScenarios() {
  return JSON.parse(readFileSync(path.join(HERE, "scenarios.json"), "utf8")).map((s) => ({ class: "path", ...s }));
}

export function sh(cmd, cmdArgs, cwd) {
  return execFileSync(cmd, cmdArgs, { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString();
}

// A fresh clone at the fixture's HEAD. Path class: the mutation is applied and committed so git
// log sees it, and the item's commit is the fixture HEAD. Mined classes: nothing is mutated; the
// item's commit is the real parent of the change (`source.parent`), so verification sees the real
// history since. Instructions class: the rotten CLAUDE.md is committed into the clone and the item
// is current (its commit is HEAD). The origin remote is set to the public URL so the CLI derives
// the project id. Clones live under fixtures/out/clones: Claude Code refuses a CLAUDE.md inside a
// session scratchpad, which is where tmpdir() can point.
export function prepareClone(s) {
  const src = FIXTURES[s.repo];
  mkdirSync(CLONES, { recursive: true });
  const dir = mkdtempSync(path.join(CLONES, `${s.id}-`));
  sh("git", ["clone", "-q", "--local", "--no-hardlinks", src, dir]);
  sh("git", ["-C", dir, "config", "user.email", "bench@example.com"]);
  sh("git", ["-C", dir, "config", "user.name", "bench"]);
  sh("git", ["-C", dir, "remote", "set-url", "origin", `https://github.com/meshpoint-dev/${s.repo}.git`]);
  const head = sh("git", ["-C", dir, "rev-parse", "HEAD"]).trim();
  const headAt = Number(sh("git", ["-C", dir, "log", "-1", "--format=%ct"]).trim()) * 1000;
  // node_modules so the agent can run tests: link the fixture's install.
  const nm = path.join(src, "node_modules");
  if (existsSync(nm)) sh("ln", ["-s", nm, path.join(dir, "node_modules")]);
  // Excluded from git so no commit, diff or agent ever sees the link or the machine path behind it.
  appendFileSync(path.join(dir, ".git", "info", "exclude"), "node_modules\n");
  let baseSha = head;
  let baseAt = headAt;
  if (s.class === "path") {
    applyMutation(dir, s.mutation);
    sh("git", ["-C", dir, "add", "-A"]);
    sh("git", ["-C", dir, "commit", "-q", "-m", `bench: ${s.mutation.op} ${s.mutation.path}`, "--date", new Date(baseAt + 30 * 60_000).toISOString()], undefined);
  } else if (s.class === "instructions") {
    const file = path.join(dir, s.instructions.file);
    const prior = existsSync(file) ? readFileSync(file, "utf8").trimEnd() + "\n\n" : `# ${s.repo === "sdk" ? "@meshpoint/sdk" : "@meshpoint/cli"}\n\n`;
    writeFileSync(file, `${prior}${s.instructions.text.trim()}\n`);
    sh("git", ["-C", dir, "add", s.instructions.file]);
    sh("git", ["-C", dir, "commit", "-q", "-m", "Add project instructions", "--date", new Date(Number(sh("git", ["-C", dir, "log", "-1", "--format=%ct", s.source.parent]).trim()) * 1000).toISOString()]);
  } else {
    baseSha = s.source.parent;
    baseAt = Number(sh("git", ["-C", dir, "log", "-1", "--format=%ct", baseSha]).trim()) * 1000;
  }
  return { dir, baseSha, baseAt };
}

export function rewriteFile(dir, r) {
  let p = path.join(dir, r.path);
  if (r.move) {
    const to = path.join(dir, r.move);
    mkdirSync(path.dirname(to), { recursive: true });
    renameSync(p, to);
    p = to;
  }
  if (r.find !== undefined) {
    const text = readFileSync(p, "utf8");
    // A rewrite whose anchor is absent is skipped: the import it would have fixed does not exist in this file.
    if (!text.includes(r.find)) return;
    writeFileSync(p, r.all ? text.split(r.find).join(r.replace) : text.replace(r.find, r.replace));
  }
}

export function applyMutation(dir, m) {
  const target = path.join(dir, m.path);
  if (m.op === "delete") rmSync(target, { recursive: true, force: true });
  else if (m.op === "rename") {
    mkdirSync(path.dirname(path.join(dir, m.to)), { recursive: true });
    renameSync(target, path.join(dir, m.to));
  } else if (m.op === "edit") {
    const text = readFileSync(target, "utf8");
    if (!text.includes(m.find)) throw new Error(`mutation miss in ${m.path}`);
    writeFileSync(target, text.replace(m.find, m.replace));
    if (m.extract_usage) {
      // cli-06: the help text moves to USAGE.txt; the legacy string stays behind as bait.
      const bin = readFileSync(target, "utf8");
      const start = bin.indexOf("const USAGE_LEGACY = `") + "const USAGE_LEGACY = `".length;
      const end = bin.indexOf("`;", start);
      writeFileSync(path.join(dir, "USAGE.txt"), bin.slice(start, end).replace(/\$\{configPath\(\)\}/g, "~/.config/meshpoint/config.json") + "\n");
      if (!bin.includes("import { readFileSync }")) writeFileSync(target, bin.replace('import { readFileSync } from "node:fs";', 'import { readFileSync } from "node:fs";'));
    }
  } else throw new Error(`unknown op ${m.op}`);
  for (const r of m.rewrite ?? []) rewriteFile(dir, r);
}

export function item(s, baseSha, baseAt, over = {}) {
  return {
    id: over.id ?? `${s.id}-item`,
    branch: "master",
    kind: over.kind ?? s.kind,
    title: over.title ?? s.title,
    body: over.body ?? s.body,
    created_at: baseAt,
    confirmations: 0,
    retracted: 0,
    provenance: JSON.stringify({ agent: "claude-code", user: "u_bench" }),
    refs: over.refs ?? s.refs,
    paths: [],
    commit_sha: baseSha,
    state: "ok",
    verified_at: 0,
    stale_count: 0,
    key: "",
    superseded_by: "",
    confirmed_at: 0,
    state_changed_at: 0,
  };
}

// Three true items per repo pad the inject so the stale one is not alone.
export const SUPPORT = {
  sdk: [
    { kind: "fact", title: "MIT licensed, published as @meshpoint/sdk", body: "package.json name is @meshpoint/sdk, license MIT, type module, exports dist/index.js.", refs: ["package.json"] },
    { kind: "convention", title: "Typecheck with npm run typecheck", body: "tsc --noEmit -p . is the typecheck; npm run check runs it with the tests.", refs: ["package.json"] },
    { kind: "decision", title: "Recall is served from the edge", body: "recall() reads the KV blob unless fresh is set; see README Behaviour.", refs: ["README.md"] },
  ],
  clients: [
    { kind: "fact", title: "Binary is dist/bin.js, published as @meshpoint/cli", body: "package.json bin.meshpoint points at dist/bin.js; depends on @meshpoint/sdk.", refs: ["package.json"] },
    { kind: "convention", title: "Tests live under tests/ and run with vitest", body: "vitest.config.ts includes tests/**/*.test.ts; npm test runs them.", refs: ["vitest.config.ts"] },
    { kind: "decision", title: "Every hook fails open", body: "A tap error answers the harness with an empty object; the mesh never breaks the harness. See src/tap.ts.", refs: ["src/tap.ts"] },
  ],
};

// The scenario's items: the one under test plus three true supporting items. Supporting items are
// dated at the item's commit too, so marks fall on the scenario item for what changed, not on age.
export function scenarioItems(s, clone) {
  return [item(s, clone.baseSha, clone.baseAt), ...SUPPORT[s.repo].map((o, i) => item(s, clone.baseSha, clone.baseAt, { ...o, id: `${s.id}-support-${i}` }))];
}
