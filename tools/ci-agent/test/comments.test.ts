// tools/ci-agent/test/comments.test.ts
//
// How review findings are written on the PR: their kind, the one-click suggestion block, ordering for
// the inline cap, and the summary line. All offline.

import { assert, assertEqual, type Registrar } from './harness.js';
import type { ReviewResult } from '../src/schemas.js';
import {
  countsLine,
  prioritize,
  renderInline,
  renderLoose,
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

  t('comments: loose findings keep their kind and location', () => {
    const text = renderLoose([
      base({ kind: 'question', file: 'a.ts', line: undefined, title: 'Why?' }),
    ]);
    assert(
      text.includes('**Question** (medium): Why? — `a.ts`'),
      'kind, title and file without a line',
    );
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
