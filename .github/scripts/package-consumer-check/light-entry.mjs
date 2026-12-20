// .github/scripts/package-consumer-check/light-entry.mjs
//
// 1c. The lightweight policy entry, as an installed hook bundles it: @agentic-sdlc-kit/core/autonomy
// decides like the core root (same function), and its installed runtime import graph reaches only the
// engine and @agentic-sdlc-kit/contracts/autonomy, within a byte budget.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { consumerDir, fail } from "./context.mjs";
import { payloadLine, walkRuntimeGraph } from "./subpath.mjs";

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

/** Runs the light-entry probe and checks its exports and decisions. */
export function checkLightEntryProbe() {
  const light = spawnSync(process.execPath, ["--input-type=module", "-e", LIGHT_PROBE], {
    cwd: consumerDir,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, LIGHT_RESULT_FILE },
  });
  if (light.status !== 0) {
    fail(`light entry probe process failed: ${(light.stderr ?? "").slice(0, 400)}`);
    return;
  }
  let r;
  try {
    r = JSON.parse(readFileSync(LIGHT_RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`light entry probe produced no result file: ${String(err)}`);
    return;
  }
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

/** The installed runtime graph of the light entry: only the engine, the vocabulary, and the byte budget. */
export function checkLightEntryGraph() {
  try {
    const graph = walkRuntimeGraph(LIGHT_ENTRY_SPECIFIER, {
      allowedDirs: [
        path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "core", "dist", "autonomy") + path.sep,
        path.join(consumerDir, "node_modules", "@agentic-sdlc-kit", "contracts", "dist", "control-plane") + path.sep,
      ],
      allowedBare: LIGHT_ALLOWED_BARE,
    });
    for (const p of graph.problems) fail(`light entry runtime graph: ${p}`);
    if (graph.raw > LIGHT_BUDGET_BYTES) {
      fail(`light entry runtime payload ${graph.raw} B exceeds the ${LIGHT_BUDGET_BYTES} B budget`);
    }
    console.log(payloadLine("light entry", graph));
  } catch (err) {
    fail(`light entry runtime graph could not be resolved: ${String(err)}`);
  }
}
