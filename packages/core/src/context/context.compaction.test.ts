import { describe, expect, it } from 'vitest';
import { COMPACTION_INVARIANTS } from '@agentic-sdlc-kit/contracts';
import { compactContext, type CompactionSection } from './compaction.js';

function invariantSections(): CompactionSection[] {
  return COMPACTION_INVARIANTS.map((id) => ({ id, invariant: id, tokens: 10, text: id }));
}

describe('context.compaction (T4.3)', () => {
  it('defines all nine §11.2 invariants', () => {
    expect(COMPACTION_INVARIANTS).toEqual([
      'task_contract',
      'acceptance_criteria',
      'workflow_state',
      'outstanding_work',
      'modified_files',
      'approved_boundaries',
      'blockers',
      'findings',
      'evidence_refs',
    ]);
  });

  it('keeps every invariant section unchanged, even when optional ones are dropped', () => {
    const sections: CompactionSection[] = [
      ...invariantSections(),
      { id: 'chat-log', tokens: 500, text: 'long history' },
      { id: 'scratch', tokens: 200, text: 'notes' },
    ];
    const result = compactContext(sections, 120);
    expect(result.ok).toBe(true);
    expect(result.kept.filter((s) => s.invariant !== undefined)).toHaveLength(9);
    expect(result.dropped.map((s) => s.id)).toEqual(['chat-log', 'scratch']);
    expect(result.totalTokens).toBe(90);
  });

  it('never rewrites invariant text', () => {
    const sections = [
      { id: 'task_contract', invariant: 'task_contract' as const, tokens: 10, text: 'exact contract' },
    ];
    const result = compactContext(sections, 100);
    expect(result.kept[0]?.text).toBe('exact contract');
  });

  it('fills remaining budget with optional sections in order', () => {
    const result = compactContext(
      [
        ...invariantSections(),
        { id: 'opt-a', tokens: 20, text: 'a' },
        { id: 'opt-b', tokens: 20, text: 'b' },
      ],
      120,
    );
    expect(result.ok).toBe(true);
    expect(result.kept.map((s) => s.id)).toContain('opt-a');
    expect(result.dropped.map((s) => s.id)).toEqual(['opt-b']);
    expect(result.totalTokens).toBe(110);
  });

  it('fails rather than dropping an invariant when invariants alone exceed the budget', () => {
    const result = compactContext(invariantSections(), 50);
    expect(result.ok).toBe(false);
    expect(result.kept).toHaveLength(9);
    expect(result.dropped).toEqual([]);
    expect(result.violations.join(' ')).toContain('invariants');
  });

  it('rejects invalid token counts', () => {
    const result = compactContext([{ id: 'x', tokens: -1, text: 'x' }], 100);
    expect(result.ok).toBe(false);
  });

  it('rejects an invalid budget instead of reporting false success', () => {
    expect(compactContext(invariantSections(), Number.NaN).ok).toBe(false);
    expect(compactContext(invariantSections(), -10).ok).toBe(false);
    expect(compactContext(invariantSections(), -10).violations.join(' ')).toContain('invalid budget');
  });
});
