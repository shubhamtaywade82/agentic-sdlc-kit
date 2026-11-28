// packages/core/src/onboard/dry-run.ts
//
// `kit onboard --dry-run` (ADR-0023 §7). Reads the repository and reports the
// standards it already declares. Read-only: it never writes, never follows
// symlinks, never executes repository code, and caps the size of every file it
// reads.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  ONBOARD_REPORT_SCHEMA_VERSION,
  err,
  ok,
  type CandidateStandard,
  type DeclaredSource,
  type DeclaredSourceKind,
  type DeclarationConflict,
  type DecisionRecord,
  type MissingTool,
  type OnboardNote,
  type OnboardReport,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { Errors } from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner } from '../discovery/repository-scanner.js';
import {
  candidateId,
  harvestCodeowners,
  harvestEslintJson,
  harvestGolangci,
  harvestInstructionBullets,
  harvestPrettier,
  harvestRubocop,
  harvestTsconfig,
  type HarvestResult,
} from './harvest.js';
import { listDecisionRecords } from './decisions.js';
import { findConflicts, toolsMissing } from './conflicts.js';

export const MAX_ONBOARD_FILE_BYTES = 256 * 1024;

export interface SourceSpec {
  readonly rel: string;
  readonly kind: DeclaredSourceKind;
  readonly harvest: (content: string) => HarvestResult;
  // The tool whose configuration this file is. Drives conflict and tool checks.
  readonly tool?: string;
  // Two files for the same tool are a conflict. False for tsconfig, where
  // `extends` makes a base file plus an overriding file the normal layout.
  readonly multipleIsConflict?: boolean;
}

const AGENT_HARVEST = (c: string): HarvestResult => harvestInstructionBullets(c);
const CODEOWNERS_FILES = ['CODEOWNERS', '.github/CODEOWNERS', 'docs/CODEOWNERS'];
const ESLINT_FLAT = ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs'];
const CODE_CONFIG_NOTE = 'ESLint flat config is code and is not executed';

// Order is the report order. Adding a source is a spec entry, not a code path.
export const SOURCE_SPECS: readonly SourceSpec[] = [
  ...['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules', '.windsurfrules', '.github/copilot-instructions.md'].map(
    (rel): SourceSpec => ({ rel, kind: 'agent-instruction', harvest: AGENT_HARVEST }),
  ),
  { rel: '.eslintrc.json', kind: 'lint-config', harvest: harvestEslintJson, tool: 'eslint', multipleIsConflict: true },
  ...ESLINT_FLAT.map(
    (rel): SourceSpec => ({
      rel,
      kind: 'lint-config',
      harvest: codeConfig(CODE_CONFIG_NOTE),
      tool: 'eslint',
      multipleIsConflict: true,
    }),
  ),
  { rel: '.rubocop.yml', kind: 'lint-config', harvest: harvestRubocop, tool: 'rubocop', multipleIsConflict: true },
  { rel: '.golangci.yml', kind: 'lint-config', harvest: harvestGolangci, tool: 'golangci-lint', multipleIsConflict: true },
  { rel: '.golangci.yaml', kind: 'lint-config', harvest: harvestGolangci, tool: 'golangci-lint', multipleIsConflict: true },
  { rel: '.prettierrc.json', kind: 'formatter-config', harvest: harvestPrettier, tool: 'prettier', multipleIsConflict: true },
  { rel: 'tsconfig.json', kind: 'type-config', harvest: harvestTsconfig, tool: 'typescript', multipleIsConflict: false },
  { rel: 'tsconfig.base.json', kind: 'type-config', harvest: harvestTsconfig, tool: 'typescript', multipleIsConflict: false },
  ...CODEOWNERS_FILES.map((rel): SourceSpec => ({ rel, kind: 'ownership', harvest: harvestCodeowners })),
];

function codeConfig(note: string): (content: string) => HarvestResult {
  return () => ({ parsed: false, candidates: [], note });
}

type Probe =
  | { readonly kind: 'missing' }
  | { readonly kind: 'symlink' }
  | { readonly kind: 'directory' }
  | { readonly kind: 'oversize'; readonly bytes: number }
  | { readonly kind: 'file' };

async function probe(abs: string): Promise<Probe> {
  let st;
  try {
    st = await fs.lstat(abs);
  } catch {
    return { kind: 'missing' };
  }
  if (st.isSymbolicLink()) return { kind: 'symlink' };
  if (st.isDirectory()) return { kind: 'directory' };
  if (!st.isFile()) return { kind: 'missing' };
  if (st.size > MAX_ONBOARD_FILE_BYTES) return { kind: 'oversize', bytes: st.size };
  return { kind: 'file' };
}

