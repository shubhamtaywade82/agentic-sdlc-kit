// packages/core/src/specification/specification.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkReuseDecisions,
  loadSpecification,
  parseBddScenarios,
  parseSpecificationMarkdown,
  scaffoldSpecification,
  validateSpecification,
} from './index.js';

describe('validateSpecification', () => {
  const validSpec = {
    id: 'FEATURE-001',
    title: 'Test Feature',
    overview: 'Provides test capability',
    problem: 'Need test capability',
    scope: {
      in: ['Capability A'],
      out: ['Capability B'],
    },
    actors: [{ name: 'User', role: 'Operator' }],
    functionalRequirements: [{ id: 'REQ-001', statement: 'Must work properly' }],
    nonFunctionalRequirements: [{ id: 'NFR-001', statement: 'Fast execution' }],
    acceptanceCriteria: [{ id: 'ACC-001', criterion: 'Returns valid response' }],
    edgeCases: ['Network failure'],
    dependencies: ['Core db'],
    risks: [{ id: 'RISK-001', severity: 'low' as const, description: 'Minor latency' }],
    openQuestions: [{ id: 'Q-001', question: 'Timeout limit?', resolved: true }],
  };

  it('validates a complete specification', () => {
    const res = validateSpecification(validSpec);
    expect(res.ok).toBe(true);
  });

  it('fails when duplicate requirement IDs exist', () => {
    const dup = {
      ...validSpec,
      functionalRequirements: [
        { id: 'REQ-001', statement: 'First' },
        { id: 'REQ-001', statement: 'Duplicate' },
      ],
    };
    const res = validateSpecification(dup);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.message).toContain('Duplicate requirement ID');
    }
  });

  it('fails when scope.out is empty', () => {
    const noOut = { ...validSpec, scope: { in: ['Only in'], out: [] } };
    const res = validateSpecification(noOut);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.message).toContain('Out-of-scope list must not be empty');
    }
  });

  it('fails when high risk exists with unresolved open questions', () => {
    const risky = {
      ...validSpec,
      risks: [{ id: 'RISK-001', severity: 'high' as const, description: 'Catastrophic' }],
      openQuestions: [{ id: 'Q-001', question: 'Unknown architecture?', resolved: false }],
    };
    const res = validateSpecification(risky);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.message).toContain('remains unresolved');
    }
  });
});

describe('scaffolder and parser', () => {
  it('scaffolds and loads specification successfully', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-spec-test-'));
    try {
      const featureDir = await scaffoldSpecification({
        id: 'FEATURE-101',
        title: 'Order Execution',
        targetDir: tmp,
      });

      const loaded = await loadSpecification(featureDir);
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.id).toBe('FEATURE-101');
        expect(loaded.value.title).toBe('Order Execution');
        expect(loaded.value.scope.in.length).toBeGreaterThan(0);
        expect(loaded.value.scope.out.length).toBeGreaterThan(0);
      }
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('parses BDD scenarios correctly', () => {
    const gherkin = `Feature: Authentication
  Scenario: Login success
    Given valid credentials
    When submitting credentials
    Then user is logged in
`;
    const scenarios = parseBddScenarios(gherkin);
    expect(scenarios).toHaveLength(1);
    expect(scenarios[0]?.scenario).toBe('Login success');
    expect(scenarios[0]?.given).toEqual(['valid credentials']);
  });

  it('rejects a spec without a well-formed "# ID: Title" heading (no silent FEATURE-001)', () => {
    const noHeading = '## Overview\nSome content without a title line.\n';
    const res1 = parseSpecificationMarkdown(noHeading);
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.error.message).toContain('# FEATURE-NNN: Title');
    }

    const malformedHeading = '# Untitled spec with no id\n## Overview\nx\n';
    const res2 = parseSpecificationMarkdown(malformedHeading);
    expect(res2.ok).toBe(false);
  });
});

describe('reuse decisions', () => {
  const specWith = (section: string) =>
    [
      '# FEAT-101: Report PDF',
      '## Overview',
      'Generate report PDFs.',
      '## Problem',
      'Users need PDFs.',
      '## Scope',
      '### In Scope',
      '- PDF generation',
      '### Out of Scope',
      '- New S3 client',
      section,
      '## Acceptance Criteria',
      '- ACC-001: PDF is stored via the existing uploader',
    ].join('\n');

  it('parses table rows of the Reuse Decisions section, skipping header and divider', () => {
    const md = specWith(
      [
        '## Reuse Decisions',
        '| Capability | Decision | Evidence |',
        '|---|---|---|',
        '| S3 upload | Reuse | app/services/documents/uploader.rb:12 |',
        '| PDF generation | New | none found |',
      ].join('\n'),
    );
    const res = parseSpecificationMarkdown(md);
    expect(res.ok && res.value.reuseDecisions).toEqual([
      'S3 upload | Reuse | app/services/documents/uploader.rb:12',
      'PDF generation | New | none found',
    ]);
  });

  it('leaves reuseDecisions undefined when the section is absent', () => {
    const res = parseSpecificationMarkdown(specWith(''));
    expect(res.ok && res.value.reuseDecisions).toBeUndefined();
  });

  it('checkReuseDecisions fails a spec without decisions and passes one with them', () => {
    const missing = parseSpecificationMarkdown(specWith(''));
    const present = parseSpecificationMarkdown(
      specWith('## Reuse Decisions\n- S3 upload: Reuse Documents::Uploader'),
    );
    if (!missing.ok || !present.ok) throw new Error('fixture specs must parse');
    const failed = checkReuseDecisions(missing.value);
    expect(failed.ok ? '' : failed.error.message).toContain('Reuse Decisions');
    expect(checkReuseDecisions(present.value).ok).toBe(true);
  });
});
