// .github/scripts/package-consumer-check/testing-package.mjs
//
// 1a. KIT-019: the testing package's published code imports vitest.
// 1a2. KIT-020: no test sources ship in the package tarballs.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PUBLIC_PACKAGES, consumerDir, fail } from "./context.mjs";

/**
 * The assertion helpers (dist/assertions, dist/validators) call vitest's `expect` at runtime: they run
 * under the consumer's test runner. The manifest must therefore DECLARE vitest, or a clean install cannot
 * import the package. The consumer lives outside the repository checkout, so an undeclared import fails
 * the entry-point probe instead of resolving by accident from the monorepo's own node_modules.
 */
export function checkTestingDeclaresVitest() {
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

/**
 * Every public package ships its src/ for debuggability; the test sources are excluded
 * (files: !src/**\/*.test.ts): they import vitest and are not consumable product code.
 */
export function checkNoTestSourcesShipped() {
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
