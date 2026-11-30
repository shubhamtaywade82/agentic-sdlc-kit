// packages/core/src/improvement/repo-scan.ts
// Scans a git checkout and returns a schema-valid ScanReport.
import path from 'node:path';
import { FINDING_SCHEMA_VERSION, type ScanReport } from '@agentic-sdlc-kit/contracts';
import { scanText } from './scan.js';
import { DEFAULT_IGNORES, isIgnored, listFiles, loadIgnores, readScannable } from './files.js';

export interface ScanRepoOptions {
  readonly root: string;
  /** Scan only files changed since this base ref or SHA. Omit for a full tracked-file scan. */
  readonly changedOnly?: string;
  /** Ignore file of globs. Defaults to `<root>/.ai-kit/scan-ignore` (ADR-0008: config lives in .ai-kit). */
  readonly ignoreFile?: string;
  readonly extraIgnores?: ReadonlyArray<string>;
}

export async function scanRepo(opts: ScanRepoOptions): Promise<ScanReport> {
  const root = path.resolve(opts.root);
  const fileIgnores = await loadIgnores(opts.ignoreFile ?? path.join(root, '.ai-kit', 'scan-ignore'));
  const ignores = [...DEFAULT_IGNORES, ...fileIgnores, ...(opts.extraIgnores ?? [])];
  const files = (await listFiles(root, opts.changedOnly)).filter((f) => !isIgnored(f, ignores));

  const findings = [];
  let scannedFiles = 0;
  let skippedFiles = 0;
  for (const rel of files) {
    const text = await readScannable(root, rel);
    if (text === null) {
      skippedFiles++;
      continue;
    }
    scannedFiles++;
    findings.push(...scanText(text, rel));
  }
  return {
    schemaVersion: FINDING_SCHEMA_VERSION,
    mode: opts.changedOnly ? `changed-since:${opts.changedOnly}` : 'full',
    scannedFiles,
    skippedFiles,
    ignoredGlobs: ignores.length,
    findings,
  };
}
