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
  type DecisionRecord,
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

export const MAX_ONBOARD_FILE_BYTES = 256 * 1024;

interface SourceSpec {
  readonly rel: string;
  readonly kind: DeclaredSourceKind;
  readonly harvest: (content: string) => HarvestResult;
}

const AGENT_HARVEST = (c: string): HarvestResult => harvestInstructionBullets(c);
const CODEOWNERS_FILES = ['CODEOWNERS', '.github/CODEOWNERS', 'docs/CODEOWNERS'];

// Order is the report order. Adding a source is a spec entry, not a code path.
const SOURCE_SPECS: readonly SourceSpec[] = [
  ...['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules', '.windsurfrules', '.github/copilot-instructions.md'].map(
    (rel): SourceSpec => ({ rel, kind: 'agent-instruction', harvest: AGENT_HARVEST }),
  ),
  { rel: '.eslintrc.json', kind: 'lint-config', harvest: harvestEslintJson },
  { rel: 'eslint.config.js', kind: 'lint-config', harvest: codeConfig('ESLint flat config is code and is not executed') },
  { rel: 'eslint.config.mjs', kind: 'lint-config', harvest: codeConfig('ESLint flat config is code and is not executed') },
  { rel: 'eslint.config.cjs', kind: 'lint-config', harvest: codeConfig('ESLint flat config is code and is not executed') },
  { rel: '.rubocop.yml', kind: 'lint-config', harvest: harvestRubocop },
  { rel: '.golangci.yml', kind: 'lint-config', harvest: harvestGolangci },
  { rel: '.golangci.yaml', kind: 'lint-config', harvest: harvestGolangci },
  { rel: '.prettierrc.json', kind: 'formatter-config', harvest: harvestPrettier },
  { rel: 'tsconfig.json', kind: 'type-config', harvest: harvestTsconfig },
  { rel: 'tsconfig.base.json', kind: 'type-config', harvest: harvestTsconfig },
  ...CODEOWNERS_FILES.map(
    (rel): SourceSpec => ({ rel, kind: 'ownership', harvest: harvestCodeowners }),
  ),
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

async function harvestSpec(
  projectRoot: string,
  spec: SourceSpec,
): Promise<{ source: DeclaredSource; candidates: CandidateStandard[] } | null> {
  const abs = path.join(projectRoot, spec.rel);
  const state = await probe(abs);
  if (state.kind === 'missing') return null;
  if (state.kind !== 'file') return { source: sourceFor(spec, state, null), candidates: [] };
  const content = await fs.readFile(abs, 'utf8');
  const harvest = spec.harvest(content);
  return { source: sourceFor(spec, state, harvest), candidates: candidatesFor(spec, harvest) };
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

async function harvestAll(projectRoot: string): Promise<{
  sources: DeclaredSource[];
  candidates: CandidateStandard[];
}> {
  const sources: DeclaredSource[] = [];
  const candidates: CandidateStandard[] = [];
  for (const spec of SOURCE_SPECS) {
    const found = await harvestSpec(projectRoot, spec);
    if (found === null) continue;
    sources.push(found.source);
    candidates.push(...found.candidates);
  }
  return { sources, candidates };
}

/**
 * Builds the dry-run onboarding report. Read-only. Fails only when the
 * repository itself cannot be scanned.
 */
export async function runOnboardDryRun(projectRoot: string): Promise<Result<OnboardReport>> {
  const scan = await new FileSystemRepositoryScanner().scan(projectRoot);
  if (!scan.ok) return err(Errors.discoveryFailed(scan.error.message, scan.error.details));

  const { sources, candidates } = await harvestAll(projectRoot);
  const decisions = await listDecisionRecords(projectRoot);
  const notes: OnboardNote[] = [...notesFor(sources, decisions)];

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
    notes,
  };
  return ok(report);
}
