// packages/cli/src/application/rule-adapters/linter.ts
//
// Linter adapters (ADR-0023 §5, roadmap Phase 4A). A `linter` check names one tool from a fixed
// registry and one of its rule ids. The adapter runs the tool with JSON output and keeps the
// findings for that rule id, inside the rule's files.
//
// The linters run the project's own configuration, the same trust `kit verify` already extends
// to the project's test and lint commands. Linters exit non-zero when they find problems, so the
// exit status is not used: the JSON must parse, or the outcome is an error.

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

interface Finding {
  readonly file: string;
  readonly code: string;
  readonly line: number;
  readonly message: string;
}

type ToolSpec = {
  readonly binary: string;
  // Arguments for a run over the given files (or none, for tools that take packages).
  readonly argv: (files: readonly string[]) => readonly string[];
  readonly parse: (json: unknown, root: string) => Finding[] | null;
  readonly wholeModule?: boolean;
};

/**
 * A finding matches a configured rule id exactly, or by its unscoped name. ESLint reports
 * typescript-eslint rules under a plugin prefix (`@typescript-eslint/no-unused-vars`); a rule that
 * names `no-unused-vars` means the same check, and a silent miss would turn a violation into a pass.
 */
export function sameRule(found: string, configured: string): boolean {
  if (found === configured) return true;
  const unscoped = (id: string): string => id.replace(/^@[^/]+\//, '');
  return unscoped(found) === unscoped(configured);
}

const rel = (root: string, file: string): string => path.relative(root, path.resolve(root, file)).split(path.sep).join('/');

function asArray(v: unknown): unknown[] | null {
  return Array.isArray(v) ? v : null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

// ESLint -f json: [{ filePath, messages: [{ ruleId, line, message }] }]
const ESLINT: ToolSpec = {
  binary: 'eslint',
  argv: (files) => ['-f', 'json', ...files],
  parse: (json, root) => {
    const files = asArray(json);
    if (files === null) return null;
    const out: Finding[] = [];
    for (const f of files) {
      const rec = asRecord(f);
      const messages = rec ? asArray(rec['messages']) : null;
      if (!rec || typeof rec['filePath'] !== 'string' || messages === null) return null;
      for (const m of messages) {
        const msg = asRecord(m);
        if (!msg || typeof msg['ruleId'] !== 'string' || typeof msg['message'] !== 'string') continue;
        out.push({ file: rel(root, rec['filePath']), code: msg['ruleId'], line: Number(msg['line'] ?? 1), message: msg['message'] });
      }
    }
    return out;
  },
};

// ruff check --output-format json: [{ code, filename, location: { row }, message }]
const RUFF: ToolSpec = {
  binary: 'ruff',
  argv: (files) => ['check', '--output-format', 'json', '--no-cache', ...files],
  parse: (json, root) => {
    const items = asArray(json);
    if (items === null) return null;
    const out: Finding[] = [];
    for (const it of items) {
      const rec = asRecord(it);
      const loc = rec ? asRecord(rec['location']) : null;
      if (!rec || !loc || typeof rec['code'] !== 'string' || typeof rec['filename'] !== 'string' || typeof rec['message'] !== 'string') return null;
      out.push({ file: rel(root, rec['filename']), code: rec['code'], line: Number(loc['row'] ?? 1), message: rec['message'] });
    }
    return out;
  },
};

// rubocop --format json: { files: [{ path, offenses: [{ cop_name, message, location: { line } }] }] }
const RUBOCOP: ToolSpec = {
  binary: 'rubocop',
  argv: (files) => ['--format', 'json', ...files],
  parse: (json, root) => {
    const rec = asRecord(json);
    const files = rec ? asArray(rec['files']) : null;
    if (files === null) return null;
    const out: Finding[] = [];
    for (const f of files) {
      const fr = asRecord(f);
      const offenses = fr ? asArray(fr['offenses']) : null;
      if (!fr || typeof fr['path'] !== 'string' || offenses === null) return null;
      for (const o of offenses) {
        const orec = asRecord(o);
        const loc = orec ? asRecord(orec['location']) : null;
        if (!orec || !loc || typeof orec['cop_name'] !== 'string' || typeof orec['message'] !== 'string') return null;
        out.push({ file: rel(root, fr['path']), code: orec['cop_name'], line: Number(loc['line'] ?? 1), message: orec['message'] });
      }
    }
    return out;
  },
};

// golangci-lint run --out-format json: { Issues: [{ FromLinter, Text, Pos: { Filename, Line } }] }
const GOLANGCI: ToolSpec = {
  binary: 'golangci-lint',
  argv: () => ['run', '--out-format', 'json', './...'],
  wholeModule: true,
  parse: (json, root) => {
    const rec = asRecord(json);
    const issues = rec ? asArray(rec['Issues'] ?? []) : null;
    if (issues === null) return null;
    const out: Finding[] = [];
    for (const it of issues) {
      const ir = asRecord(it);
      const pos = ir ? asRecord(ir['Pos']) : null;
      if (!ir || !pos || typeof ir['FromLinter'] !== 'string' || typeof pos['Filename'] !== 'string') return null;
      out.push({ file: rel(root, pos['Filename']), code: ir['FromLinter'], line: Number(pos['Line'] ?? 1), message: String(ir['Text'] ?? '') });
    }
    return out;
  },
};

export const TOOLS: Readonly<Record<string, ToolSpec>> = {
  eslint: ESLINT,
  ruff: RUFF,
  rubocop: RUBOCOP,
  'golangci-lint': GOLANGCI,
};

async function runChunk(
  root: string,
  spec: ToolSpec,
  files: readonly string[],
  timeoutMs: number,
  maxOutputBytes: number,
): Promise<{ findings: Finding[] } | AdapterOutput> {
  const exe = await resolveTool(root, spec.binary);
  const run = await runTool(exe, spec.argv(files), root, timeoutMs, maxOutputBytes);
  if (run.spawnError !== undefined) return failure('adapter-unavailable', `${spec.binary} is not installed`);
  if (run.timedOut) return failure('timed-out', `${spec.binary} did not finish within ${timeoutMs} ms`);
  if (run.truncated) return failure('adapter-error', `${spec.binary} output exceeded the byte budget; results are incomplete`);
  let json: unknown;
  try {
    json = JSON.parse(run.stdout);
  } catch {
    return failure('adapter-error', `${spec.binary} did not print JSON: ${tail(run.stderr || run.stdout)}`);
  }
  const findings = spec.parse(json, root);
  if (findings === null) return failure('adapter-error', `${spec.binary} JSON has an unexpected shape`);
  return { findings };
}

export const linterAdapter: RuleAdapter = {
  kind: 'linter',
  async run(request: AdapterRequest): Promise<AdapterOutput> {
    const { rule, projectRoot: root, files, timeoutMs, maxOutputBytes } = request;
    if (rule.check.kind !== 'linter') return failure('adapter-error', 'linter adapter given a different check kind');
    const spec = TOOLS[rule.check.tool];
    if (spec === undefined) return failure('adapter-unavailable', `no linter adapter for ${rule.check.tool}`);
    if (files.length === 0 && !spec.wholeModule) return { ok: true, violations: [] };

    const inScope = new Set(files);
    const groups = spec.wholeModule ? [[]] : chunks(files, CHUNK_SIZE);
    const violations: RuleViolation[] = [];
    for (const group of groups) {
      const result = await runChunk(root, spec, group, timeoutMs, maxOutputBytes);
      if (!('findings' in result)) return result;
      for (const f of result.findings) {
        if (!sameRule(f.code, rule.check.ruleId) || !inScope.has(f.file)) continue;
        violations.push({
          ruleId: rule.id,
          path: f.file,
          line: f.line,
          fingerprint: computeFingerprint(rule.id, f.file, `${f.code}:${f.message}`),
          message: `${rule.check.tool} ${f.code}: ${f.message}`,
        });
      }
    }
    return { ok: true, violations };
  },
};
