// packages/cli/src/application/rule-adapters/ast-grep.ts
//
// The ast-grep adapter (ADR-0023 §5, roadmap Phase 4A). It runs a repository-local ast-grep rule
// file over the rule's files and turns each match into a violation.
//
// The binary is `ast-grep`, never `sg`: on many systems `sg` is the group-switch command. The
// adapter checks the version banner before it trusts the binary.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { RuleViolation } from '@agentic-sdlc-kit/contracts';
import {
  computeFingerprint,
  failure,
  type AdapterOutput,
  type AdapterRequest,
  type RuleAdapter,
} from '@agentic-sdlc-kit/core';
import { CHUNK_SIZE, chunks, resolveTool, runTool, tail } from './process.js';

const BINARY = 'ast-grep';
const VERSION_BANNER = /^ast-grep \d+\.\d+\.\d+/;

interface AstGrepMatch {
  readonly file: string;
  readonly text: string;
  readonly message: string;
  readonly line: number;
}

function parseMatches(stdout: string): AstGrepMatch[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!Array.isArray(raw)) return null;
  const out: AstGrepMatch[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const m = item as Record<string, unknown>;
    const range = m['range'] as { start?: { line?: unknown } } | undefined;
    const line = range?.start?.line;
    if (typeof m['file'] !== 'string' || typeof m['text'] !== 'string' || typeof line !== 'number') return null;
    out.push({
      file: m['file'].split(path.sep).join('/'),
      text: m['text'],
      message: typeof m['message'] === 'string' && m['message'] !== '' ? m['message'] : 'rule violated',
      // ast-grep reports zero-based lines.
      line: line + 1,
    });
  }
  return out;
}

async function checkBinary(root: string, timeoutMs: number, maxOutputBytes: number): Promise<AdapterOutput | null> {
  const exe = await resolveTool(root, BINARY);
  const run = await runTool(exe, ['--version'], root, timeoutMs, maxOutputBytes);
  if (run.spawnError !== undefined) {
    return failure('adapter-unavailable', 'ast-grep is not installed (the adapter looks for `ast-grep`, not `sg`)');
  }
  if (run.timedOut) return failure('timed-out', 'ast-grep --version did not finish in time');
  if (!VERSION_BANNER.test(run.stdout.trim())) {
    return failure('adapter-unavailable', `the binary named ast-grep is not ast-grep: ${tail(run.stdout || run.stderr)}`);
  }
  return null;
}

async function scanChunk(
  root: string,
  exe: string,
  ruleAbs: string,
  files: readonly string[],
  timeoutMs: number,
  maxOutputBytes: number,
): Promise<{ matches: AstGrepMatch[] } | AdapterOutput> {
  const run = await runTool(exe, ['scan', '-r', ruleAbs, '--json', ...files], root, timeoutMs, maxOutputBytes);
  if (run.timedOut) return failure('timed-out', `ast-grep scan did not finish within ${timeoutMs} ms`);
  if (run.truncated) return failure('adapter-error', 'ast-grep output exceeded the byte budget; results are incomplete');
  // ast-grep exits 1 when it finds error-level matches: a normal result. Any other non-zero status,
  // or output that is not the JSON array, is an error, never zero matches.
  if (run.exitCode !== 0 && run.exitCode !== 1) {
    return failure('adapter-error', `ast-grep exited ${run.exitCode}: ${tail(run.stderr || run.stdout)}`);
  }
  const matches = parseMatches(run.stdout);
  if (matches === null) return failure('adapter-error', `ast-grep did not print a match list: ${tail(run.stderr || run.stdout)}`);
  return { matches };
}

export const astGrepAdapter: RuleAdapter = {
  kind: 'ast-grep',
  async run(request: AdapterRequest): Promise<AdapterOutput> {
    const { rule, projectRoot: root, files, timeoutMs, maxOutputBytes } = request;
    if (rule.check.kind !== 'ast-grep') return failure('adapter-error', 'ast-grep adapter given a different check kind');
    const ruleAbs = path.resolve(root, rule.check.ruleFile);
    if (!ruleAbs.startsWith(path.resolve(root) + path.sep)) {
      return failure('adapter-error', `ast-grep rule file ${rule.check.ruleFile} lies outside the project`);
    }
    try {
      await fs.access(ruleAbs);
    } catch {
      return failure('adapter-error', `ast-grep rule file ${rule.check.ruleFile} does not exist`);
    }
    const unavailable = await checkBinary(root, timeoutMs, maxOutputBytes);
    if (unavailable !== null) return unavailable;
    if (files.length === 0) return { ok: true, violations: [] };

    const exe = await resolveTool(root, BINARY);
    const violations: RuleViolation[] = [];
    for (const group of chunks(files, CHUNK_SIZE)) {
      const scanned = await scanChunk(root, exe, ruleAbs, group, timeoutMs, maxOutputBytes);
      if (!('matches' in scanned)) return scanned;
      for (const match of scanned.matches) {
        violations.push({
          ruleId: rule.id,
          path: match.file,
          line: match.line,
          fingerprint: computeFingerprint(rule.id, match.file, match.text),
          message: match.message,
        });
      }
    }
    return { ok: true, violations };
  },
};
