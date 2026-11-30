import { describe, expect, it } from 'vitest';
import { FindingSchema, ScanReportSchema } from '@agentic-sdlc-kit/contracts';
import { fingerprint, scanText } from './scan.js';
import { summarize, toMarkdown } from './report.js';
import { verhoeffCheckDigit } from './validators.js';

// Test identifiers are generated at runtime from their check digits. Values are fake.
const AADHAAR = '23456789012' + verhoeffCheckDigit('23456789012');
const AADHAAR_BAD = AADHAAR.slice(0, 11) + String((Number(AADHAAR.at(-1)) + 1) % 10);

const rulesOf = (text: string): string[] => scanText(text, 'x.txt').map((f) => f.rule);

describe('detection', () => {
  it('detects an Aadhaar with a valid checksum, plain and 4-4-4 spaced', () => {
    expect(rulesOf(`id ${AADHAAR}`)).toEqual(['aadhaar']);
    const spaced = `${AADHAAR.slice(0, 4)} ${AADHAAR.slice(4, 8)} ${AADHAAR.slice(8)}`;
    expect(rulesOf(`id ${spaced}`)).toEqual(['aadhaar']);
  });

  it('ignores an Aadhaar-shaped number whose checksum is wrong', () => {
    expect(rulesOf(`id ${AADHAAR_BAD}`)).toEqual([]);
  });

  it('detects PAN, IFSC, UPI id and Indian mobile numbers', () => {
    expect(rulesOf('pan ABCPE1234F')).toContain('pan');
    expect(rulesOf('branch HDFC0001234')).toContain('ifsc');
    expect(rulesOf('pay pay@okhdfcbank now')).toContain('upi-id');
    expect(rulesOf('call +91 98765 43210')).toContain('indian-mobile');
    expect(rulesOf('call 9876543210')).toContain('indian-mobile');
  });

  it('does not read a plain 10-digit number starting with 1 as a mobile', () => {
    expect(rulesOf('ref 1234567890')).not.toContain('indian-mobile');
  });

  it('detects a card number that passes Luhn, but not one that fails', () => {
    expect(rulesOf('card 4111 1111 1111 1111')).toContain('card-number');
    expect(rulesOf('card 4111 1111 1111 1112')).not.toContain('card-number');
  });

  it('reports a UPI handle once as upi-id, not again as email', () => {
    expect(rulesOf('pay pay@okhdfcbank')).toEqual(['upi-id']);
  });

  it('reports email except for placeholder domains', () => {
    expect(rulesOf('mail jane.doe@corp-example-test.dev')).toEqual(['email']);
    expect(rulesOf('mail user@example.com')).toEqual([]);
    expect(rulesOf('mail user@app.test')).toEqual([]);
    expect(rulesOf('mail 1+x@users.noreply.github.com')).toEqual([]);
  });

  it('detects credential shapes through secret-guard', () => {
    expect(rulesOf(`t ghp_${'a'.repeat(36)}`)).toContain('secret-github-token');
    expect(rulesOf('k AKIAABCDEFGHIJKLMNOP')).toContain('secret-aws-access-key');
    expect(rulesOf('-----BEGIN RSA PRIVATE KEY-----')).toContain('secret-private-key-pem');
    expect(rulesOf(`ANTHROPIC_API_KEY=sk-ant-${'x'.repeat(24)}`)).toContain('secret-generic-api-key');
  });

  it('does not report PII inside a span a secret already claimed', () => {
    expect(rulesOf('api_key = "HDFC0001234-abcdefghijklmnopqrstuvwxyz12"')).toEqual([
      'secret-generic-api-key',
    ]);
  });

  it('reports a secret and PII on the same line, sorted by column', () => {
    const findings = scanText(`pan ABCPE1234F token ghp_${'b'.repeat(36)}`, 'x.txt');
    expect(findings.map((f) => f.rule)).toEqual(['pan', 'secret-github-token']);
  });
});

describe('false-positive guards', () => {
  it('does not read digits inside a hex commit SHA as identifiers', () => {
    expect(rulesOf('see ([7f80685](https://github.com/o/r/commit/7f80685))')).toEqual([]);
    expect(rulesOf('commit 0a369d930b697b945710ad')).toEqual([]);
  });

  it('does not read a long decimal constant as a card number', () => {
    expect(rulesOf('const z = 1.4111111111111111;')).not.toContain('card-number');
  });

  it('still finds identifiers at line start, end, and beside punctuation', () => {
    expect(rulesOf('9876543210.')).toContain('indian-mobile');
    expect(rulesOf('(9876543210)')).toContain('indian-mobile');
    expect(rulesOf(AADHAAR)).toContain('aadhaar');
  });
});

describe('evidence rule: no matched value leaves the scanner', () => {
  it('findings, markdown and summaries never contain the matched values', () => {
    const token = `ghp_${'c'.repeat(36)}`;
    const values = [AADHAAR, 'ABCPE1234F', 'pay@okhdfcbank', 'jane.doe@corp-example-test.dev', token];
    const text = values.map((v, i) => `line${i} ${v}`).join('\n');
    const findings = scanText(text, 'secrets.txt');
    expect(findings).toHaveLength(5);

    const report = {
      schemaVersion: 1 as const,
      mode: 'full',
      scannedFiles: 1,
      skippedFiles: 0,
      ignoredGlobs: 0,
      findings,
    };
    const serialised = JSON.stringify(report) + toMarkdown(report) + JSON.stringify(summarize(findings));
    for (const v of values) expect(serialised.includes(v)).toBe(false);
  });

  it('every finding validates against the contract schema', () => {
    for (const f of scanText(`${AADHAAR} ABCPE1234F`, 'a.txt')) {
      expect(FindingSchema.safeParse(f).success).toBe(true);
    }
  });

  it('an empty scan produces a schema-valid report', () => {
    const report = {
      schemaVersion: 1,
      mode: 'full',
      scannedFiles: 0,
      skippedFiles: 0,
      ignoredGlobs: 0,
      findings: [],
    };
    expect(ScanReportSchema.safeParse(report).success).toBe(true);
  });
});

describe('fingerprint', () => {
  it('is stable per location, excludes the value, and changes with location', () => {
    const a = fingerprint('pan', 'a.txt', 3, 7);
    expect(a).toBe(fingerprint('pan', 'a.txt', 3, 7));
    expect(a).not.toBe(fingerprint('pan', 'a.txt', 4, 7));
    expect(a).not.toBe(fingerprint('pan', 'b.txt', 3, 7));
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    const f = scanText('x ABCPE1234F', 'a.txt')[0];
    expect(f?.fingerprint).toBe(fingerprint('pan', 'a.txt', 1, 3));
  });
});

describe('summary', () => {
  it('counts by rule and severity', () => {
    const s = summarize(scanText(`${AADHAAR} ABCPE1234F`, 'a.txt'));
    expect(s.total).toBe(2);
    expect(s.byRule['aadhaar']).toBe(1);
    expect(s.bySeverity['high']).toBe(2);
  });
});
