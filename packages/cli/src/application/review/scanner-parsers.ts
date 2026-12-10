// packages/cli/src/application/review/scanner-parsers.ts
//
// Pure JSON-to-ReviewFinding parsers for deterministic static, security,
// dependency, and smell scanners. Rejects malformed payloads and outside-root paths.

import type {
  ReviewFinding,
  ReviewSeverity,
  ScannerRunSummary,
} from '@agentic-sdlc-kit/contracts';
import {
  asArray,
  asRecord,
  makeFinding,
  nextId,
  safeRel,
  type ParsedScannerOutput,
} from './scanner-finding-helpers.js';

export type { ParsedScannerOutput } from './scanner-finding-helpers.js';

function brakemanSeverity(confidence: unknown): ReviewSeverity {
  if (confidence === 'High') return 'P0';
  return confidence === 'Medium' ? 'P1' : 'P2';
}

function parseBrakeman(json: unknown, root: string, offset: number): ParsedScannerOutput | null {
  const warnings = asArray(asRecord(json)?.['warnings']);
  if (warnings === null) return null;
  const findings: ReviewFinding[] = [];
  for (const w of warnings) {
    const wr = asRecord(w);
    if (!wr || typeof wr['file'] !== 'string' || typeof wr['message'] !== 'string') return null;
    const rel = safeRel(root, wr['file']);
    if (rel === null) return null;
    const line = Math.max(1, Number(wr['line'] ?? 1));
    const ruleId = String(wr['check_name'] ?? wr['warning_type'] ?? 'Brakeman');
    findings.push(
      makeFinding({
        id: nextId(offset, findings.length),
        severity: brakemanSeverity(wr['confidence']),
        classification: 'security',
        adjudication: 'confirmed',
        tool: 'brakeman',
        ruleId,
        path: rel,
        line,
        title: `${String(wr['warning_type'] ?? ruleId)}: ${wr['message']}`,
        scenario: `Brakeman ${ruleId} flagged unsafe pattern at ${rel}:${line}.`,
        impact: 'Potential security vulnerability reported by static security analysis.',
        evidence: wr['message'],
        action: `Inspect ${rel}:${line} and remediate ${ruleId}.`,
      }),
    );
  }
  return { findings };
}

function rubocopSeverity(sev: unknown): ReviewSeverity {
  if (sev === 'fatal' || sev === 'error') return 'P1';
  return sev === 'warning' ? 'P2' : 'P3';
}

function collectRubocopOffenses(
  rel: string,
  offenses: readonly unknown[],
  offset: number,
  findings: ReviewFinding[],
): void {
  for (const o of offenses) {
    const or = asRecord(o);
    const loc = or ? asRecord(or['location']) : null;
    if (!or || !loc || typeof or['cop_name'] !== 'string' || typeof or['message'] !== 'string') {
      continue;
    }
    const line = Math.max(1, Number(loc['line'] ?? 1));
    findings.push(
      makeFinding({
        id: nextId(offset, findings.length),
        severity: rubocopSeverity(or['severity']),
        classification: or['cop_name'].startsWith('Security/') ? 'security' : 'style',
        adjudication: 'confirmed',
        tool: 'rubocop',
        ruleId: or['cop_name'],
        path: rel,
        line,
        title: `${or['cop_name']}: ${or['message']}`,
        scenario: `Cop ${or['cop_name']} triggered at ${rel}:${line}.`,
        impact: 'Violates configured static lint or framework cop.',
        evidence: or['message'],
        action: `Address ${or['cop_name']} at ${rel}:${line}.`,
      }),
    );
  }
}

function parseRubocop(json: unknown, root: string, offset: number): ParsedScannerOutput | null {
  const files = asArray(asRecord(json)?.['files']);
  if (files === null) return null;
  const findings: ReviewFinding[] = [];
  for (const f of files) {
    const fr = asRecord(f);
    const offenses = fr ? asArray(fr['offenses']) : null;
    if (!fr || typeof fr['path'] !== 'string' || offenses === null) return null;
    const rel = safeRel(root, fr['path']);
    if (rel === null) return null;
    collectRubocopOffenses(rel, offenses, offset, findings);
  }
  return { findings };
}

function auditSeverity(crit: unknown): ReviewSeverity {
  const val = String(crit ?? '').toLowerCase();
  if (val === 'critical') return 'P0';
  return val === 'high' ? 'P1' : 'P2';
}

function parseBundlerAudit(json: unknown, root: string, offset: number): ParsedScannerOutput | null {
  const results = asArray(asRecord(json)?.['results']);
  if (results === null) return null;
  const rel = safeRel(root, 'Gemfile.lock');
  if (rel === null) return null;
  const findings: ReviewFinding[] = [];
  for (const r of results) {
    const rr = asRecord(r);
    const adv = rr ? asRecord(rr['advisory']) : null;
    const gem = rr ? asRecord(rr['gem']) : null;
    if (!rr || !adv || typeof adv['title'] !== 'string') continue;
    const code = String(adv['cve'] ?? adv['ghsa'] ?? adv['id'] ?? 'ADVISORY');
    const name = typeof gem?.['name'] === 'string' ? gem['name'] : 'dependency';
    findings.push(
      makeFinding({
        id: nextId(offset, findings.length),
        severity: auditSeverity(adv['criticality']),
        classification: 'dependency',
        adjudication: 'confirmed',
        tool: 'bundler-audit',
        ruleId: code,
        path: rel,
        line: 1,
        title: `${name}: ${adv['title']}`,
        scenario: `Locked gem ${name} matches advisory ${code}.`,
        impact: 'Known vulnerable dependency in lockfile.',
        evidence: `${code}: ${adv['title']}`,
        action: `Upgrade ${name} to a patched release and update Gemfile.lock.`,
      }),
    );
  }
  return { findings };
}

