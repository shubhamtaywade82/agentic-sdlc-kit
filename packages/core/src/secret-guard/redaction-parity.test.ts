import { describe, expect, it } from 'vitest';
import { redactSecrets } from './redactor.js';
import type { RedactionPolicy } from '@agentic-sdlc-kit/contracts';

const policy: RedactionPolicy = {
  schemaVersion: 1,
  placeholderFormat: '[REDACTED:<kind>:<id>]',
  redactPartial: true,
  redactRepeated: true,
  maxInputBytes: 1_000_000,
  ignorePaths: [],
};

const a = (n: number): string => 'a'.repeat(n);

const samples = [
  '-----BEGIN RSA PRIVATE KEY-----\n' + a(24) + '\n-----END RSA PRIVATE KEY-----',
  'ghp_' + a(36),
  'glpat-' + a(20),
  'xoxb-' + '1234567890' + '-' + a(10),
  'sk_' + 'test_' + a(24),
  'sk-ant-api03-' + a(30),
  'sk-proj-' + a(45),
  'AIza' + a(35),
  'npm_' + a(36),
  'hf_' + a(34),
  'Authorization: Bearer ' + a(12).replace(/a/g, 'b') + '1',
  ['e', 'yJ', a(10), '.', 'e', 'yJ', a(10), '.', a(10)].join(''),
  'AKIA' + 'IOSFODNN7EXAMPLE',
  'password=' + 'hunter2',
  'postgres://user:' + 'hunter2' + '@localhost/db',
];

describe('redaction parity with AI-DLC secret shapes', () => {
  for (const sample of samples) {
    it(`redacts ${sample.slice(0, 24).replace(/\n/g, ' ')}`, () => {
      const result = redactSecrets(sample, policy, 'file-read');
      expect(result.redactedText).not.toContain(sample);
      expect(result.fullyRedacted).toBe(true);
    });
  }

  it('passes clean text through unchanged', () => {
    const text = 'just a normal config file with no secrets';
    expect(redactSecrets(text, policy, 'file-read').redactedText).toBe(text);
  });
});