// .github/scripts/package-consumer-check/tdd-gate-entry.mjs
//
// 1d. The host TDD write gate entry, as agentic-mods tdd-conductor bundles it (ADR-0051): the subpath
// exports exactly the four gate functions (tddWriteVerdict since ADR-0052), is the same code as the core root, keeps the shipped table, with no cycle open advises only at advisory strictness,
// and fails closed, and its runtime import graph reaches only the gate and the contracts vocabulary.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { consumerDir, fail } from "./context.mjs";
import { payloadLine, walkRuntimeGraph } from "./subpath.mjs";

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
    gate.tddWriteVerdict("idle", ctx("enforced", false)).verdict,
  ];
}
if (typeof gate.isTestPath === "function") {
  out.paths = ["src/a.test.ts", "pkg/__tests__/x.js", "foo_test.go", "tests/test_x.py", "src/app.ts", "src\\\\b.spec.ts"].map((p) => gate.isTestPath(p));
}
writeFileSync(process.env.TDD_RESULT_FILE, JSON.stringify(out));
`;

/** Runs the tdd-gate probe in the consumer and returns its result, or undefined after reporting why. */
function runTddProbe() {
  const tddProbe = spawnSync(process.execPath, ["--input-type=module", "-e", TDD_PROBE], {
    cwd: consumerDir,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, TDD_RESULT_FILE },
  });
  if (tddProbe.status !== 0) {
    fail(`tdd-gate entry probe process failed: ${(tddProbe.stderr ?? "").slice(0, 400)}`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(TDD_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`tdd-gate entry probe produced no result file: ${String(err)}`);
    return undefined;
  }
}

/** The gate's exports, its table, and its fail-closed cases, as the probe reports them. */
function tddResultProblems(r) {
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
  if (!same(r.verdicts, ["advise", "deny", "deny", "allow", "deny", "deny", "deny"])) problems.push(`tddWriteVerdict cases: ${JSON.stringify(r.verdicts)}`);
  if (!same(r.paths, [true, true, true, true, false, true])) problems.push(`isTestPath corpus: ${JSON.stringify(r.paths)}`);
  return problems;
}

export function checkTddGateProbe() {
  const r = runTddProbe();
  if (!r) return;
  const problems = tddResultProblems(r);
  for (const p of problems) fail(`${TDD_ENTRY_SPECIFIER}: ${p}`);
  if (problems.length === 0) {
    console.log("tdd-gate entry ok: four functions, same code as the core root, table, write-verdict and fail-closed cases hold");
  }
}

export function checkTddGateGraph() {
  try {
    const graph = walkRuntimeGraph(TDD_ENTRY_SPECIFIER, {
      allowedDirs: [
        path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "core", "dist", "tdd") + path.sep,
        path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "contracts", "dist", "control-plane") + path.sep,
      ],
      allowedBare: TDD_ALLOWED_BARE,
    });
    for (const p of graph.problems) fail(`tdd-gate entry runtime graph: ${p}`);
    if (graph.raw > TDD_BUDGET_BYTES) {
      fail(`tdd-gate entry runtime payload ${graph.raw} B exceeds the ${TDD_BUDGET_BYTES} B budget`);
    }
    console.log(payloadLine("tdd-gate entry", graph));
  } catch (err) {
    fail(`tdd-gate entry runtime graph could not be resolved: ${String(err)}`);
  }
}
