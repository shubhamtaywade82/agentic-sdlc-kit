// .github/scripts/package-consumer-check.mjs
//
// Packed-consumer verification for the Kit's public npm packages (plan D4 / REL-004).
// Runs from the repository root against a clean consumer project where the six release
// tarballs were installed with plain npm. Verifies, fail-closed:
//
//   1. every public package's entry point imports from the installed tarballs
//   2. the installed manifests carry no workspace:/file: protocol leakage
//   3. inter-package dependency ranges are semver (^X.Y.Z) and are satisfied by the
//      versions actually installed from the tarballs
//   1b. the autonomy policy API: decideOperation from the core root decides (and
//      fails closed) from the installed tarballs, the rule internals and the
//      autonomy contracts are not exported from core, and a strict TypeScript
//      consumer compiles with the function from core and the types from contracts
//   1c. the lightweight policy entry: @agentic-sdlc-kit/core/autonomy decides like the
//      core root (same function), and its installed runtime import graph reaches only
//      the engine and @agentic-sdlc-kit/contracts/autonomy (no zod, no node: built-ins,
//      no other package), within a byte budget; uncompressed and gzip sizes are printed
//   1d. the host TDD write gate entry: @agentic-sdlc-kit/core/tdd-gate exports exactly the
//      four gate functions (tddWriteVerdict since ADR-0052), is the same code as the core
//      root, keeps the shipped table, advises (never denies) a write with no cycle open, and
//      fails closed, and its runtime import graph reaches only the gate and
//      @agentic-sdlc-kit/contracts/tdd-gate (ADR-0051); the strict TypeScript consumer
//      compiles against both tdd-gate subpaths
//   1e. the evidence verdict entry: @agentic-sdlc-kit/core/evidence exports exactly the
//      five evidence functions, is the same code as the core root, decides check freshness
//      and rollup fail-closed and reads the strength verdict, and its runtime import graph
//      reaches only the evidence modules (no zod, no node: built-ins, no other package);
//      the strict TypeScript consumer compiles against both evidence subpaths
//   4. the MCP server shipped in the cli tarball starts and returns the documented
//      tool schemas, with the tool count matching AGENT_TOOL_NAMES from the installed
//      contracts package (the drift test in mcp-server.test.ts holds the same equality)
//
// Usage: node .github/scripts/package-consumer-check.mjs <consumerDir>
// Exit codes: 0 all checks pass, 1 any check fails (reasons on stderr).

import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const PUBLIC_PACKAGES = [
  "@agentic-sdlc-kit/contracts",
  "@agentic-sdlc-kit/core",
  "@agentic-sdlc-kit/cli",
  "@agentic-sdlc-kit/testing",
  "@agentic-sdlc-kit/mod-sdk",
  "@agentic-sdlc-kit/claude-code-adapter",
];

// Library packages whose entry point is importable in-process. `cli` is excluded:
// its entry point is the bin runner (printing usage and exiting when imported);
// the CLI is exercised by executing the binary instead — the MCP handshake below
// spawns it, and the workflow runs kit --version / doctor / inspect.
const IMPORTABLE_PACKAGES = PUBLIC_PACKAGES.filter((n) => n !== "@agentic-sdlc-kit/cli");

const consumerDir = path.resolve(process.argv[2] ?? "");
const errors = [];
const fail = (msg) => {
  errors.push(msg);
  console.error(`::error::${msg}`);
};

