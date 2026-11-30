import { describe, expect, it } from 'vitest';
import type { KitFeedback } from '@agentic-sdlc-kit/contracts';
import { egressFindings, renderKitIssue, reportKeyToken } from './kit-issue.js';
import { verhoeffCheckDigit } from './validators.js';

const feedback: KitFeedback = {
  schemaVersion: 1,
  key: '0a1b2c3d4e5f6789',
  kitVersion: '0.10.2',
  command: 'verify',
  failure: 'runtime-error',
  exitCode: 2,
  errorCode: 'ENOENT',
  errorText: 'ENOENT: no such file, open <string>',
  os: 'linux',
  nodeMajor: 22,
  occurrences: 3,
};

describe('renderKitIssue', () => {
  it('renders a generic issue from allowlisted fields only', () => {
    const { title, body } = renderKitIssue(feedback);
    expect(title).toBe('[kit-feedback] kit verify fails (ENOENT)');
    expect(body).toContain('`kit verify` ended with a runtime error (exit 2).');
    expect(body).toContain('`ENOENT: no such file, open <string>`');
    expect(body).toContain('- kit 0.10.2');
    expect(body).toContain('- linux, Node 22');
    expect(body).toContain(`Report key: ${reportKeyToken(feedback.key)}`);
    expect(body).toContain('## Privacy');
  });

  it('says so when the error text was dropped', () => {
    const { errorText: _dropped, ...rest } = feedback;
    expect(renderKitIssue(rest).body).toContain('could not be scrubbed with confidence');
  });

  it('passes the egress check', () => {
    const { title, body } = renderKitIssue(feedback);
    expect(egressFindings(`${title}\n${body}`)).toEqual([]);
  });

  it('an all-digit key that passes Luhn does not read as a card number', () => {
    const { body } = renderKitIssue({ ...feedback, key: '4111111111111111' });
    expect(egressFindings(body)).toEqual([]);
  });
});

describe('egressFindings', () => {
  it('reports PII and secrets in outbound text by rule name only', () => {
    const aadhaar = '23456789012' + verhoeffCheckDigit('23456789012');
    const rules = egressFindings(`hello ${aadhaar} and ghp_${'a'.repeat(36)}`);
    expect(rules).toContain('aadhaar');
    expect(rules).toContain('secret-github-token');
    expect(rules.join(' ')).not.toContain(aadhaar);
  });

  it('returns nothing for clean text', () => {
    expect(egressFindings('kit verify fails on an empty report')).toEqual([]);
  });
});
