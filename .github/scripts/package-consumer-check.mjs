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
//      core root, and its runtime import graph stays within the engine and the vocabulary
//   1d. the host TDD write gate entry: @agentic-sdlc-kit/core/tdd-gate (ADR-0051); four gate functions, tddWriteVerdict since ADR-0052, advises with no cycle open only at advisory strictness
//   1e. the evidence verdict entry: @agentic-sdlc-kit/core/evidence (CD-02, ENF-05)
//   4. the MCP server shipped in the cli tarball starts and returns the documented
//      tool schemas, with the tool count matching AGENT_TOOL_NAMES from the installed
//      contracts package (the drift test in mcp-server.test.ts holds the same equality)
//
// The checks live under ./package-consumer-check/, one module per section, and run here in order.
//
// Usage: node .github/scripts/package-consumer-check.mjs <consumerDir>
// Exit codes: 0 all checks pass, 1 any check fails (reasons on stderr).

import { checkEntryImports } from "./package-consumer-check/entry-imports.mjs";
import { checkNoTestSourcesShipped, checkTestingDeclaresVitest } from "./package-consumer-check/testing-package.mjs";
import { checkAutonomyPolicy } from "./package-consumer-check/autonomy.mjs";
import { checkLightEntryGraph, checkLightEntryProbe } from "./package-consumer-check/light-entry.mjs";
import { checkTddGateGraph, checkTddGateProbe } from "./package-consumer-check/tdd-gate-entry.mjs";
import { checkEvidenceGraph, checkEvidenceProbe } from "./package-consumer-check/evidence-entry.mjs";
import { checkManifestsAndDependencies } from "./package-consumer-check/manifests.mjs";
import { checkMcpToolsList } from "./package-consumer-check/mcp.mjs";
import { PUBLIC_PACKAGES, errors } from "./package-consumer-check/context.mjs";

checkEntryImports();
checkTestingDeclaresVitest();
checkNoTestSourcesShipped();
checkAutonomyPolicy();
checkLightEntryProbe();
checkLightEntryGraph();
checkTddGateProbe();
checkTddGateGraph();
checkEvidenceProbe();
checkEvidenceGraph();
await checkManifestsAndDependencies();
checkMcpToolsList();

// ---------------------------------------------------------------------------
if (errors.length > 0) {
  console.error(`package-consumer check FAILED: ${errors.length} error(s)`);
  process.exit(1);
}
console.log(`package-consumer check OK: ${PUBLIC_PACKAGES.length} packages verified from the packed tarballs`);