function parseReek(json: unknown, root: string, offset: number): ParsedScannerOutput | null {
  const items = asArray(json);
  if (items === null) return null;
  const findings: ReviewFinding[] = [];
  for (const it of items) {
    const ir = asRecord(it);
    if (!ir || typeof ir['source'] !== 'string' || typeof ir['smell_type'] !== 'string') return null;
    const rel = safeRel(root, ir['source']);
    if (rel === null) return null;
    const line = Math.max(1, Number(asArray(ir['lines'])?.[0] ?? 1));
    const msg = String(ir['message'] ?? ir['smell_type']);
    findings.push(
      makeFinding({
        id: nextId(offset, findings.length),
        severity: 'P2',
        classification: 'architecture',
        adjudication: 'hypothesis',
        tool: 'reek',
        ruleId: ir['smell_type'],
        path: rel,
        line,
        title: `${ir['smell_type']}: ${msg}`,
        scenario: `Code smell ${ir['smell_type']} in ${String(ir['context'] ?? rel)}.`,
        impact: 'Maintainability or encapsulation smell.',
        evidence: msg,
        action: `Evaluate ${ir['smell_type']} at ${rel}:${line} against repository design standards.`,
      }),
    );
  }
  return { findings };
}

function parseEslint(json: unknown, root: string, offset: number): ParsedScannerOutput | null {
  const files = asArray(json);
  if (files === null) return null;
  const findings: ReviewFinding[] = [];
  for (const f of files) {
    const fr = asRecord(f);
    const msgs = fr ? asArray(fr['messages']) : null;
    if (!fr || typeof fr['filePath'] !== 'string' || msgs === null) return null;
    const rel = safeRel(root, fr['filePath']);
    if (rel === null) return null;
    for (const m of msgs) {
      const mr = asRecord(m);
      if (!mr || typeof mr['ruleId'] !== 'string' || typeof mr['message'] !== 'string') continue;
      const line = Math.max(1, Number(mr['line'] ?? 1));
      findings.push(
        makeFinding({
          id: nextId(offset, findings.length),
          severity: Number(mr['severity']) === 2 ? 'P1' : 'P2',
          classification: 'style',
          adjudication: 'confirmed',
          tool: 'eslint',
          ruleId: mr['ruleId'],
          path: rel,
          line,
          title: `${mr['ruleId']}: ${mr['message']}`,
          scenario: `ESLint rule ${mr['ruleId']} triggered at ${rel}:${line}.`,
          impact: 'Violates configured lint rule.',
          evidence: mr['message'],
          action: `Fix ${mr['ruleId']} at ${rel}:${line}.`,
        }),
      );
    }
  }
  return { findings };
}

function mapVerifyStatus(status: unknown): ScannerRunSummary['status'] {
  if (status === 'pass') return 'passed';
  if (status === 'fail') return 'failed';
  if (status === 'warn') return 'warn';
  return status === 'not_applicable' ? 'not_applicable' : 'skipped';
}

function parseVerifyChange(json: unknown, offset: number): ParsedScannerOutput | null {
  const checks = asRecord(asRecord(json)?.['checks']);
  if (checks === null) return null;
  const extraRuns: ScannerRunSummary[] = [];
  const findings: ReviewFinding[] = [];
  for (const [id, raw] of Object.entries(checks)) {
    const cr = asRecord(raw);
    if (!cr) continue;
    const status = mapVerifyStatus(cr['status']);
    extraRuns.push({
      scannerId: id,
      status,
      findingCount: status === 'failed' ? 1 : 0,
      ...(typeof cr['reason'] === 'string' ? { reason: cr['reason'] } : {}),
    });
    if (status === 'failed') {
      findings.push(
        makeFinding({
          id: nextId(offset, findings.length),
          severity: 'P1',
          classification: id === 'zeitwerk' ? 'zeitwerk' : id.includes('migration') ? 'migration' : 'correctness',
          adjudication: 'confirmed',
          tool: 'verify-change',
          ruleId: id,
          path: 'Gemfile',
          line: 1,
          title: `Check ${id} failed: ${String(cr['reason'] ?? 'verification failed')}`,
          scenario: `Change verifier check '${id}' exited non-zero.`,
          impact: 'Deterministic change verification check failed.',
          evidence: String(cr['reason'] ?? id),
          action: `Resolve failing '${id}' check and re-run collection.`,
        }),
      );
    }
  }
  return { findings, extraRuns };
}

export function parseScannerJson(
  scannerId: string,
  rawOutput: string,
  realRoot: string,
  idOffset = 1,
): ParsedScannerOutput | null {
  let json: unknown;
  try {
    json = JSON.parse(rawOutput);
  } catch {
    return null;
  }
  const map: Record<string, (j: unknown, r: string, o: number) => ParsedScannerOutput | null> = {
    brakeman: parseBrakeman,
    rubocop: parseRubocop,
    'bundler-audit': parseBundlerAudit,
    reek: parseReek,
    eslint: parseEslint,
    'verify-change': (j, _r, o) => parseVerifyChange(j, o),
  };
  return map[scannerId]?.(json, realRoot, idOffset) ?? null;
}
