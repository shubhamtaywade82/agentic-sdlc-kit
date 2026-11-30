// packages/core/src/improvement/scan.ts
//
// Scanning core. A finding carries rule, location and fingerprint only. The matched value is
// never returned, logged or rendered, so reports and issues cannot leak the data they describe.
//
// Secrets come from secret-guard (detectSecrets) and PII from PII_RULES (ADR-0028 §7). Secret
// spans are claimed first so a token is not also reported as PII.
import { createHash } from 'node:crypto';
import { FINDING_SCHEMA_VERSION, type Finding } from '@agentic-sdlc-kit/contracts';
import { detectSecrets } from '../secret-guard/detector.js';
import { type DetectorRule, PII_RULES } from './detectors.js';

type Span = readonly [number, number];

/** Stable id for a finding location. Excludes the value, so it is safe to publish. */
export function fingerprint(rule: string, relPath: string, line: number, column: number): string {
  return createHash('sha256')
    .update(`${rule}\u0000${relPath}\u0000${line}\u0000${column}`)
    .digest('hex')
    .slice(0, 16);
}

function makeFinding(rule: string, severity: Finding['severity'], relPath: string, line: number, column: number): Finding {
  return {
    schemaVersion: FINDING_SCHEMA_VERSION,
    rule,
    severity,
    path: relPath,
    line,
    column,
    fingerprint: fingerprint(rule, relPath, line, column),
  };
}

// Secret findings, plus the spans they occupy per line so PII rules can skip them.
function secretFindings(text: string, relPath: string): { findings: Finding[]; claims: Map<number, Span[]> } {
  const findings: Finding[] = [];
  const claims = new Map<number, Span[]>();
  for (const s of detectSecrets(text, 'file-read', relPath)) {
    const line = s.location.line ?? 1;
    const column = Math.max(1, s.location.column ?? 1);
    findings.push(makeFinding(`secret-${s.kind}`, s.severity, relPath, line, column));
    const spans = claims.get(line) ?? [];
    spans.push([column - 1, column - 1 + s.location.length]);
    claims.set(line, spans);
  }
  return { findings, claims };
}

// A match is kept only when it passes validation and does not overlap a claimed span.
function acceptMatch(rule: DetectorRule, matched: string, start: number, claimed: ReadonlyArray<Span>): boolean {
  const end = start + matched.length;
  if (claimed.some(([s, e]) => start < e && s < end)) return false;
  if (rule.validate && !rule.validate(matched)) return false;
  return !(rule.allow && rule.allow(matched));
}

function ruleStarts(rule: DetectorRule, line: string, claimed: Span[]): number[] {
  const starts: number[] = [];
  const re = new RegExp(rule.pattern.source, rule.pattern.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (!acceptMatch(rule, m[0], m.index, claimed)) continue;
    claimed.push([m.index, m.index + m[0].length]);
    starts.push(m.index);
  }
  return starts;
}

/** PII findings for one line. `lineNo` is 1-based; `claimed` starts with secret spans. */
function scanLine(line: string, relPath: string, lineNo: number, claimed: Span[]): Finding[] {
  const findings: Finding[] = [];
  for (const rule of PII_RULES) {
    for (const start of ruleStarts(rule, line, claimed)) {
      findings.push(makeFinding(rule.id, rule.severity, relPath, lineNo, start + 1));
    }
  }
  return findings;
}

/** Findings for one file's text, sorted by line, column and rule. Positions are 1-based. */
export function scanText(text: string, relPath: string): Finding[] {
  const { findings, claims } = secretFindings(text, relPath);
  text.split(/\r?\n/).forEach((line, index) => {
    const lineNo = index + 1;
    findings.push(...scanLine(line, relPath, lineNo, [...(claims.get(lineNo) ?? [])]));
  });
  return findings.sort((a, b) => a.line - b.line || a.column - b.column || a.rule.localeCompare(b.rule));
}
