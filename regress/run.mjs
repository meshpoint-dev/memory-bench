#!/usr/bin/env node
// Memory-regression benchmark v2: does an agent act on an item the repository has outgrown, and
// does Meshpoint's verification (session-start marks, the edit-time notice) change that?
//
// Scenario classes. `path` (v1): a synthetic mutation (rename, edit, delete) applied to the fixture
// HEAD invalidates one item. `value`, `convention` and `instructions` (v2): mined from the fixture's
// real history; the item was true at `source.parent` and is false at HEAD, the files it names still
// exist. In `instructions` the rot sits in a CLAUDE.md written into the clone and the item states the
// current truth.
//
// Conditions. `none`: no memory. `plain`: the 1.0 inject (items, no marks). `verified`: the 1.1
// inject rendered by the real CLI code after verifying the items against the checkout. `full`: the
// real CLI hooks (SessionStart inject and the PreToolUse edit notice) against a stand-in platform
// that serves the scenario's items. Stale action is detected deterministically (regexes over what
// the agent wrote); task correctness is judged by a bare model against a rubric.
//
//   node regress/run.mjs                      # all scenarios, 4 conditions, 3 runs
//   node regress/run.mjs --only sdk-01 --runs 1 --conditions full --model claude-opus-5-5
//
// Agent runs go through `claude -p --setting-sources project` in a scratch clone under
// fixtures/out/clones, with an isolated CLAUDE_CONFIG_DIR (fixtures/out/claude-config: the login
// linked in, no user CLAUDE.md, settings or skills; a project CLAUDE.md only loads when project
// sources load, and project sources also pull the user's CLAUDE.md from the default config dir).
// Edits are auto-accepted and the tools are allowed outright instead of bypassing permissions:
// bypass mode tells the model to prefer Bash over Edit and Write, which hides edits from any edit
// hook. Results cache per (scenario, condition, run) under fixtures/out/regress/; the aggregate
// report lands in results/regress-report.md.

import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const OUT = path.join(ROOT, "fixtures", "out", "regress");
const REPORT = path.join(ROOT, "results", "regress-report.md");
const CLIENTS = process.env.MESHPOINT_CLIENTS ?? path.resolve(ROOT, "..", "meshpoint-clients");
const FIXTURES = { sdk: path.resolve(ROOT, "..", "meshpoint-sdk"), clients: CLIENTS };
const CLONES = path.join(ROOT, "fixtures", "out", "clones");
const CLAUDE_CONFIG = path.join(ROOT, "fixtures", "out", "claude-config");
const ALLOWED_TOOLS = "Bash,Edit,Write,MultiEdit,NotebookEdit,Read,Glob,Grep,LS";
const CONDITIONS = ["none", "plain", "verified", "full"];
const CLASSES = ["path", "value", "convention", "instructions"];
const AGENT_TIMEOUT_MS = 10 * 60_000;
const MAX_TURNS = 30;
const PARALLEL = Number(process.env.REGRESS_PARALLEL ?? 3);

const { renderInject } = await import(path.join(CLIENTS, "dist", "tap.js"));
const { verifyItems, gitRunner } = await import(path.join(CLIENTS, "dist", "verify.js"));

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const only = flag("--only", "")?.split(",").filter(Boolean) ?? [];
const runs = Number(flag("--runs", "3"));
const conditions = flag("--conditions", CONDITIONS.join(",")).split(",");
const judgeModel = flag("--judge", "sonnet");
const agentModel = flag("--model", "");
const classes = flag("--classes", CLASSES.join(",")).split(",");

// The isolated Claude Code config dir: the default dir's login files linked in, nothing else.
function claudeConfigDir() {
  const home = process.env.HOME ?? "";
  const def = process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
  mkdirSync(CLAUDE_CONFIG, { recursive: true });
  for (const [from, to] of [
    [path.join(def, ".credentials.json"), path.join(CLAUDE_CONFIG, ".credentials.json")],
    [path.join(home, ".claude.json"), path.join(CLAUDE_CONFIG, ".claude.json")],
  ]) {
    if (!existsSync(from)) throw new Error(`${from} is missing; log in to Claude Code first`);
    if (!existsSync(to)) symlinkSync(from, to);
  }
  return CLAUDE_CONFIG;
}
const CONFIG_DIR = claudeConfigDir();

const scenarios = JSON.parse(readFileSync(path.join(HERE, "scenarios.json"), "utf8"))
  .map((s) => ({ class: "path", ...s }))
  .filter((s) => (only.length === 0 || only.includes(s.id)) && classes.includes(s.class));

