// packages/core/src/acceptance-contracts/gate.ts
//
// WF-04: wire the S1 "protected acceptance contract evaluator" into the
// feature-run completion path. The evaluator was complete and exported
// but called by nothing outside tests — a later ticket could still
// silently weaken earlier tests. This gate makes the discipline real:
// when a contract file exists for the feature, finalize refuses unless
// previously accepted tests and declared compatibility facts remain
// intact against their immutable base commits.
//
// Contract file convention: docs/acceptance-contracts/<FEATURE-ID>.json
// — a single AcceptanceContract object or an array of them. Opt-in per
// feature: no file means nothing to enforce (existing runs unaffected).

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AcceptanceContractSchema,
  Errors,
  type AcceptanceContract,
  type ContractViolation,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { evaluateContracts, type ContractSnapshotReader } from './evaluator.js';
import { assertSafeIdSegment } from '../workflows/tdd-run-store.js';

const execFileAsync = promisify(execFile);

/** Git-backed snapshot reader: the base commit is immutable by definition. */
export class GitContractSnapshotReader implements ContractSnapshotReader {
  constructor(private readonly root: string) {}

  async hasCommit(commit: string): Promise<boolean> {
    try {
      await execFileAsync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: this.root });
      return true;
    } catch {
      return false;
    }
  }

  async readAtCommit(commit: string, filePath: string): Promise<string | null> {
    try {
      const { stdout } = await execFileAsync('git', ['show', `${commit}:${filePath}`], {
        cwd: this.root,
        maxBuffer: 16 * 1024 * 1024,
      });
      return stdout;
    } catch {
      return null;
    }
  }

  async readWorktree(filePath: string): Promise<string | null> {
    try {
      return await fs.readFile(path.join(this.root, filePath), 'utf8');
    } catch {
      return null;
    }
  }
}

export const CONTRACTS_DIR = 'docs/acceptance-contracts';

export interface FeatureContracts {
  /** False when no contract file exists for the feature (opt-in discipline). */
  readonly exists: boolean;
  readonly contracts: readonly AcceptanceContract[];
}

/**
 * Load `docs/acceptance-contracts/<featureId>.json` if present. A missing
 * file is the opt-out; a malformed or schema-invalid file fails closed —
 * a contract that cannot be parsed is not a contract that can be trusted.
 */
export async function loadFeatureContracts(
  projectRoot: string,
  featureId: string,
): Promise<Result<FeatureContracts>> {
  assertSafeIdSegment(featureId);
  const file = path.join(projectRoot, CONTRACTS_DIR, `${featureId}.json`);
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: true, value: { exists: false, contracts: [] } };
    }
    return {
      ok: false,
      error: Errors.contractInvalid(`Failed to read acceptance contracts at ${file}: ${(err as Error).message}`),
    };
  }

  let candidate: unknown;
  try {
    candidate = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      error: Errors.contractInvalid(`Malformed acceptance contract file ${file}: ${(err as Error).message}`),
    };
  }

  const entries = Array.isArray(candidate) ? candidate : [candidate];
  const contracts: AcceptanceContract[] = [];
  for (const entry of entries) {
    const parsed = AcceptanceContractSchema.safeParse(entry);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      return {
        ok: false,
        error: Errors.contractInvalid(`Invalid acceptance contract in ${file}: ${detail}`),
      };
    }
    contracts.push(parsed.data);
  }
  return { ok: true, value: { exists: contracts.length > 0, contracts } };
}

/** One human-readable line per violation, for the refusal message. */
export function describeContractViolation(v: ContractViolation): string {
  switch (v.kind) {
    case 'deleted-file':
      return `protected test file deleted: ${v.path}`;
    case 'deleted-example':
      return `protected test example removed in ${v.path}: "${v.name}"`;
    case 'changed-assertion':
      return v.after
        ? `assertion changed in ${v.path}:${v.line} — was: ${v.before} / now: ${v.after}`
        : `assertion no longer present at ${v.path}:${v.line} — was: ${v.before} (nothing occupies the line now)`;
    case 'compatibility-changed':
      return `compatibility fact '${v.factId}' changed — missing: [${v.missing.join(', ')}], added: [${v.added.join(', ')}]`;
    case 'unapproved-contract-edit':
      return `contract file edited without approval: ${v.path}`;
    case 'missing-base-commit':
      return `base commit ${v.baseCommit} of contract '${v.ticket}' is not reachable — history was rewritten or the commit is unknown`;
  }
}

/**
 * The finalize-time gate: refuse completion unless every contract of the
 * feature holds. No contract file → pass-through (opt-in). Any verdict
 * other than 'pass' (fail, needs-approval, infra_error) refuses — the
 * message names each violation and points at the honest exits (restore
 * the tests, or amend the contract through review, never delete to pass).
 */
export async function enforceFeatureContracts(
  projectRoot: string,
  featureId: string,
): Promise<Result<true>> {
  const loaded = await loadFeatureContracts(projectRoot, featureId);
  if (!loaded.ok) return loaded;
  if (!loaded.value.exists) return { ok: true, value: true };

  const reader = new GitContractSnapshotReader(projectRoot);
  const verdict = await evaluateContracts(loaded.value.contracts, reader);
  if (verdict.status === 'pass') return { ok: true, value: true };

  const lines = verdict.violations.map((v) => `  - ${describeContractViolation(v)}`);
  return {
    ok: false,
    error: Errors.verificationFailed(
      `Acceptance contract gate refused completion for ${featureId} (status: ${verdict.status}): ` +
        `previously accepted tests or declared compatibility facts no longer hold.\n` +
        `${lines.join('\n')}\n` +
        `(S1 acceptance contracts: restore the protected tests or amend the contract ` +
        `through review — deleting tests to pass is the failure this gate exists for.)`,
    ),
  };
}