// ---------------------------------------------------------------------------
// 1. Entry-point imports from the consumer install
// ---------------------------------------------------------------------------
// The probe writes its result to a file: importing @agentic-sdlc-kit/cli prints a
// banner on stdout (the bin entry point), so stdout cannot carry the result.
// Import specifiers are written as quoted literals, one record per package, so the
// ADR-0029 boundary scanner can read every dynamic import this file spells out.
const RESULT_FILE = path.join(consumerDir, "consumer-check-result.json");
const PROBE = `
const { writeFileSync } = await import("node:fs");
const results = {};
async function record(name, load) {
  try {
    const mod = await load();
    results[name] = { ok: true, exports: Object.keys(mod).length };
  } catch (err) {
    results[name] = { ok: false, error: String(err) };
  }
}
await record("@agentic-sdlc-kit/contracts", () => import("@agentic-sdlc-kit/contracts"));
await record("@agentic-sdlc-kit/core", () => import("@agentic-sdlc-kit/core"));
await record("@agentic-sdlc-kit/testing", () => import("@agentic-sdlc-kit/testing"));
await record("@agentic-sdlc-kit/mod-sdk", () => import("@agentic-sdlc-kit/mod-sdk"));
await record("@agentic-sdlc-kit/claude-code-adapter", () => import("@agentic-sdlc-kit/claude-code-adapter"));
writeFileSync(process.env.RESULT_FILE, JSON.stringify(results));
`;
const probe = spawnSync(process.execPath, ["--input-type=module", "-e", PROBE], {
  cwd: consumerDir,
  encoding: "utf8",
  timeout: 60_000,
  env: { ...process.env, RESULT_FILE },
});
if (probe.status !== 0) {
  fail(`import probe process failed: ${probe.stderr.slice(0, 400)}`);
} else {
  let results;
  try {
    results = JSON.parse(readFileSync(RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`import probe produced no result file: ${String(err)}`);
  }
  if (results) {
    for (const name of IMPORTABLE_PACKAGES) {
      const r = results[name];
      if (!r?.ok) fail(`entry-point import of ${name} failed: ${r?.error ?? "no result"}`);
      else console.log(`import ok: ${name} (${r.exports} named exports)`);
    }
  }
}

// ---------------------------------------------------------------------------
// 1a. KIT-019: the testing package's published code imports vitest
// ---------------------------------------------------------------------------
// The assertion helpers (dist/assertions, dist/validators) call vitest's
// `expect` at runtime: they run under the consumer's test runner. The manifest
// must therefore DECLARE vitest, or a clean install cannot import the package.
// The consumer lives outside the repository checkout (workflow KIT-019 note),
// so an undeclared import fails the entry-point probe above instead of
// resolving by accident from the monorepo's own node_modules.
{
  const testingManifestPath = path.join(
    consumerDir, "node_modules", "@agentic-sdlc-kit", "testing", "package.json",
  );
  try {
    const testingManifest = JSON.parse(readFileSync(testingManifestPath, "utf8"));
    const declared = {
      ...testingManifest.dependencies,
      ...testingManifest.peerDependencies,
    };
    if (!declared.vitest) {
      fail("@agentic-sdlc-kit/testing imports vitest in published code but its manifest does not declare it (KIT-019)");
    } else {
      console.log(`kit-019 ok: @agentic-sdlc-kit/testing declares vitest@${declared.vitest}`);
    }
  } catch (err) {
    fail(`cannot read the installed testing manifest (KIT-019): ${String(err)}`);
  }
}

// ---------------------------------------------------------------------------
// 1a2. KIT-020: no test sources ship in the package tarballs
// ---------------------------------------------------------------------------
// Every public package ships its src/ for debuggability; the test sources are
// excluded (files: !src/**/*.test.ts): they import vitest and are not
// consumable product code. Scan each installed package's src/ for *.test.ts.
{
  let shipped = 0;
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // directory does not exist: the package ships no src/
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".test.ts")) {
        shipped += 1;
        fail(`test source shipped: ${path.relative(consumerDir, full)} (KIT-020)`);
      }
    }
  };
  for (const name of PUBLIC_PACKAGES) {
    walk(path.join(consumerDir, "node_modules", ...name.split("/"), "src"));
  }
  if (shipped === 0) console.log("kit-020 ok: no test sources ship in any package tarball");
}