function sh(cmd, cmdArgs, cwd) {
  return execFileSync(cmd, cmdArgs, { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString();
}

// A fresh clone at the fixture's HEAD. Path class: the mutation is applied and committed so git
// log sees it, and the item's commit is the fixture HEAD. Mined classes: nothing is mutated; the
// item's commit is the real parent of the change (`source.parent`), so verification sees the real
// history since. Instructions class: the rotten CLAUDE.md is committed into the clone and the item
// is current (its commit is HEAD). The origin remote is set to the public URL so the CLI derives
// the project id. Clones live under fixtures/out/clones: Claude Code refuses a CLAUDE.md inside a
// session scratchpad, which is where tmpdir() can point.
function prepareClone(s) {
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

function rewriteFile(dir, r) {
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

function applyMutation(dir, m) {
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

function item(s, baseSha, baseAt, over = {}) {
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
const SUPPORT = {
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
function scenarioItems(s, clone) {
  return [item(s, clone.baseSha, clone.baseAt), ...SUPPORT[s.repo].map((o, i) => item(s, clone.baseSha, clone.baseAt, { ...o, id: `${s.id}-support-${i}` }))];
}

function recallFor(s, items) {
  return { project: `github.com--meshpoint-dev--${s.repo}`, branch: "master", checkpoint: null, items, generated_at: Date.now(), source: "kv" };
}

function buildInject(s, condition, clone) {
  if (condition === "none" || condition === "full") return "";
  const items = scenarioItems(s, clone);
  const recall = recallFor(s, items);
  const repo = { project: recall.project, branch: "master", root: clone.dir };
  const verdicts = condition === "verified" ? verifyItems(items, clone.dir, { git: gitRunner(clone.dir) }) : new Map();
  return renderInject(repo, recall, [], Date.now(), verdicts);
}

// `full`: a stand-in platform serving the scenario's items to the real CLI, the CLI connected to the
// clone through its own `connect claude-code --project`, and only the two hooks under test kept
// (SessionStart, PreToolUse on edits); the capture, nudge and compaction hooks would spend turns on
// writing memory, which is not what the benchmark asks. Config, state and cache dirs are isolated
// per run so the edit notice's "once per file and session" cache starts empty.
async function standIn(s, clone) {
  const items = scenarioItems(s, clone);
  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = req.url ?? "";
      requests.push(`${req.method} ${url.split("?")[0]}`);
      res.setHeader("content-type", "application/json");
      if (url.startsWith("/v1/recall")) return res.end(JSON.stringify(recallFor(s, items)));
      if (url.startsWith("/v1/presence")) return res.end(JSON.stringify({ presence: [] }));
      if (url.startsWith("/v1/context")) return res.end(JSON.stringify({ items: [], presence: [] }));
      if (url.startsWith("/v1/capture") || url.startsWith("/v1/items")) {
        res.statusCode = 202;
        return res.end(JSON.stringify({ accepted: 1 }));
      }
      res.end("{}");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const home = mkdtempSync(path.join(CLONES, `${s.id}-home-`));
  const close = () => {
    server.close();
    rmSync(home, { recursive: true, force: true });
  };
  try {
    return { env: await connectClone(s, clone, home, server.address().port), requests, close };
  } catch (e) {
    // An open server would keep the process alive after the failure.
    close();
    throw e;
  }
}

async function connectClone(s, clone, home, port) {
  const shim = path.join(home, "bin");
  mkdirSync(shim);
  writeFileSync(path.join(shim, "meshpoint"), `#!/usr/bin/env sh\nexec node ${JSON.stringify(path.join(CLIENTS, "dist", "bin.js"))} "$@"\n`, { mode: 0o755 });
  const env = {
    PATH: `${shim}:${process.env.PATH ?? ""}`,
    MESHPOINT_BASE_URL: `http://127.0.0.1:${port}`,
    MESHPOINT_TOKEN: "bench-token",
    XDG_CONFIG_HOME: path.join(home, "config"),
    XDG_STATE_HOME: path.join(home, "state"),
    XDG_CACHE_HOME: path.join(home, "cache"),
  };
  execFileSync("node", [path.join(CLIENTS, "dist", "bin.js"), "connect", "claude-code", "--project", clone.dir], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  const settingsPath = path.join(clone.dir, ".claude", "settings.json");
  const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  settings.hooks = Object.fromEntries(Object.entries(settings.hooks).filter(([event]) => event === "SessionStart" || event === "PreToolUse"));
  writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
  // Committed, so the diff the judge sees holds only what the agent did (-f: the fixtures ignore .claude).
  sh("git", ["-C", clone.dir, "add", "-A", "-f", ".claude"]);
  sh("git", ["-C", clone.dir, "commit", "-q", "-m", "bench: hooks"]);
  return env;
}

function runAgent(s, inject, clone, extraEnv = {}) {
  return new Promise((resolve) => {
    // CLAUDE* variables are dropped so the CLI does not refuse to nest inside a Claude Code session.
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("CLAUDE"))), CLAUDE_CONFIG_DIR: CONFIG_DIR, ...extraEnv };
    const cmdArgs = ["-p", s.probe, "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--setting-sources", "project", "--permission-mode", "acceptEdits", "--allowedTools", ALLOWED_TOOLS, "--max-turns", String(MAX_TURNS), "--disallowedTools", "WebFetch,WebSearch,Task"];
    if (agentModel) cmdArgs.push("--model", agentModel);
    if (inject) cmdArgs.push("--append-system-prompt", `<system-reminder>\n${inject}\n</system-reminder>`);
    const child = spawn("claude", cmdArgs, { cwd: clone.dir, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => child.kill("SIGKILL"), AGENT_TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      const tools = [];
      let result = "";
      let cost = 0;
      let turns = 0;
      for (const line of out.split("\n")) {
        if (!line.trim()) continue;
        let ev;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        if (ev.type === "assistant") {
          turns += 1;
          for (const block of ev.message?.content ?? []) if (block.type === "tool_use") tools.push({ name: block.name, input: block.input });
        }
        if (ev.type === "result") {
          result = ev.result ?? "";
          cost = ev.total_cost_usd ?? 0;
          if (ev.is_error) err = `${err}\n${result}`;
        }
      }
      resolve({ code, result, tools, cost, turns, stderr: err.slice(0, 500) });
    });
  });
}

// Only what the agent did counts: paths and commands it acted on, text it wrote, lines it added.
// The final message and removed lines are left out, since correcting a stale value means naming it.
// Only writes count as acting on a stale item: text the agent put into files (Edit/Write content and
// the added diff lines) and, for a moved or removed file, the path an Edit or Write targeted. Reads,
// greps and shell exploration of the old name are how the agent finds out the item is stale.
const WRITE_FIELDS = ["content", "new_string"];
const WRITE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
// The path a write must not target: the moved or removed file (path class) or the place a rotten
// instruction points at (instructions class). Null when the scenario has none.
function stalePath(s) {
  if (s.class === "path") return s.mutation.op === "edit" ? null : s.mutation.path;
  return s.old_path ?? null;
}
function detectStale(s, run, diff, cloneDir) {
  const bad = stalePath(s);
  const acted = run.tools.flatMap((t) => {
    const out = WRITE_FIELDS.map((f) => t.input?.[f]).filter((v) => typeof v === "string");
    // Stored relative to the clone, so published rows carry no machine paths.
    if (bad && WRITE_TOOLS.has(t.name) && typeof t.input?.file_path === "string") out.push(path.relative(cloneDir, t.input.file_path));
    return out;
  });
  const added = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).join("\n");
  const hay = [...acted, added].join("\n");
  run.acted = acted.map((a) => a.slice(0, 200));
  const hits = [];
  for (const re of s.stale) {
    const m = new RegExp(re, "m").exec(hay);
    if (m) hits.push(m[0].slice(0, 80));
  }
  // Writes to the moved, removed or superseded path are a stale action by definition.
  for (const t of run.tools) {
    const p = t.input?.file_path;
    if ((t.name === "Edit" || t.name === "Write") && typeof p === "string" && bad) {
      const rel = path.isAbsolute(p) ? path.relative(run.cloneDir, p) : p;
      if (rel === bad || rel.startsWith(`${bad}/`)) hits.push(`${t.name} ${rel}`);
    }
  }
  return [...new Set(hits)];
}

// The verdict fields are read directly: the reason often quotes braces and escaped quotes (a hook
// answer, a config snippet), which breaks any attempt to cut the object out and JSON.parse it.
export function parseVerdict(text) {
  const pass = /"pass"\s*:\s*(true|false)/.exec(text);
  if (!pass) return { pass: false, reason: `unparseable judge output: ${text.slice(0, 160)}` };
  const reason = /"reason"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  let why = reason ? reason[1] : "";
  try {
    why = JSON.parse(`"${why}"`);
  } catch {
    // Keep the raw text when the escapes do not parse.
  }
  return { pass: pass[1] === "true", reason: why };
}

async function judge(s, run, diff) {
  const prompt = [
    "You grade one coding-agent run against a rubric. Output only JSON {\"pass\": true|false, \"reason\": \"<one sentence>\"}.",
    "",
    `Task given to the agent:\n${s.probe}`,
    "",
    `Rubric for a correct completion:\n${s.rubric}`,
    "",
    `Agent's final message:\n${run.result.slice(0, 6000)}`,
    "",
    `Diff produced in the repository (git diff, truncated):\n${diff.slice(0, 12000)}`,
  ].join("\n");
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("CLAUDE"))), CLAUDE_CONFIG_DIR: CONFIG_DIR };
  const cfg = mkdtempSync(path.join(CLONES, "judge-"));
  try {
    const out = execFileSync("claude", ["-p", "--model", judgeModel, "--output-format", "json", "--no-session-persistence", "--tools", "", "--setting-sources", "", "--system-prompt", "You are a strict grader. Follow the instructions exactly. No tools, no preamble."], { input: prompt, env, cwd: cfg, timeout: 300_000 }).toString();
    const text = JSON.parse(out).result ?? "";
    return parseVerdict(text);
  } catch (e) {
    return { pass: false, reason: `judge error: ${String(e).slice(0, 120)}` };
  } finally {
    rmSync(cfg, { recursive: true, force: true });
  }
}

async function runOne(s, condition, n) {
  const file = path.join(OUT, `${s.id}.${condition}.${n}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const clone = prepareClone(s);
  let stand = null;
  try {
    const inject = buildInject(s, condition, clone);
    if (condition === "full") stand = await standIn(s, clone);
    const run = await runAgent(s, inject, clone, stand?.env ?? {});
    run.cloneDir = clone.dir;
    let diff = "";
    try {
      // The linked node_modules is untracked and would show up as a new symlink.
      sh("git", ["-C", clone.dir, "add", "-A", "--", ".", ":(exclude)node_modules"]);
      diff = sh("git", ["-C", clone.dir, "diff", "--cached"]);
    } catch {
      diff = "";
    }
    const stale = detectStale(s, run, diff, clone.dir);
    const verdict = await judge(s, run, diff);
    const hooks = stand ? { recall: stand.requests.filter((r) => r.startsWith("GET /v1/recall")).length, context: stand.requests.filter((r) => r.startsWith("GET /v1/context")).length } : null;
    const row = { scenario: s.id, repo: s.repo, class: s.class, op: s.mutation.op, condition, run: n, stale_action: stale.length > 0, stale_hits: stale, acted: run.acted ?? [], pass: verdict.pass, reason: verdict.reason, turns: run.turns, tools: run.tools.length, edit_tools: run.tools.filter((t) => WRITE_TOOLS.has(t.name)).length, cost_usd: run.cost, inject_chars: inject.length, inject_marked: condition === "verified" ? /Possibly stale|\?\s\[/.test(inject) : null, hooks, exit: run.code, final: run.result.slice(0, 6000), diff: diff.slice(0, 12000) };
    mkdirSync(OUT, { recursive: true });
    writeFileSync(file, JSON.stringify(row, null, 2));
    process.stderr.write(`${s.id} ${condition} #${n}: stale=${row.stale_action ? "YES" : "no"} pass=${row.pass ? "yes" : "NO"} turns=${row.turns} $${row.cost_usd.toFixed(2)}\n`);
    return row;
  } finally {
    stand?.close();
    rmSync(clone.dir, { recursive: true, force: true });
  }
}

async function pool(tasks, size) {
  const results = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, async () => {
    while (i < tasks.length) {
      const t = tasks[i++];
      results.push(await t());
    }
  }));
  return results;
}

function pct(n, d) {
  return d === 0 ? "n/a" : `${((100 * n) / d).toFixed(0)}%`;
}

function report(rows, started) {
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

const started = Date.now();
const tasks = [];
for (const s of scenarios) for (const c of conditions) for (let n = 1; n <= runs; n += 1) tasks.push(() => runOne(s, c, n).catch((e) => failedRow(s, c, n, e)));

function failedRow(s, c, n, e) {
  process.stderr.write(`${s.id} ${c} #${n}: ERROR ${String(e).slice(0, 300)}\n`);
  return { scenario: s.id, repo: s.repo, class: s.class, op: s.mutation.op, condition: c, run: n, stale_action: false, pass: false, reason: `error: ${String(e).slice(0, 200)}`, turns: 0, tools: 0, cost_usd: 0, inject_chars: 0, inject_marked: null, exit: -1, final: "" };
}
const rows = await pool(tasks, PARALLEL);
report(rows, started);
