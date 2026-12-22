// packages/core/src/work/artifact-discovery.ts
//
// Discover existing engineering artifacts in a repository.
// Read-only: scans docs/ and .ai-kit/ for specs, plans, ADRs, tests, etc.
// Never fabricates artifacts — only reports what exists on disk.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { kitStateRoot } from '../workflows/state-root.js';
import type { ArtifactReference } from '@agentic-sdlc-kit/contracts';

const ARTIFACT_PATTERNS: ReadonlyArray<{
  type: ArtifactReference['type'];
  pattern: RegExp;
  scanDir: string;
  maxDepth: number;
}> = [
  { type: 'spec', pattern: /^SPEC\.md$/, scanDir: 'docs/specifications/features', maxDepth: 2 },
  { type: 'plan', pattern: /^plan\.json$/, scanDir: 'docs/plans', maxDepth: 2 },
  { type: 'adr', pattern: /^ADR-\d{4}.*\.md$/, scanDir: 'docs/adr', maxDepth: 1 },
  { type: 'adr', pattern: /^ADR-\d{4}.*\.md$/, scanDir: 'docs/architecture/adr', maxDepth: 1 },
  { type: 'spec', pattern: /^SPEC\.md$/, scanDir: 'docs/specs', maxDepth: 2 },
  { type: 'spec', pattern: /^SCENARIOS\.md$/, scanDir: 'docs/specifications/features', maxDepth: 2 },
  { type: 'evidence', pattern: /^criteria-lock\.json$/, scanDir: 'docs/plans', maxDepth: 2 },
];

const TEST_PATTERNS = [
  { pattern: /\.test\.(ts|js|tsx|jsx)$/, dirs: ['tests', 'spec'] },
  { pattern: /\.spec\.(ts|js|tsx|jsx)$/, dirs: ['tests', 'spec'] },
];

async function exists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function scanDirectory(
  root: string,
  scanDir: string,
  pattern: RegExp,
  type: ArtifactReference['type'],
  maxDepth: number,
  depth: number = 0,
  repository: string = path.basename(root),
): Promise<ArtifactReference[]> {
  const results: ArtifactReference[] = [];
  if (depth > maxDepth) return results;

  const fullDir = path.join(root, scanDir);
  if (!(await exists(fullDir))) return results;

  let entries: string[];
  try {
    entries = await fs.readdir(fullDir);
  } catch {
    return results;
  }

  for (const entry of entries) {
    // Skip node_modules, hidden directories, and build output
    if (entry === 'node_modules' || entry.startsWith('.') || entry === 'dist') continue;

    const fullPath = path.join(fullDir, entry);
    let stat;
    try {
      stat = await fs.stat(fullPath);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      const subResults = await scanDirectory(
        root,
        path.join(scanDir, entry),
        pattern,
        type,
        maxDepth,
        depth + 1,
        repository,
      );
      results.push(...subResults);
    } else if (stat.isFile() && pattern.test(entry)) {
      const relPath = path.relative(root, fullPath);
      results.push({
        id: `${type}-${relPath.replace(/\//g, '-')}`,
        type,
        path: relPath,
        repository,
      });
    }
  }

  return results;
}

/**
 * Discover existing test files in a repository.
 */
async function discoverTests(projectRoot: string): Promise<ArtifactReference[]> {
  const results: ArtifactReference[] = [];
  const repoName = path.basename(projectRoot);

  for (const { pattern, dirs } of TEST_PATTERNS) {
    for (const dir of dirs) {
      const found = await scanDirectory(projectRoot, dir, pattern, 'test', 5, 0, repoName);
      results.push(...found);
    }
  }

  // Deduplicate by path
  const seen = new Set<string>();
  const unique: ArtifactReference[] = [];
  for (const art of results) {
    if (!seen.has(art.path)) {
      seen.add(art.path);
      unique.push(art);
    }
  }

  return unique;
}

/**
 * Discover existing feature runs in a repository.
 */
async function discoverFeatureRuns(projectRoot: string): Promise<ArtifactReference[]> {
  const results: ArtifactReference[] = [];
  const repoName = path.basename(projectRoot);
  const stateDir = path.join(kitStateRoot(projectRoot), 'state', 'feature-runs');

  if (!(await exists(stateDir))) return results;

  let entries: string[];
  try {
    entries = await fs.readdir(stateDir);
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue;
    const featureId = entry.slice(0, -'.json'.length);
    results.push({
      id: `run-${featureId}`,
      type: 'review', // feature runs are tracked as review-type artifacts
      path: path.relative(projectRoot, path.join(stateDir, entry)),
      repository: repoName,
    });
  }

  return results;
}

/**
 * Discover existing engineering artifacts in a repository.
 *
 * Scans for specs, plans, ADRs, tests, and feature runs in standard locations.
 * Read-only. Returns only what exists on disk — never fabricates.
 */
export async function discoverArtifacts(projectRoot: string): Promise<ArtifactReference[]> {
  const results: ArtifactReference[] = [];
  const repoName = path.basename(projectRoot);

  // Standard artifact patterns
  for (const { type, pattern, scanDir, maxDepth } of ARTIFACT_PATTERNS) {
    const found = await scanDirectory(projectRoot, scanDir, pattern, type, maxDepth, 0, repoName);
    results.push(...found);
  }

  // Test files
  const tests = await discoverTests(projectRoot);
  results.push(...tests);

  // Feature runs
  const runs = await discoverFeatureRuns(projectRoot);
  results.push(...runs);

  // Deduplicate by path
  const seen = new Set<string>();
  const unique: ArtifactReference[] = [];
  for (const art of results) {
    if (!seen.has(art.path)) {
      seen.add(art.path);
      unique.push(art);
    }
  }

  return unique;
}
