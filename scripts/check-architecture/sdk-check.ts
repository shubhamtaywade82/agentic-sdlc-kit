// scripts/check-architecture/sdk-check.ts
// Whole-repo pass for the @modelcontextprotocol SDK boundary (ADR-0029), delegated to sdk-boundary.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { isSdkScannedFile, sdkImportViolations } from '../sdk-boundary.js';
import { listTsFiles } from './scan.js';
import type { Violation } from './types.js';

/**
 * The boundary is walked from the repo root, so a module file anywhere is scanned and a new
 * top-level directory cannot escape the gate. Build outputs (node_modules, dist), the git
 * directory, and .github are skipped by name; none of them is first-party source. No
 * per-directory list is maintained, so there is no list to drift out of the tree it claims
 * to cover. .github is skipped because its only module files are the vendored ci-agent
 * action (SEC-01): a verbatim copy of upstream code pinned to a SHA and guarded byte-for-byte
 * by .github/actions/ci-agent/MANIFEST.json, whose file list is closed — anything added
 * there fails the manifest check in scripts/workflow-permissions.test.ts. That hash gate,
 * not the import-boundary scan, is the integrity authority for vendored code.
 */
const SDK_ROOT_SKIP = new Set(['node_modules', 'dist', '.git', '.github']);

export async function checkSdkBoundary(root: string): Promise<Violation[]> {
  const violations: Violation[] = [];
  for (const file of await listTsFiles(root, isSdkScannedFile, SDK_ROOT_SKIP)) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const source = await fs.readFile(file, 'utf8');
    for (const finding of sdkImportViolations(rel, source)) {
      violations.push({
        pkg: 'mcp-sdk',
        file: rel,
        importStatement: finding.specifier,
        reason: finding.reason,
      });
    }
  }
  return violations;
}
