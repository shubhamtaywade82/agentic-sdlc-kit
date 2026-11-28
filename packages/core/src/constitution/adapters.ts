// packages/core/src/constitution/adapters.ts
//
// The rule adapter boundary (ADR-0023 §5, platform roadmap Phase 4A). Core knows how to resolve
// rules, ratchet and report. It does not know how to run ESLint, RuboCop, ast-grep or any
// language parser: each check kind is an adapter that the caller registers. Core ships exactly
// one adapter, `import-boundary`, which needs no process.
//
// An adapter never reports a broken check as a pass. Anything it cannot establish is one of the
// explicit failure outcomes, and the gate treats each of them as a non-pass.

import type { EngineeringRule, RuleCheck, RuleViolation } from '@agentic-sdlc-kit/contracts';
import { checkImportBoundary, type SourceFile } from './import-boundary.js';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const DEFAULT_ADAPTER_TIMEOUT_MS = 120_000;
export const DEFAULT_ADAPTER_MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

export type AdapterFailureOutcome = 'adapter-unavailable' | 'adapter-error' | 'timed-out';

export interface AdapterFailure {
  readonly outcome: AdapterFailureOutcome;
  readonly detail: string;
}

export type AdapterOutput =
  | { readonly ok: true; readonly violations: RuleViolation[] }
  | ({ readonly ok: false } & AdapterFailure);

export interface AdapterRequest {
  readonly projectRoot: string;
  readonly rule: EngineeringRule;
  // Repository-relative files in the rule's scope. Already validated by the resolver.
  readonly files: readonly string[];
  readonly timeoutMs: number;
  readonly maxOutputBytes: number;
}

export interface RuleAdapter {
  readonly kind: RuleCheck['kind'];
  run(request: AdapterRequest): Promise<AdapterOutput>;
}

export type AdapterRegistry = ReadonlyMap<RuleCheck['kind'], RuleAdapter>;

export function failure(outcome: AdapterFailureOutcome, detail: string): AdapterOutput {
  return { ok: false, outcome, detail };
}

async function readSources(root: string, files: readonly string[]): Promise<SourceFile[] | string> {
  const out: SourceFile[] = [];
  for (const file of files) {
    try {
      out.push({ path: file, content: await fs.readFile(path.join(root, file), 'utf8') });
    } catch (cause) {
      return `cannot read ${file}: ${cause instanceof Error ? cause.message : String(cause)}`;
    }
  }
  return out;
}

/** The built-in adapter. Pure file reads; no process is started. */
export const importBoundaryAdapter: RuleAdapter = {
  kind: 'import-boundary',
  async run(request: AdapterRequest): Promise<AdapterOutput> {
    const { rule } = request;
    if (rule.check.kind !== 'import-boundary') {
      return failure('adapter-error', 'import-boundary adapter given a different check kind');
    }
    const sources = await readSources(request.projectRoot, request.files);
    if (typeof sources === 'string') return failure('adapter-error', sources);
    return { ok: true, violations: checkImportBoundary(rule, rule.check, sources) };
  },
};

/** The adapters core provides on its own. Callers add the process-backed ones. */
export function builtinAdapters(): AdapterRegistry {
  return new Map<RuleCheck['kind'], RuleAdapter>([[importBoundaryAdapter.kind, importBoundaryAdapter]]);
}