// ---------------------------------------------------------------------------
// 1b. The autonomy policy API, as a consumer reaches it
// ---------------------------------------------------------------------------
// agentic-mods calls the Kit's policy engine through the core root and takes the
// contract types from the contracts root. Prove both from the installed tarballs:
// the runtime decision (including fail-closed on an unknown kind), that the rule
// internals stay private, and that a strict TypeScript consumer compiles against
// the published declarations. TypeScript and @types/node must already be
// installed in <consumer>/autonomy-types-check (the workflow installs the
// workspace's pinned versions; core's declarations name Node types); their
// absence is a failure.
const AUTONOMY_RESULT_FILE = path.join(consumerDir, "consumer-autonomy-result.json");
const AUTONOMY_PROBE = `
const { writeFileSync } = await import("node:fs");
const core = await import("@agentic-sdlc-kit/core");
const contracts = await import("@agentic-sdlc-kit/contracts");
const ctx = { strictness: "enforced", ceiling: "R4" };
const out = {
  decideOperationType: typeof core.decideOperation,
  internals: ["classifyOperation", "evaluateRules"].filter((n) => n in core),
  reexportedContracts: ["AutonomyOperationSchema", "AUTONOMY_OPERATION_KINDS", "NEVER_DOWNGRADABLE"].filter((n) => n in core),
};
if (out.decideOperationType === "function") {
  const write = contracts.AutonomyOperationSchema.parse({ kind: "write", withinContractPaths: true });
  out.allow = core.decideOperation(write, ctx);
  out.forcePush = core.decideOperation({ kind: "push", forcePushToProtectedBranch: true, evidenceFresh: true }, ctx);
  out.unknown = core.decideOperation({ kind: "teleport" }, ctx);
}
writeFileSync(process.env.AUTONOMY_RESULT_FILE, JSON.stringify(out));
`;
const autonomy = spawnSync(process.execPath, ["--input-type=module", "-e", AUTONOMY_PROBE], {
  cwd: consumerDir,
  encoding: "utf8",
  timeout: 60_000,
  env: { ...process.env, AUTONOMY_RESULT_FILE },
});
if (autonomy.status !== 0) {
  fail(`autonomy probe process failed: ${(autonomy.stderr ?? "").slice(0, 400)}`);
} else {
  let r;
  try {
    r = JSON.parse(readFileSync(AUTONOMY_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`autonomy probe produced no result file: ${String(err)}`);
  }
  if (r) {
    if (r.decideOperationType !== "function") {
      fail(`@agentic-sdlc-kit/core does not export decideOperation from its root (got ${r.decideOperationType})`);
    } else {
      const expect = (label, decision, verdict, ruleIds) => {
        const ok = decision?.verdict === verdict && JSON.stringify(decision?.ruleIds) === JSON.stringify(ruleIds);
        if (!ok) fail(`autonomy ${label}: expected ${verdict} ${JSON.stringify(ruleIds)}, got ${JSON.stringify(decision)}`);
        else console.log(`autonomy ok: ${label} -> ${verdict} ${JSON.stringify(ruleIds)}`);
      };
      expect("contract-path write", r.allow, "ALLOW", []);
      expect("force push to a protected branch", r.forcePush, "DENY", ["POL-01"]);
      expect("unknown operation kind", r.unknown, "DENY", ["POL-10"]);
    }
    if (r.internals.length > 0) fail(`core exposes autonomy internals: ${r.internals.join(", ")}`);
    if (r.reexportedContracts.length > 0) {
      fail(`core re-exports autonomy contracts owned by @agentic-sdlc-kit/contracts: ${r.reexportedContracts.join(", ")}`);
    }
  }
}

// A strict TypeScript consumer: the function from core, the types from contracts.
// The type-check project lives in its own npm project inside the consumer, so its
// tooling never changes the consumer's installed tree; package imports still
// resolve up to the consumer's node_modules.
const tsDir = path.join(consumerDir, "autonomy-types-check");
const tsc = path.join(tsDir, "node_modules", "typescript", "bin", "tsc");
mkdirSync(tsDir, { recursive: true });
writeFileSync(
  path.join(tsDir, "consumer.ts"),
  [
    "import { decideOperation } from '@agentic-sdlc-kit/core';",
    "import type { AutonomyContext, AutonomyDecision, AutonomyOperation } from '@agentic-sdlc-kit/contracts';",
    "const op: AutonomyOperation = { kind: 'push', evidenceFresh: true };",
    "const ctx: AutonomyContext = { strictness: 'enforced', ceiling: 'R4' };",
    "const decision: AutonomyDecision = decideOperation(op, ctx);",
    "export const verdict: 'ALLOW' | 'ASK' | 'DENY' = decision.verdict;",
    "import { decideOperation as decideLight } from '@agentic-sdlc-kit/core/autonomy';",
    "import { NEVER_DOWNGRADABLE } from '@agentic-sdlc-kit/contracts/autonomy';",
    "export const lightVerdict: AutonomyDecision['verdict'] = decideLight(op, ctx).verdict;",
    "export const fixedRules: readonly string[] = NEVER_DOWNGRADABLE;",
    "import { isTestPath, nextTddGatePhase, productionWriteAllowed, tddWriteVerdict } from '@agentic-sdlc-kit/core/tdd-gate';",
    "import type { TddGatePhase, TddGateTransition } from '@agentic-sdlc-kit/contracts/tdd-gate';",
    "const gatePhase: TddGatePhase = 'idle';",
    "export const gateStep: TddGateTransition = nextTddGatePhase(gatePhase, 'red-verified');",
    "export const gateWrite: boolean = productionWriteAllowed(gatePhase) || isTestPath('src/a.test.ts');",
    "export const gateVerdict: string = tddWriteVerdict(gatePhase, { strictness: 'advisory', governedRunActive: false }).verdict;",
    "import { evaluateEvidenceChecks } from '@agentic-sdlc-kit/core';",
    "import { evaluateEvidenceChecks as evaluateEvidenceLight } from '@agentic-sdlc-kit/core/evidence';",
    "import type { EvidenceCheckStatus, EvidenceVerdict } from '@agentic-sdlc-kit/contracts/evidence';",
    "import { EVIDENCE_VERDICTS } from '@agentic-sdlc-kit/contracts/evidence';",
    "const evidenceStatus: EvidenceCheckStatus[] = evaluateEvidenceLight({ required: ['build'], latest: new Map(), currentFingerprint: null, nowMs: 0, maxAgeMs: 1 });",
    "export const evidenceVerdict: EvidenceVerdict = evidenceStatus[0]?.verdict ?? 'UNKNOWN';",
    "export const evidenceRoot = evaluateEvidenceChecks({ required: ['build'], latest: new Map(), currentFingerprint: null, nowMs: 0, maxAgeMs: 1 });",
    "export const evidenceVocabulary: readonly string[] = EVIDENCE_VERDICTS;",
    "",
  ].join("\n"),
);
writeFileSync(
  path.join(tsDir, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      strict: true,
      noEmit: true,
      target: "ES2022",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      skipLibCheck: false,
      types: ["node"],
    },
    files: ["consumer.ts"],
  }),
);
if (!existsSync(tsc)) {
  fail(`typescript is not installed in ${tsDir} (${tsc}); the autonomy type check cannot run`);
} else {
  const typecheck = spawnSync(process.execPath, [tsc, "-p", path.join(tsDir, "tsconfig.json")], {
    cwd: consumerDir,
    encoding: "utf8",
    timeout: 120_000,
  });
  if (typecheck.status !== 0) {
    fail(`strict TypeScript consumer of the autonomy API does not compile:\n${(typecheck.stdout ?? "").slice(0, 1200)}${(typecheck.stderr ?? "").slice(0, 400)}`);
  } else {
    console.log("autonomy ok: strict TypeScript consumer compiles (function from core, types from contracts)");
  }
}

