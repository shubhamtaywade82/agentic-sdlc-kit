// packages/core/src/code-intelligence/snapshot-store.ts
//
// Persists bounded, auditable code-intelligence snapshots under
// `.ai-kit/runs/<run-id>/code-intelligence/<kind>.json` with fail-open support.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
  CodeIntelligenceProvider,
  CodeIntelligenceSnapshotKind,
  TypedImpactAnalysis,
} from '@agentic-sdlc-kit/contracts';
import { CodeIntelligenceSnapshotKindSchema } from '@agentic-sdlc-kit/contracts';
import { kitStateRoot } from '../workflows/state-root.js';

const RUN_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

function resolveSnapshotPath(
  projectRoot: string,
  runId: string,
  kind: CodeIntelligenceSnapshotKind,
): string {
  if (!RUN_ID_PATTERN.test(runId) || runId === '.' || runId === '..') {
    throw new Error(`Invalid runId for code-intelligence snapshot: ${runId}`);
  }
  const safeKind = CodeIntelligenceSnapshotKindSchema.parse(kind);
  const runsRoot = path.resolve(kitStateRoot(projectRoot), 'runs');
  const target = path.resolve(runsRoot, runId, 'code-intelligence', `${safeKind}.json`);
  if (!target.startsWith(runsRoot + path.sep)) {
    throw new Error(`Snapshot path escapes the runs boundary: ${target}`);
  }
  return target;
}

export async function writeCodeIntelligenceSnapshot(options: {
  projectRoot: string;
  runId: string;
  kind: CodeIntelligenceSnapshotKind;
  payload: unknown;
}): Promise<string> {
  const filePath = resolveSnapshotPath(options.projectRoot, options.runId, options.kind);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(options.payload, null, 2)}\n`, 'utf8');
  return filePath;
}

export async function readCodeIntelligenceSnapshot<T = unknown>(options: {
  projectRoot: string;
  runId: string;
  kind: CodeIntelligenceSnapshotKind;
}): Promise<T | null> {
  const filePath = resolveSnapshotPath(options.projectRoot, options.runId, options.kind);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export type StageIntelligenceOutcome =
  | {
      readonly status: 'collected';
      readonly impactPath: string;
      readonly analysis: TypedImpactAnalysis;
    }
  | { readonly status: 'degraded'; readonly reason: string };

export async function collectImpactSnapshot(options: {
  provider: CodeIntelligenceProvider;
  projectRoot: string;
  runId: string;
  repoId: string;
  query: string;
  changedFiles: string[];
  failOpen?: boolean;
}): Promise<StageIntelligenceOutcome> {
  try {
    const analysis = await options.provider.analyzeImpact(
      options.repoId,
      options.query,
      options.changedFiles,
    );
    const impactPath = await writeCodeIntelligenceSnapshot({
      projectRoot: options.projectRoot,
      runId: options.runId,
      kind: 'impact-analysis',
      payload: analysis,
    });
    return { status: 'collected', impactPath, analysis };
  } catch (err) {
    if (options.failOpen === false) throw err;
    return { status: 'degraded', reason: err instanceof Error ? err.message : String(err) };
  }
}
