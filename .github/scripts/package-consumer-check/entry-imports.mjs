// .github/scripts/package-consumer-check/entry-imports.mjs
//
// 1. Entry-point imports from the consumer install.
// The probe writes its result to a file: importing @agentic-sdlc-kit/cli prints a banner on stdout
// (the bin entry point), so stdout cannot carry the result. Import specifiers are written as quoted
// literals, one record per package, so the ADR-0029 boundary scanner can read every dynamic import
// this module spells out.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { IMPORTABLE_PACKAGES, consumerDir, fail } from "./context.mjs";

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
await record("@agentic-sdlc-kit/cockpit", () => import("@agentic-sdlc-kit/cockpit"));
writeFileSync(process.env.RESULT_FILE, JSON.stringify(results));
`;

/** Runs the probe in the consumer, then reports each importable package's result. */
export function checkEntryImports() {
  const probe = spawnSync(process.execPath, ["--input-type=module", "-e", PROBE], {
    cwd: consumerDir,
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, RESULT_FILE },
  });
  if (probe.status !== 0) {
    fail(`import probe process failed: ${probe.stderr.slice(0, 400)}`);
    return;
  }
  let results;
  try {
    results = JSON.parse(readFileSync(RESULT_FILE, "utf8"));
  } catch (err) {
    fail(`import probe produced no result file: ${String(err)}`);
    return;
  }
  for (const name of IMPORTABLE_PACKAGES) {
    const r = results[name];
    if (!r?.ok) fail(`entry-point import of ${name} failed: ${r?.error ?? "no result"}`);
    else console.log(`import ok: ${name} (${r.exports} named exports)`);
  }
}
