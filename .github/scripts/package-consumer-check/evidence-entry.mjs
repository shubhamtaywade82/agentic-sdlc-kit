// .github/scripts/package-consumer-check/evidence-entry.mjs
//
// 1e. The evidence verdict entry, as agentic-mods evidence-gate bundles it (CD-02, ENF-05): the subpath
// exports exactly the five evidence functions, is the same code as the core root, judges current, failed
// and stale checks fail-closed and reads the strength verdict. Its runtime graph reaches only the
// evidence modules, with no bare imports at all.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { consumerDir, fail } from "./context.mjs";
import { payloadLine, walkRuntimeGraph } from "./subpath.mjs";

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

/** Runs the evidence probe in the consumer and returns its result, or undefined after reporting why. */
function runEvidenceProbe() {
  const evidenceProbe = spawnSync(process.execPath, ["--input-type=module", "-e", EVIDENCE_PROBE], {
    cwd: consumerDir,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, EVIDENCE_RESULT_FILE },
  });
  if (evidenceProbe.status !== 0) {
    fail(`evidence entry probe process failed: ${(evidenceProbe.stderr ?? "").slice(0, 400)}`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(EVIDENCE_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`evidence entry probe produced no result file: ${String(err)}`);
    return undefined;
  }
}

/** The verdicts the evidence entry must give, as the probe reports them. */
function evidenceResultProblems(r) {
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
  return problems;
}

export function checkEvidenceProbe() {
  const r = runEvidenceProbe();
  if (!r) return;
  const problems = evidenceResultProblems(r);
  for (const p of problems) fail(`${EVIDENCE_ENTRY_SPECIFIER}: ${p}`);
  if (problems.length === 0) {
    console.log("evidence entry ok: five functions, same code as the core root, freshness and strength cases hold");
  }
}

export function checkEvidenceGraph() {
  try {
    const graph = walkRuntimeGraph(EVIDENCE_ENTRY_SPECIFIER, {
      allowedDirs: [path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "core", "dist", "evidence") + path.sep],
      allowedBare: new Set(),
    });
    for (const p of graph.problems) fail(`evidence entry runtime graph: ${p}`);
    if (graph.raw > EVIDENCE_BUDGET_BYTES) {
      fail(`evidence entry runtime payload ${graph.raw} B exceeds the ${EVIDENCE_BUDGET_BYTES} B budget`);
    }
    console.log(payloadLine("evidence entry", graph));
  } catch (err) {
    fail(`evidence entry runtime graph could not be resolved: ${String(err)}`);
  }
}