// ---------------------------------------------------------------------------
// 1c. The lightweight policy entry, as an installed hook bundles it
// ---------------------------------------------------------------------------
// agentic-mods inlines the Kit's policy engine into hook bundles that run with no
// node_modules. The ./autonomy subpaths keep that payload to the engine plus the
// dependency-free vocabulary. Walk the installed runtime import graph from the
// entry and refuse anything else: a bare package (zod), a node: built-in, the
// contracts root, or a file outside the two allowed directories. The byte budget
// is a backstop; the graph check is the real guard.
const LIGHT_ENTRY_SPECIFIER = "@agentic-sdlc-kit/core/autonomy";
const LIGHT_ALLOWED_BARE = new Set(["@agentic-sdlc-kit/contracts/autonomy"]);
const LIGHT_BUDGET_BYTES = 16 * 1024;
const LIGHT_RESULT_FILE = path.join(consumerDir, "consumer-light-entry-result.json");
const LIGHT_PROBE = `
const { writeFileSync } = await import("node:fs");
const light = await import("@agentic-sdlc-kit/core/autonomy");
const core = await import("@agentic-sdlc-kit/core");
const ctx = { strictness: "enforced", ceiling: "R4" };
const out = { keys: Object.keys(light), sameFunction: light.decideOperation === core.decideOperation };
if (typeof light.decideOperation === "function") {
  out.forcePush = light.decideOperation({ kind: "push", forcePushToProtectedBranch: true, evidenceFresh: true }, ctx);
  out.unknown = light.decideOperation({ kind: "teleport" }, ctx);
}
writeFileSync(process.env.LIGHT_RESULT_FILE, JSON.stringify(out));
`;

/** Resolves a Kit subpath specifier through the installed package's exports map. */
function resolveInstalledSubpath(specifier) {
  const parts = specifier.split("/");
  const pkgName = parts.slice(0, 2).join("/");
  const subpath = parts.length > 2 ? `./${parts.slice(2).join("/")}` : ".";
  const pkgDir = path.join(consumerDir, "node_modules", pkgName);
  const manifest = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
  const target = manifest.exports?.[subpath]?.import;
  if (typeof target !== "string") throw new Error(`${pkgName} does not export ${subpath}`);
  return path.join(pkgDir, target);
}

/** Static and dynamic import specifiers of an installed JS file. */
function jsImportSpecifiers(code) {
  const found = [];
  const re = /(?:^|[;\s])(?:import|export)\s*(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  let m;
  while ((m = re.exec(code)) !== null) found.push(m[1] ?? m[2]);
  return found;
}

const light = spawnSync(process.execPath, ["--input-type=module", "-e", LIGHT_PROBE], {
  cwd: consumerDir,
  encoding: "utf8",
  timeout: 60_000,
  env: { ...process.env, LIGHT_RESULT_FILE },
});
if (light.status !== 0) {
  fail(`light entry probe process failed: ${(light.stderr ?? "").slice(0, 400)}`);
} else {
  let r;
  try {
    r = JSON.parse(readFileSync(LIGHT_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`light entry probe produced no result file: ${String(err)}`);
  }
  if (r) {
    if (JSON.stringify(r.keys) !== JSON.stringify(["decideOperation"])) {
      fail(`${LIGHT_ENTRY_SPECIFIER} must export only decideOperation, got ${JSON.stringify(r.keys)}`);
    }
    if (r.sameFunction !== true) fail(`${LIGHT_ENTRY_SPECIFIER} is not the same engine as the core root export`);
    const ok = (d, verdict, ids) => d?.verdict === verdict && JSON.stringify(d?.ruleIds) === JSON.stringify(ids);
    if (!ok(r.forcePush, "DENY", ["POL-01"])) fail(`light entry force push: got ${JSON.stringify(r.forcePush)}`);
    if (!ok(r.unknown, "DENY", ["POL-10"])) fail(`light entry unknown kind: got ${JSON.stringify(r.unknown)}`);
    if (r.sameFunction === true && ok(r.forcePush, "DENY", ["POL-01"]) && ok(r.unknown, "DENY", ["POL-10"])) {
      console.log("light entry ok: same engine as the core root; POL-01 and POL-10 deny");
    }
  }
}

try {
  const allowedDirs = [
    path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "core", "dist", "autonomy") + path.sep,
    path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "contracts", "dist", "control-plane") + path.sep,
  ];
  const entryFile = resolveInstalledSubpath(LIGHT_ENTRY_SPECIFIER);
  const seen = new Set();
  const queue = [entryFile];
  const problems = [];
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!allowedDirs.some((dir) => file.startsWith(dir))) problems.push(`reaches ${path.relative(consumerDir, file)}`);
    for (const spec of jsImportSpecifiers(readFileSync(file, "utf8"))) {
      if (spec.startsWith("./") || spec.startsWith("../")) queue.push(path.resolve(path.dirname(file), spec));
      else if (LIGHT_ALLOWED_BARE.has(spec)) queue.push(resolveInstalledSubpath(spec));
      else problems.push(`${path.relative(consumerDir, file)} imports ${spec}`);
    }
  }
  const files = [...seen];
  const contents = files.map((f) => readFileSync(f));
  const raw = contents.reduce((n, b) => n + b.length, 0);
  const gzip = gzipSync(Buffer.concat(contents), { level: 9 }).length;
  for (const p of problems) fail(`light entry runtime graph: ${p}`);
  if (raw > LIGHT_BUDGET_BYTES) fail(`light entry runtime payload ${raw} B exceeds the ${LIGHT_BUDGET_BYTES} B budget`);
  console.log(
    `light entry payload: ${files.length} files, ${raw} B uncompressed, ${gzip} B gzip ` +
      `(${files.map((f) => path.relative(path.join(consumerDir, "node_modules"), f)).join(", ")})`,
  );
} catch (err) {
  fail(`light entry runtime graph could not be resolved: ${String(err)}`);
}