function sourceFor(spec: SourceSpec, state: Probe, harvest: HarvestResult | null): DeclaredSource {
  const base = { kind: spec.kind, path: spec.rel };
  if (state.kind === 'symlink') return { ...base, parsed: false, note: 'symlink not followed' };
  if (state.kind === 'directory') return { ...base, parsed: false, note: 'directory; contents not harvested' };
  if (state.kind === 'oversize') {
    return { ...base, parsed: false, note: `larger than ${MAX_ONBOARD_FILE_BYTES} bytes; not read` };
  }
  const note = harvest?.note;
  return { ...base, parsed: harvest?.parsed ?? false, ...(note !== undefined ? { note } : {}) };
}

function candidatesFor(spec: SourceSpec, harvest: HarvestResult): CandidateStandard[] {
  return harvest.candidates.map((c) => ({
    id: candidateId(`${spec.kind}:${spec.rel}`, c.statement),
    kind: spec.kind,
    statement: c.statement,
    source: { path: spec.rel, ...(c.line !== undefined ? { line: c.line } : {}) },
    status: 'proposed' as const,
  }));
}

interface Harvested {
  readonly source: DeclaredSource;
  readonly candidates: CandidateStandard[];
  readonly spec: SourceSpec;
  readonly present: boolean;
}

async function harvestSpec(projectRoot: string, spec: SourceSpec): Promise<Harvested | null> {
  const abs = path.join(projectRoot, spec.rel);
  const state = await probe(abs);
  if (state.kind === 'missing') return null;
  if (state.kind !== 'file') {
    return { source: sourceFor(spec, state, null), candidates: [], spec, present: true };
  }
  const content = await fs.readFile(abs, 'utf8');
  const harvest = spec.harvest(content);
  return {
    source: sourceFor(spec, state, harvest),
    candidates: candidatesFor(spec, harvest),
    spec,
    present: true,
  };
}

async function harvestAll(projectRoot: string): Promise<Harvested[]> {
  const out: Harvested[] = [];
  for (const spec of SOURCE_SPECS) {
    const found = await harvestSpec(projectRoot, spec);
    if (found !== null) out.push(found);
  }
  return out;
}

function notesFor(sources: readonly DeclaredSource[], decisions: readonly DecisionRecord[]): OnboardNote[] {
  const notes: OnboardNote[] = [];
  const has = (kind: DeclaredSourceKind): boolean => sources.some((s) => s.kind === kind && s.parsed);
  if (!sources.some((s) => s.kind === 'agent-instruction')) {
    notes.push({ severity: 'warning', message: 'no agent instruction file found; standards cannot be harvested from prose' });
  }
  if (!has('lint-config') && !has('formatter-config')) {
    notes.push({ severity: 'warning', message: 'no parsed lint or formatter configuration found' });
  }
  if (!sources.some((s) => s.kind === 'ownership')) {
    notes.push({
      severity: 'warning',
      message: 'no CODEOWNERS file found; rule activation (ADR-0023) relies on CODEOWNERS review',
    });
  }
  if (decisions.length === 0) {
    notes.push({ severity: 'info', message: 'no decision records found under docs/adr' });
  }
  return notes;
}

/**
 * Builds the dry-run onboarding report. Read-only. Fails only when the
 * repository itself cannot be scanned.
 */
export async function runOnboardDryRun(projectRoot: string): Promise<Result<OnboardReport>> {
  const scan = await new FileSystemRepositoryScanner().scan(projectRoot);
  if (!scan.ok) return err(Errors.discoveryFailed(scan.error.message, scan.error.details));

  const harvested = await harvestAll(projectRoot);
  const sources = harvested.map((h) => h.source);
  const candidates = harvested.flatMap((h) => h.candidates);
  const decisions = await listDecisionRecords(projectRoot);
  const conflicts: DeclarationConflict[] = findConflicts(harvested, candidates);
  const missingTools: MissingTool[] = await toolsMissing(projectRoot, harvested);

  const report: OnboardReport = {
    schemaVersion: ONBOARD_REPORT_SCHEMA_VERSION,
    mode: 'dry-run',
    filesWritten: 0,
    revision: scan.value.git.headSha === '' ? null : scan.value.git.headSha,
    stacks: [...scan.value.detectedStacks],
    packageManagers: [...scan.value.packageManagers],
    testFrameworks: [...scan.value.testFrameworks],
    hasCi: scan.value.hasCi,
    sources,
    candidates,
    decisions,
    notes: notesFor(sources, decisions),
    conflicts,
    missingTools,
  };
  return ok(report);
}
