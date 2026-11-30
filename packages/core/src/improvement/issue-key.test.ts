import { describe, expect, it } from 'vitest';
import { FindingGroupSchema } from '@agentic-sdlc-kit/contracts';
import { groupFindings, issueKey } from './issue-key.js';
import { scanText } from './scan.js';

// Fake values, built at runtime. Reserved domains such as example.com are allowed by the detector,
// so these use a non-reserved test domain.
const DOMAIN = 'corp-example-test.dev';
const mail = (user: string): string => `${user}@${DOMAIN}`;

describe('issueKey', () => {
  it('is 16 hex characters derived from rule and path only', () => {
    expect(issueKey('email', 'src/a.ts')).toMatch(/^[0-9a-f]{16}$/);
    expect(issueKey('email', 'src/a.ts')).toBe(issueKey('email', 'src/a.ts'));
    expect(issueKey('email', 'src/a.ts')).not.toBe(issueKey('email', 'src/b.ts'));
    expect(issueKey('email', 'src/a.ts')).not.toBe(issueKey('pan', 'src/a.ts'));
  });

  it('keeps its key when the finding moves to another line, and does not depend on the value', () => {
    const before = groupFindings(scanText(`contact ${mail('alpha')}\n`, 'src/a.ts'));
    const moved = groupFindings(scanText(`\n\n\nnew text ${mail('beta')}\n`, 'src/a.ts'));
    expect(before[0]?.key).toBeDefined();
    expect(moved[0]?.key).toBe(before[0]?.key);
    expect(moved[0]?.locations).toEqual([{ line: 4, column: 10 }]);
  });
});

describe('groupFindings', () => {
  const text = `a ${mail('one')}\nb ${mail('two')}\npan ABCPE1234F\n`;

  it('groups one rule in one file into one schema-valid group with sorted locations', () => {
    const groups = groupFindings([...scanText(text, 'src/z.ts'), ...scanText(text, 'src/a.ts')]);
    expect(groups.map((g) => [g.path, g.rule, g.count])).toEqual([
      ['src/a.ts', 'email', 2],
      ['src/a.ts', 'pan', 1],
      ['src/z.ts', 'email', 2],
      ['src/z.ts', 'pan', 1],
    ]);
    for (const g of groups) FindingGroupSchema.parse(g);
    expect(groups[0]?.locations).toEqual([
      { line: 1, column: 3 },
      { line: 2, column: 3 },
    ]);
  });

  it('never carries a matched value', () => {
    const serialized = JSON.stringify(groupFindings(scanText(text, 'src/a.ts')));
    expect(serialized).not.toContain(DOMAIN);
    expect(serialized).not.toContain('ABCPE1234F');
  });

  it('returns no groups for no findings', () => {
    expect(groupFindings([])).toEqual([]);
  });
});