// ---------------------------------------------------------------------------
// 1d. The host TDD write gate entry, as agentic-mods tdd-conductor bundles it
// ---------------------------------------------------------------------------
// tdd-conductor (agentic-mods) inlines @agentic-sdlc-kit/core/tdd-gate into a hook
// bundle that runs with no node_modules (ADR-0051). Prove from the installed
// tarballs that the subpath resolves, exports exactly the three gate functions,
// is the same code as the core root, decides like the shipped table (including
// fail-closed on unknown input), takes its vocabulary from
// @agentic-sdlc-kit/contracts/tdd-gate, and that its runtime import graph reaches
// only the gate and that vocabulary (no zod, no node: built-ins, no other package).
const TDD_ENTRY_SPECIFIER = "@agentic-sdlc-kit/core/tdd-gate";
const TDD_ALLOWED_BARE = new Set(["@agentic-sdlc-kit/contracts/tdd-gate"]);
const TDD_BUDGET_BYTES = 16 * 1024;
const TDD_EXPECTED_KEYS = ["isTestPath", "nextTddGatePhase", "productionWriteAllowed", "tddWriteVerdict"];
const TDD_RESULT_FILE = path.join(consumerDir, "consumer-tdd-gate-result.json");
const TDD_PROBE = `
const { writeFileSync } = await import("node:fs");
const gate = await import("@agentic-sdlc-kit/core/tdd-gate");
const core = await import("@agentic-sdlc-kit/core");
const vocab = await import("@agentic-sdlc-kit/contracts/tdd-gate");
const out = {
  keys: Object.keys(gate).sort(),
  sameFunctions: ["isTestPath", "nextTddGatePhase", "productionWriteAllowed", "tddWriteVerdict"].every((n) => gate[n] === core[n]),
  phases: vocab.TDD_GATE_PHASES,
  events: vocab.TDD_GATE_EVENTS,
};
if (typeof gate.nextTddGatePhase === "function") {
  out.idleRed = gate.nextTddGatePhase("idle", "red-verified");
  out.redGreen = gate.nextTddGatePhase("red", "green-verified");
  out.idleRefactor = gate.nextTddGatePhase("idle", "refactor");
  out.unknownPhase = gate.nextTddGatePhase("teleport", "red-verified");
  out.unknownEvent = gate.nextTddGatePhase("idle", "teleport");
}
if (typeof gate.productionWriteAllowed === "function") {
  out.writes = ["idle", "red", "green", "refactor", "complete"].map((p) => gate.productionWriteAllowed(p));
}
if (typeof gate.tddWriteVerdict === "function") {
  const ctx = (strictness, governedRunActive) => ({ strictness, governedRunActive });
  out.verdicts = [
    gate.tddWriteVerdict("idle", ctx("advisory", false)).verdict,
    gate.tddWriteVerdict("idle", ctx("lockdown", false)).verdict,
    gate.tddWriteVerdict("idle", ctx("advisory", true)).verdict,
    gate.tddWriteVerdict("red", ctx("lockdown", true)).verdict,
    gate.tddWriteVerdict("green", ctx("advisory", false)).verdict,
    gate.tddWriteVerdict("teleport", ctx("advisory", false)).verdict,
  ];
}
if (typeof gate.isTestPath === "function") {
  out.paths = ["src/a.test.ts", "pkg/__tests__/x.js", "foo_test.go", "tests/test_x.py", "src/app.ts", "src\\\\b.spec.ts"].map((p) => gate.isTestPath(p));
}
writeFileSync(process.env.TDD_RESULT_FILE, JSON.stringify(out));
`;
const tddProbe = spawnSync(process.execPath, ["--input-type=module", "-e", TDD_PROBE], {
  cwd: consumerDir,
  encoding: "utf8",
  timeout: 60_000,
  env: { ...process.env, TDD_RESULT_FILE },
});
if (tddProbe.status !== 0) {
  fail(`tdd-gate entry probe process failed: ${(tddProbe.stderr ?? "").slice(0, 400)}`);
} else {
  let r;
  try {
    r = JSON.parse(readFileSync(TDD_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`tdd-gate entry probe produced no result file: ${String(err)}`);
  }
  if (r) {
    const problems = [];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(r.keys, TDD_EXPECTED_KEYS)) problems.push(`must export exactly ${JSON.stringify(TDD_EXPECTED_KEYS)}, got ${JSON.stringify(r.keys)}`);
    if (r.sameFunctions !== true) problems.push("is not the same code as the core root exports");
    if (!same(r.phases, ["idle", "red", "green", "refactor", "complete"])) problems.push(`contracts phases: ${JSON.stringify(r.phases)}`);
    if (!same(r.events, ["red-verified", "red-rejected", "green-verified", "green-rejected", "refactor", "complete", "exception"])) {
      problems.push(`contracts events: ${JSON.stringify(r.events)}`);
    }
    if (!same(r.idleRed, { ok: true, phase: "red" })) problems.push(`idle + red-verified: ${JSON.stringify(r.idleRed)}`);
    if (!same(r.redGreen, { ok: true, phase: "green" })) problems.push(`red + green-verified: ${JSON.stringify(r.redGreen)}`);
    if (!same(r.idleRefactor, { ok: false, reason: "REFACTOR needs GREEN first; now idle" })) problems.push(`idle + refactor: ${JSON.stringify(r.idleRefactor)}`);
    if (!same(r.unknownPhase, { ok: false, reason: "unknown TDD gate phase: teleport" })) problems.push(`unknown phase: ${JSON.stringify(r.unknownPhase)}`);
    if (!same(r.unknownEvent, { ok: false, reason: "unknown TDD gate event: teleport" })) problems.push(`unknown event: ${JSON.stringify(r.unknownEvent)}`);
    if (!same(r.writes, [false, true, false, true, false])) problems.push(`productionWriteAllowed by phase: ${JSON.stringify(r.writes)}`);
    if (!same(r.paths, [true, true, true, true, false, true])) problems.push(`isTestPath corpus: ${JSON.stringify(r.paths)}`);
    if (!same(r.verdicts, ["advise", "deny", "deny", "allow", "deny", "deny"])) problems.push(`tddWriteVerdict cases: ${JSON.stringify(r.verdicts)}`);
    for (const p of problems) fail(`${TDD_ENTRY_SPECIFIER}: ${p}`);
    if (problems.length === 0) {
      console.log("tdd-gate entry ok: four functions, same code as the core root, table, write-verdict and fail-closed cases hold");
    }
  }
}

