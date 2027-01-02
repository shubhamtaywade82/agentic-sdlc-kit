import { describe, expect, it } from 'vitest';
import { emptyRecord, recordAnswer, validateProposal } from './engine.js';
import { canonicalAnswer, isRiskQuestion, optionsProblem, USE_RECOMMENDATION } from './recommendation.js';

const many = { options: ['personal', 'payment', 'logs'], multiSelect: true };
const question = (extra: Record<string, unknown>) => ({
  id: 'kinds',
  prompt: 'Which data?',
  options: ['personal', 'payment'],
  blocking: true,
  rationale: 'x',
  evidence: ['spec:1'],
  ...extra,
});

describe('canonicalAnswer', () => {
  it('joins a multiple choice in the order of the options, once each', () => {
    expect(canonicalAnswer(many, ' logs, personal ,logs')).toBe('personal,logs');
  });

  it.each(['', ' ', ',', 'personal,other', 'other'])('refuses %j', (value) => {
    expect(canonicalAnswer(many, value)).toBeNull();
  });

  it('keeps a single choice to one option and leaves free text alone', () => {
    expect(canonicalAnswer({ options: ['a', 'b'] }, 'a,b')).toBeNull();
    expect(canonicalAnswer({ options: [] }, ' a, b ')).toBe('a, b');
  });

  it('is what recordAnswer stores, with where it came from', () => {
    const res = recordAnswer(
      emptyRecord('FEATURE-001'),
      [question({ multiSelect: true })],
      'kinds',
      'payment,personal',
      'user',
      new Date(0),
      undefined,
      'picked',
    );
    expect(res.ok && res.record.answers[0]).toMatchObject({ value: 'personal,payment', fromRecommendation: 'picked' });
  });
});

describe('optionsProblem', () => {
  it.each([
    ['one option', { options: ['a'], multiSelect: true }],
    ['a repeated option', { options: ['a', 'a'], multiSelect: true }],
    ['a comma', { options: ['a,b', 'c'], multiSelect: true }],
    ['a padded option', { options: [' a', 'c'], multiSelect: true }],
    ['a reserved choice', { options: ['a', USE_RECOMMENDATION] }],
  ])('refuses %s', (_what, q) => {
    expect(optionsProblem('q', q)).not.toBeNull();
  });

  it('is part of proposal validation', () => {
    expect(validateProposal([question({ multiSelect: true })])).toEqual({ ok: true });
    expect(validateProposal([question({ multiSelect: true, options: ['a'] })])).toMatchObject({ ok: false });
  });
});

describe('isRiskQuestion', () => {
  it.each(['data-sensitivity', 'auth-change', 'production-impact', 'schema-change'])('holds for %s', (id) => {
    expect(isRiskQuestion({ id })).toBe(true);
  });

  it('holds for a tagged question, and for tags it cannot read', () => {
    expect(isRiskQuestion({ id: 'rollout', riskTags: ['production'] })).toBe(true);
    expect(isRiskQuestion({ id: 'rollout', riskTags: 'auth' as unknown as string[] })).toBe(true);
  });

  it('does not hold for an untagged question', () => {
    expect(isRiskQuestion({ id: 'rollout' })).toBe(false);
    expect(isRiskQuestion({ id: 'rollout', riskTags: [] })).toBe(false);
  });
});
