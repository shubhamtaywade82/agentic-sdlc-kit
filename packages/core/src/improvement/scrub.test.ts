import { describe, expect, it } from 'vitest';
import { KIT_FEEDBACK_TEXT_MAX, KIT_FEEDBACK_TEXT_PATTERN } from '@agentic-sdlc-kit/contracts';
import { extractErrorCode, scrubErrorText } from './scrub.js';

// A fictional user's installation: everything here must disappear from a report.
const CTX = {
  terms: [
    '/home/priya/work/acme-payments',
    'acme-payments',
    '/home/priya',
    'priya',
    'priya-laptop',
    'acme-corp',
    'feature/billing-v2',
  ],
};

describe('scrubErrorText', () => {
  it('removes user-specific literals: project path and name, home, user, host, owner, branch', () => {
    const raw =
      "ENOENT: no such file, open '/home/priya/work/acme-payments/src/billing.ts' on priya-laptop (acme-corp, feature/billing-v2)";
    const out = scrubErrorText(raw, CTX) ?? '';
    for (const term of ['priya', 'acme', 'billing', 'laptop', 'feature']) {
      expect(out.toLowerCase()).not.toContain(term);
    }
    expect(out).toContain('ENOENT');
  });

  it('replaces URLs, emails, quoted strings, paths, file names, hex and long numbers', () => {
    const raw =
      'fetch https://internal.acme.dev/api failed for dev@acme.dev at C:\\Users\\x\\a.txt; commit 3f9a2c1b; id 123456; see config.yml';
    const out = scrubErrorText(raw, { terms: [] }) ?? '';
    for (const leaked of ['acme', 'dev@', '3f9a2c1b', '123456', 'config.yml', 'Users']) {
      expect(out).not.toContain(leaked);
    }
    for (const placeholder of ['<url>', '<email>', '<path>', '<hex>', '<n>', '<file>']) {
      expect(out).toContain(placeholder);
    }
  });

  it('replaces code-like identifiers but keeps plain words and generic error classes', () => {
    const raw = 'TypeError: Cannot read properties of undefined (reading acmeLedgerTotal) in calc_invoice_tax at Step2';
    const out = scrubErrorText(raw, { terms: [] }) ?? '';
    expect(out).toContain('TypeError');
    expect(out).toContain('Cannot read properties of undefined');
    for (const leaked of ['acmeLedgerTotal', 'calc_invoice_tax', 'Step2']) expect(out).not.toContain(leaked);
  });

  it('replaces long digit runs even when glued to letters', () => {
    const out = scrubErrorText('exited 1 after 12345ms for job id98765x', { terms: [] }) ?? '';
    expect(out).not.toMatch(/\d{4,}/);
    expect(out).toContain('<n>ms');
  });

  it('keeps only the first line and caps the length', () => {
    const out = scrubErrorText(`${'word '.repeat(200)}\nsecond line with priya`, CTX) ?? '';
    expect(out).not.toContain('second');
    expect(out.length).toBeLessThanOrEqual(KIT_FEEDBACK_TEXT_MAX);
  });

  it('drops the text when a detector still matches after scrubbing (second check)', () => {
    // An all-letter key has no digits or underscores, so the identifier rule keeps it; the secret
    // detector must catch it.
    expect(scrubErrorText('auth failed for key AKIAABCDEFGHIJKLMNOP', { terms: [] })).toBeUndefined();
  });

  it('returns undefined for text that scrubs to nothing', () => {
    expect(scrubErrorText('   ', { terms: [] })).toBeUndefined();
  });

  it('always produces text that the contract accepts', () => {
    const samples = [
      'Error: EACCES: permission denied, mkdir "/opt/acme/.cache"',
      "Unexpected token '}' in JSON at position 4096",
      'kit verify: command `pnpm test` exited 1 after 12345ms',
    ];
    for (const raw of samples) {
      const out = scrubErrorText(raw, CTX);
      if (out !== undefined) expect(KIT_FEEDBACK_TEXT_PATTERN.test(out)).toBe(true);
    }
  });
});

describe('extractErrorCode', () => {
  it('finds a generic Node error code and ignores look-alikes', () => {
    expect(extractErrorCode('Error: ENOENT: no such file')).toBe('ENOENT');
    expect(extractErrorCode('ERR_MODULE_NOT_FOUND cannot find package')).toBe('ERR_MODULE_NOT_FOUND');
    expect(extractErrorCode('XENOENTX is not a code')).toBeUndefined();
    expect(extractErrorCode('nothing to see')).toBeUndefined();
  });
});