try {
  const allowedDirs = [
    path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "core", "dist", "tdd") + path.sep,
    path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "contracts", "dist", "control-plane") + path.sep,
  ];
  const seen = new Set();
  const queue = [resolveInstalledSubpath(TDD_ENTRY_SPECIFIER)];
  const problems = [];
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!allowedDirs.some((dir) => file.startsWith(dir))) problems.push(`reaches ${path.relative(consumerDir, file)}`);
    for (const spec of jsImportSpecifiers(readFileSync(file, "utf8"))) {
      if (spec.startsWith("./") || spec.startsWith("../")) queue.push(path.resolve(path.dirname(file), spec));
      else if (TDD_ALLOWED_BARE.has(spec)) queue.push(resolveInstalledSubpath(spec));
      else problems.push(`${path.relative(consumerDir, file)} imports ${spec}`);
    }
  }
  const files = [...seen];
  const contents = files.map((f) => readFileSync(f));
  const raw = contents.reduce((n, b) => n + b.length, 0);
  const gzip = gzipSync(Buffer.concat(contents), { level: 9 }).length;
  for (const p of problems) fail(`tdd-gate entry runtime graph: ${p}`);
  if (raw > TDD_BUDGET_BYTES) fail(`tdd-gate entry runtime payload ${raw} B exceeds the ${TDD_BUDGET_BYTES} B budget`);
  console.log(
    `tdd-gate entry payload: ${files.length} files, ${raw} B uncompressed, ${gzip} B gzip ` +
      `(${files.map((f) => path.relative(path.join(consumerDir, "node_modules"), f)).join(", ")})`,
  );
} catch (err) {
  fail(`tdd-gate entry runtime graph could not be resolved: ${String(err)}`);
}

