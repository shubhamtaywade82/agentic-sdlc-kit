import { describe, expect, it } from 'vitest';
import { egressFindings, guardEgress } from './egress.js';
import { verhoeffCheckDigit } from './validators.js';

const AADHAAR = '23456789012' + verhoeffCheckDigit('23456789012');
const GH_TOKEN = `ghp_${'a'.repeat(36)}`;

describe('egressFindings', () => {
  it('reports PII and secrets in outbound text by rule name only', () => {
    const rules = egressFindings(`hello ${AADHAAR} and ${GH_TOKEN}`);
    expect(rules).toContain('aadhaar');
    expect(rules).toContain('secret-github-token');
    expect(rules.join(' ')).not.toContain(AADHAAR);
  });

  it('returns nothing for clean text', () => {
    expect(egressFindings('kit verify fails on an empty report')).toEqual([]);
  });
});

describe('guardEgress', () => {
  it('lets clean outbound text through', () => {
    expect(guardEgress(['title', 'body text with no identifiers'])).toEqual({ ok: true });
  });

  it('blocks when any text matches, naming the sorted rules only', () => {
    const verdict = guardEgress(['clean title', `body ${GH_TOKEN}`, `more ${AADHAAR}`]);
    expect(verdict).toEqual({ ok: false, rules: ['aadhaar', 'secret-github-token'] });
    expect(JSON.stringify(verdict)).not.toContain(AADHAAR);
  });

  it('blocks when a detector throws, instead of letting the text out unchecked', () => {
    const broken = (): string[] => {
      throw new Error('detector bug');
    };
    expect(guardEgress(['anything'], broken)).toEqual({ ok: false, rules: ['detector-error'] });
  });

  it('allows an empty list, since nothing is sent', () => {
    expect(guardEgress([])).toEqual({ ok: true });
  });
});
