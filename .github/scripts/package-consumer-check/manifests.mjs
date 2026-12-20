// .github/scripts/package-consumer-check/manifests.mjs
//
// 2. Manifest hygiene: no workspace: or file: protocol survives packing.
// 3. Semver inter-package dependencies: each ^X.Y.Z or ~X.Y.Z range is satisfied by the version
//    actually installed from the tarballs.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC_PACKAGES, consumerDir, fail } from "./context.mjs";

async function readManifest(name) {
  const manifestPath = path.join(consumerDir, "node_modules", name, "package.json");
  return JSON.parse(await readFile(manifestPath, "utf8"));
}

/** Reads every public manifest and records its version; a protocol range fails the check. */
async function checkManifestHygiene() {
  const versions = {};
  for (const name of PUBLIC_PACKAGES) {
    let manifest;
    try {
      manifest = await readManifest(name);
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
  return versions;
}

/** Minimal ^X.Y.Z / ~X.Y.Z / exact satisfier for the inter-package check. */
function satisfies(range, version) {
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

/** Each Kit dependency of each public package must be installed, and its range must hold. */
async function checkInterPackageRanges(versions) {
  for (const name of PUBLIC_PACKAGES) {
    let manifest;
    try {
      manifest = await readManifest(name);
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
}

export async function checkManifestsAndDependencies() {
  const versions = await checkManifestHygiene();
  await checkInterPackageRanges(versions);
}