// ---------------------------------------------------------------------------
// 1e. The evidence verdict entry, as agentic-mods evidence-gate bundles it
// ---------------------------------------------------------------------------
// evidence-gate inlines @agentic-sdlc-kit/core/evidence into a hook bundle that
// runs with no node_modules (CD-02, ENF-05). Prove from the installed tarballs
// that the subpath resolves, exports exactly the five evidence functions, is
// the same code as the core root, judges current/failed/stale checks fail-closed
// and reads the strength verdict, and that its runtime import graph reaches only
// the evidence modules (no zod, no node: built-ins, no other package).
const EVIDENCE_ENTRY_SPECIFIER = "@agentic-sdlc-kit/core/evidence";
const EVIDENCE_BUDGET_BYTES = 16 * 1024;
const EVIDENCE_EXPECTED_KEYS = [
  "evaluateEvidenceChecks",
  "evaluateStrengthFreshness",
  "overallEvidenceVerdict",
  "parseStrengthVerdict",
  "worstEvidenceVerdict",
];
const EVIDENCE_RESULT_FILE = path.join(consumerDir, "consumer-evidence-entry-result.json");
const EVIDENCE_PROBE = `
const { writeFileSync } = await import("node:fs");
const evidence = await import("@agentic-sdlc-kit/core/evidence");
const core = await import("@agentic-sdlc-kit/core");
const vocab = await import("@agentic-sdlc-kit/contracts/evidence");
const keys = ["evaluateEvidenceChecks", "evaluateStrengthFreshness", "overallEvidenceVerdict", "parseStrengthVerdict", "worstEvidenceVerdict"];
const out = {
  keys: Object.keys(evidence).sort(),
  sameFunctions: keys.every((n) => evidence[n] === core[n]),
  verdicts: vocab.EVIDENCE_VERDICTS,
};
if (typeof evidence.evaluateEvidenceChecks === "function") {
  const record = { check: "build", argv: [], exitCode: 0, fingerprint: "sha256:now", ranAt: 1000, durationMs: 1, source: "run" };
  const input = (over) => ({ required: ["build"], latest: new Map([["build", { ...record, ...over }]]), currentFingerprint: "sha256:now", nowMs: 2000, maxAgeMs: 1000 });
  out.current = evidence.evaluateEvidenceChecks(input({}));
  out.failed = evidence.evaluateEvidenceChecks(input({ exitCode: 1 }));
  out.stale = evidence.evaluateEvidenceChecks(input({ fingerprint: "sha256:old" }));
  out.overall = evidence.overallEvidenceVerdict(out.failed);
  out.worst = evidence.worstEvidenceVerdict(["PASS", "STALE", "UNKNOWN"]);
}
if (typeof evidence.parseStrengthVerdict === "function") {
  out.strength = evidence.parseStrengthVerdict(JSON.stringify({ strength: { status: "passed", score: 70, threshold: 60, tool: "stryker" } })).verdict;
}
writeFileSync(process.env.EVIDENCE_RESULT_FILE, JSON.stringify(out));
`;
const evidenceProbe = spawnSync(process.execPath, ["--input-type=module", "-e", EVIDENCE_PROBE], {
  cwd: consumerDir,
  encoding: "utf8",
  timeout: 60_000,
  env: { ...process.env, EVIDENCE_RESULT_FILE },
});
if (evidenceProbe.status !== 0) {
  fail(`evidence entry probe process failed: ${(evidenceProbe.stderr ?? "").slice(0, 400)}`);
} else {
  let r;
  try {
    r = JSON.parse(readFileSync(EVIDENCE_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`evidence entry probe produced no result file: ${String(err)}`);
  }
  if (r) {
    const problems = [];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!same(r.keys, EVIDENCE_EXPECTED_KEYS)) problems.push(`must export exactly ${JSON.stringify(EVIDENCE_EXPECTED_KEYS)}, got ${JSON.stringify(r.keys)}`);
    if (r.sameFunctions !== true) problems.push("is not the same code as the core root exports");
    if (!same(r.verdicts, ["PASS", "FAIL", "STALE", "UNKNOWN"])) problems.push(`contracts verdicts: ${JSON.stringify(r.verdicts)}`);
    if (r.current?.[0]?.verdict !== "PASS") problems.push(`current check: ${JSON.stringify(r.current)}`);
    if (r.failed?.[0]?.verdict !== "FAIL") problems.push(`failed check: ${JSON.stringify(r.failed)}`);
    if (r.stale?.[0]?.verdict !== "STALE") problems.push(`stale check: ${JSON.stringify(r.stale)}`);
    if (r.overall !== "FAIL") problems.push(`overall verdict: ${JSON.stringify(r.overall)}`);
    if (r.worst !== "UNKNOWN") problems.push(`worst verdict: ${JSON.stringify(r.worst)}`);
    if (r.strength !== "PASS") problems.push(`strength verdict: ${JSON.stringify(r.strength)}`);
    for (const p of problems) fail(`${EVIDENCE_ENTRY_SPECIFIER}: ${p}`);
    if (problems.length === 0) {
      console.log("evidence entry ok: five functions, same code as the core root, freshness and strength cases hold");
    }
  }
}

try {
  const allowedDirs = [
    path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "core", "dist", "evidence") + path.sep,
  ];
  const seen = new Set();
  const queue = [resolveInstalledSubpath(EVIDENCE_ENTRY_SPECIFIER)];
  const problems = [];
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!allowedDirs.some((dir) => file.startsWith(dir))) problems.push(`reaches ${path.relative(consumerDir, file)}`);
    for (const spec of jsImportSpecifiers(readFileSync(file, "utf8"))) {
      if (spec.startsWith("./") || spec.startsWith("../")) queue.push(path.resolve(path.dirname(file), spec));
      else problems.push(`${path.relative(consumerDir, file)} imports ${spec}`);
    }
  }
  const files = [...seen];
  const contents = files.map((f) => readFileSync(f));
  const raw = contents.reduce((n, b) => n + b.length, 0);
  const gzip = gzipSync(Buffer.concat(contents), { level: 9 }).length;
  for (const p of problems) fail(`evidence entry runtime graph: ${p}`);
  if (raw > EVIDENCE_BUDGET_BYTES) fail(`evidence entry runtime payload ${raw} B exceeds the ${EVIDENCE_BUDGET_BYTES} B budget`);
  console.log(
    `evidence entry payload: ${files.length} files, ${raw} B uncompressed, ${gzip} B gzip ` +
      `(${files.map((f) => path.relative(path.join(consumerDir, "node_modules"), f)).join(", ")})`,
  );
} catch (err) {
  fail(`evidence entry runtime graph could not be resolved: ${String(err)}`);
}

