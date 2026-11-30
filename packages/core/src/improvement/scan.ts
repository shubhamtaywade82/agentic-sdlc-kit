// packages/core/src/improvement/scan.ts
//
// Scanning core. A finding carries rule, location and fingerprint only. The matched value is
// never returned, logged or rendered, so reports and issues cannot leak the data they describe.
import { createHash } from 'node:crypto';
import { FINDING_SCHEMA_VERSION, type Finding } from '@agentic-sdlc-kit/contracts';
import { type DetectorRule, RULES } from './detectors.js';

/** Stable id for a finding location. Excludes the value, so it is safe to publish. */
export function fingerprint(rule: string, relPath: string, line: number, column: number): string {
  return createHash('sha256')
    .update(`${rule}\u0000${relPath}\u0000${line}\u0000${column}`)
    .digest('hex')
    .slice(0, 16);
}

// A rule's match is kept only when it passes validation and does not overlap a span an earlier
// rule already claimed. Earlier rules win, which is why RULES is ordered by specificity.
function acceptMatch(
  rule: DetectorRule,
  matched: string,
  start: number,
  claimed: ReadonlyArray<readonly [number, number]>,
): boolean {
  const end = start + matched.length;
  if (claimed.some(([s, e]) => start < e && s < end)) return false;
  if (rule.validate && !rule.validate(matched)) return false;
  return !(rule.allow && rule.allow(matched));
}

function scanRuleOnLine(
  rule: DetectorRule,
  line: string,
  claimed: Array<readonly [number, number]>,
): Array<{ rule: DetectorRule; start: number; length: number }> {
  const hits: Array<{ rule: DetectorRule; start: number; length: number }> = [];
  const re = new RegExp(rule.pattern.source, rule.pattern.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (!acceptMatch(rule, m[0], m.index, claimed)) continue;
    claimed.push([m.index, m.index + m[0].length]);
    hits.push({ rule, start: m.index, length: m[0].length });
  }
  return hits;
}

/** Findings for one line. `lineNo` is 1-based. */
function scanLine(line: string, relPath: string, lineNo: number): Finding[] {
  const claimed: Array<readonly [number, number]> = [];
  const findings: Finding[] = [];
  for (const rule of RULES) {
    for (const hit of scanRuleOnLine(rule, line, claimed)) {
      const column = hit.start + 1;
      findings.push({
        schemaVersion: FINDING_SCHEMA_VERSION,
        rule: rule.id,
        severity: rule.severity,
        path: relPath,
        line: lineNo,
        column,
        fingerprint: fingerprint(rule.id, relPath, lineNo, column),
      });
    }
  }
  return findings;
}

/** Findings for one file's text. Positions are 1-based. */
export function scanText(text: string, relPath: string): Finding[] {
  const findings: Finding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    findings.push(...scanLine(line, relPath, index + 1));
  });
  return findings;
}
