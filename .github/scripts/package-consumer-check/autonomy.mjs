// .github/scripts/package-consumer-check/autonomy.mjs
//
// 1b. The autonomy policy API, as a consumer reaches it: the runtime decision (including fail-closed on
// an unknown kind), the rule internals kept private, and a strict TypeScript consumer that compiles
// against the published declarations. TypeScript and @types/node must already be installed in
// <consumer>/autonomy-types-check (the workflow installs the workspace's pinned versions); their
// absence is a failure.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { consumerDir, fail } from "./context.mjs";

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

// The strict consumer: the function from core, the types from contracts, and the tdd-gate and evidence
// subpaths. Kept as module data so the check functions stay short.
const CONSUMER_TS = [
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
];

const TSCONFIG = {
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
};

/** Runs the autonomy probe and returns its result, or undefined after reporting the failure. */
function runAutonomyProbe() {
  const autonomy = spawnSync(process.execPath, ["--input-type=module", "-e", AUTONOMY_PROBE], {
    cwd: consumerDir,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, AUTONOMY_RESULT_FILE },
  });
  if (autonomy.status !== 0) {
    fail(`autonomy probe process failed: ${(autonomy.stderr ?? "").slice(0, 400)}`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(AUTONOMY_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`autonomy probe produced no result file: ${String(err)}`);
    return undefined;
  }
}

/** The runtime decisions the published policy must make, and the exports it must keep private. */
function checkAutonomyResult(r) {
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

/** Writes the strict consumer project into its own npm project inside the consumer. */
function writeTypecheckProject(tsDir) {
  mkdirSync(tsDir, { recursive: true });
  writeFileSync(path.join(tsDir, "consumer.ts"), CONSUMER_TS.join("\n"));
  writeFileSync(path.join(tsDir, "tsconfig.json"), JSON.stringify(TSCONFIG));
}

/**
 * Type-checks the strict consumer. Its tooling lives in its own project, so it never changes the
 * consumer's installed tree; package imports still resolve up to the consumer's node_modules.
 */
function runTypecheck(tsDir) {
  const tsc = path.join(tsDir, "node_modules", "typescript", "bin", "tsc");
  if (!existsSync(tsc)) {
    fail(`typescript is not installed in ${tsDir} (${tsc}); the autonomy type check cannot run`);
    return;
  }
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

export function checkAutonomyPolicy() {
  const r = runAutonomyProbe();
  if (r) checkAutonomyResult(r);
  const tsDir = path.join(consumerDir, "autonomy-types-check");
  writeTypecheckProject(tsDir);
  runTypecheck(tsDir);
}