// ---------------------------------------------------------------------------
// 2. Manifest hygiene + 3. semver inter-package dependencies
// ---------------------------------------------------------------------------
const versions = {};
for (const name of PUBLIC_PACKAGES) {
  const manifestPath = path.join(consumerDir, "node_modules", name, "package.json");
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (err) {
    fail(`installed manifest missing/unreadable: ${name} (${String(err)})`);
    continue;
  }
  versions[name] = manifest.version;
  for (const [dep, range] of Object.entries({ ...manifest.dependencies, ...manifest.peerDependencies })) {
    if (String(range).includes("workspace:") || String(range).startsWith("file:")) {
      fail(`protocol leakage: ${name} depends on ${dep}@${range} after packing`);
    }
  }
}

/** Minimal ^X.Y.Z / ~X.Y.Z / exact satisfier for the inter-package check. */function satisfies(range, version) {
  const r = String(range);
  const v = String(version).split(".").map(Number);
  const caret = /^\^(\d+)\.(\d+)\.(\d+)/.exec(r);
  if (caret) {
    const [maj, min] = [Number(caret[1]), Number(caret[2])];
    return v[0] === maj && (v[0] > maj || v[1] > min || v[1] === min);
  }
  const tilde = /^~(\d+)\.(\d+)\.(\d+)/.exec(r);
  if (tilde) {
    return v[0] === Number(tilde[1]) && v[1] === Number(tilde[2]);
  }
  return r === version;
}

for (const name of PUBLIC_PACKAGES) {
  const manifestPath = path.join(consumerDir, "node_modules", name, "package.json");
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  } catch {
    continue;
  }
  for (const [dep, range] of Object.entries(manifest.dependencies ?? {})) {
    if (!dep.startsWith("@agentic-sdlc-kit/")) continue;
    const installed = versions[dep];
    if (!installed) {
      fail(`${name} depends on ${dep} but it is not installed`);
      continue;
    }
    if (!satisfies(range, installed)) {
      fail(`${name} depends on ${dep}@${range} but the installed version is ${installed}`);
    } else {
      console.log(`dep ok: ${name} -> ${dep}@${range} (installed ${installed})`);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. The MCP server from the cli tarball answers tools/list
// ---------------------------------------------------------------------------
const HANDSHAKE = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "package-consumer-check", version: "1.0.0" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
];
const kitBin = path.join(consumerDir, "node_modules", ".bin", process.platform === "win32" ? "kit.cmd" : "kit");
const mcp = spawnSync(kitBin, ["mcp"], {
  cwd: consumerDir,
  input: `${HANDSHAKE.map((m) => JSON.stringify(m)).join("\n")}\n`,
  encoding: "utf8",
  timeout: 60_000,
});
let toolsCount = null;
for (const line of (mcp.stdout ?? "").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) continue;
  try {
    const msg = JSON.parse(trimmed);
    if (msg.id === 2 && msg.result?.tools) toolsCount = msg.result.tools.length;
  } catch {
    // non-JSON noise on stdout would itself be a protocol violation; ignore frame noise
  }
}
if (toolsCount === null) {
  fail(`kit mcp did not answer tools/list from the consumer install (exit ${mcp.status}; stderr: ${(mcp.stderr ?? "").slice(0, 200)})`);
} else {
  // The documented tool count comes from the installed contracts package itself.
  const countProbe = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "const c = await import('@agentic-sdlc-kit/contracts'); console.log(c.AGENT_TOOL_NAMES.length)"],
    { cwd: consumerDir, encoding: "utf8", timeout: 30_000 },
  );
  const documented = Number(countProbe.stdout?.trim());
  if (!Number.isInteger(documented)) {
    fail(`cannot read AGENT_TOOL_NAMES from the installed contracts package (${countProbe.stderr?.slice(0, 200)})`);
  } else if (documented !== toolsCount) {
    fail(`MCP tools drift: server lists ${toolsCount} tools, contracts documents ${documented}`);
  } else {
    console.log(`mcp ok: tools/list returned ${toolsCount} tools, matching AGENT_TOOL_NAMES`);
  }
}

// ---------------------------------------------------------------------------
if (errors.length > 0) {
  console.error(`package-consumer check FAILED: ${errors.length} error(s)`);
  process.exit(1);
}
console.log(`package-consumer check OK: ${PUBLIC_PACKAGES.length} packages verified from the packed tarballs`);
