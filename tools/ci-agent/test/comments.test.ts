// tools/ci-agent/test/comments.test.ts
//
// How review findings are written on the PR: their kind, the one-click suggestion block, ordering for
// the inline cap, and the summary line. All offline.

import { assert, assertEqual, type Registrar } from './harness.js';
import type { ReviewResult } from '../src/schemas.js';
import {
  countsLine,
  prioritize,
  renderFindingList,
  renderInline,
  suggestionBlockFor,
} from '../src/review/comments.js';

type Finding = ReviewResult['findings'][number];

const base = (overrides: Partial<Finding>): Finding => ({
  kind: 'advice',
  severity: 'medium',
  file: 'packages/core/src/a.ts',
  line: 10,
  title: 'A title',
  detail: 'A detail citing the code.',
  ...overrides,
});

export function register(t: Registrar): void {
  t(
    'comments: prioritize puts must-fix first, then suggestion, question, advice, nice-to-have',
    () => {
      const ordered = prioritize([
        base({ kind: 'nice-to-have', title: 'n' }),
        base({ kind: 'advice', title: 'a' }),
        base({ kind: 'must-fix', severity: 'low', title: 'm-low' }),
        base({ kind: 'question', title: 'q' }),
        base({ kind: 'suggestion', title: 's' }),
        base({ kind: 'must-fix', severity: 'critical', title: 'm-critical' }),
      ]);
      assertEqual(
        ordered.map((f) => f.title),
        ['m-critical', 'm-low', 's', 'q', 'a', 'n'],
        'kind, then severity',
      );
    },
  );

  t('comments: an inline must-fix is labelled and carries no suggestion block', () => {
    const body = renderInline(
      base({ kind: 'must-fix', title: 'Unchecked mkdir', replacement: 'x' }),
    );
    assert(body.startsWith('**Must fix** · medium: Unchecked mkdir'), 'label and title');
    assert(!body.includes('```suggestion'), 'replacement ignored for a non-suggestion kind');
  });

  t('comments: a suggestion on one anchored line renders a one-click suggestion block', () => {
    const body = renderInline(
      base({ kind: 'suggestion', replacement: '  return cached ?? load();' }),
    );
    assert(
      body.includes('```suggestion\n  return cached ?? load();\n```'),
      'block with the exact replacement',
    );
  });

  t(
    'comments: no suggestion block without a line, a newline, or a code fence in the replacement',
    () => {
      assertEqual(
        suggestionBlockFor(base({ kind: 'suggestion', line: undefined, replacement: 'x' })),
        undefined,
        'no line',
      );
      assertEqual(
        suggestionBlockFor(base({ kind: 'suggestion', replacement: 'a\nb' })),
        undefined,
        'multi-line',
      );
      assertEqual(
        suggestionBlockFor(base({ kind: 'suggestion', replacement: 'a ``` b' })),
        undefined,
        'fence breaks block',
      );
      assertEqual(suggestionBlockFor(base({ kind: 'suggestion' })), undefined, 'no replacement');
    },
  );

  t('comments: advice and nice-to-have are labelled as optional kinds', () => {
    assert(renderInline(base({ kind: 'advice' })).startsWith('**Advice**'), 'advice label');
    assert(
      renderInline(base({ kind: 'nice-to-have' })).startsWith('**Nice to have**'),
      'nice-to-have label',
    );
    assert(renderInline(base({ kind: 'question' })).startsWith('**Question**'), 'question label');
  });

  t(
    'comments: the review body lists every finding, numbered, with its location and inline status',
    () => {
      const onDiff = base({
        kind: 'must-fix',
        severity: 'high',
        file: 'a.ts',
        line: 3,
        title: 'Inline one',
        detail: 'First line.\nSecond line.',
        suggestion: 'Do X.',
      });
      const offDiff = base({
        kind: 'question',
        file: 'b.ts',
        line: undefined,
        title: 'Why?',
        detail: 'Explain.',
      });
      assertEqual(
        renderFindingList([onDiff, offDiff], new Set([onDiff])),
        [
          '1. **Must fix** · high: Inline one (inline at `a.ts:3`)',
          '   First line.',
          '   Second line.',
          '   _Suggestion:_ Do X.',
          '',
          '2. **Question** · medium: Why? (`b.ts`)',
          '   Explain.',
        ].join('\n'),
        'numbered, continuation lines indented under the number, inline marked',
      );
    },
  );

  t('comments: a two-digit number keeps its continuation lines under the item', () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      base({ title: `T${i}`, detail: 'first\nsecond' }),
    );
    const text = renderFindingList(many, new Set());
    assert(text.includes('10. **Advice** · medium: T9'), 'tenth item is numbered');
    assert(text.includes('\n    first\n    second'), 'tenth item continuation indented to 4');
  });

  t('comments: no findings render no list', () => {
    assertEqual(renderFindingList([], new Set()), '', 'empty list');
  });

  t(
    'comments: countsLine names only the kinds present and says which are expected before merge',
    () => {
      assertEqual(countsLine([]), 'No findings.', 'empty');
      const line = countsLine([
        base({ kind: 'must-fix' }),
        base({ kind: 'advice' }),
        base({ kind: 'advice' }),
      ]);
      assert(line.startsWith('Findings: 1 must fix, 2 advice.'), 'counts by kind');
      assert(line.includes('Only must-fix'), 'says which kind is expected before merge');
    },
  );
}
