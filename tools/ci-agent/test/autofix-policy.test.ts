// tools/ci-agent/test/autofix-policy.test.ts
//
// Offline tests for the automatic-fix policy: which findings may become a commit, the path rules, and every
// precondition that must hold before a push.

import { assert, assertEqual, type Registrar } from './harness.js';
import {
  ALWAYS_DENY,
  DEFAULT_ALLOW_PATHS,
  applyLineEdits,
  autoFixGate,
  autofixCommitMessage,
  globToRegExp,
  pathDecision,
  suggestionEdits,
  type AutoFixGateInput,
} from '../src/autofix/policy.js';
import type { ReviewResult } from '../src/schemas.js';

type Finding = ReviewResult['findings'][number];

const finding = (over: Partial<Finding>): Finding => ({
  kind: 'suggestion',
  severity: 'low',
  file: 'packages/core/src/a.ts',
  line: 3,
  title: 'Rename a variable',
  detail: 'Clearer name.',
  replacement: 'const count = 2;',
  current: 'const count = 1;',
  ...over,
});

const READY: AutoFixGateInput = {
  enabled: true,
  hasAppToken: true,
  repo: 'acme/widget',
  defaultBranch: 'main',
  reviewedSha: 'a'.repeat(40),
  pr: {
    state: 'open',
    draft: false,
    headRef: 'feat/x',
    headSha: 'a'.repeat(40),
    headRepo: 'acme/widget',
    labels: [],
  },
  headCommitMessage: 'feat: x',
  autofixCommits: 0,
  maxCommits: 2,
  humanApproved: false,
  proposedChanges: 1,
};

export function register(t: Registrar): void {
  t('autofix: globs match the way the allow and deny lists are written', () => {
    assert(
      globToRegExp('packages/*/src/**').test('packages/core/src/deep/a.ts'),
      'deep source matches',
    );
    assert(
      !globToRegExp('packages/*/src/**').test('packages/core/lib/a.ts'),
      'other directories do not',
    );
    assert(globToRegExp('**/*.lock').test('a/b/yarn.lock'), 'nested lock matches');
    assert(globToRegExp('**/.env*').test('.env.local'), 'env file matches');
    assert(!globToRegExp('docs/**').test('docs-old/a.md'), 'a prefix is not a directory');
  });

  t(
    'autofix: a workflow, a lockfile or a secret is refused even when the allow list would permit it',
    () => {
      const allow = ['**'];
      for (const path of [
        '.github/workflows/ci.yml',
        'pnpm-lock.yaml',
        'config/secrets.ts',
        'db/migrations/1.sql',
      ]) {
        assertEqual(pathDecision(path, allow).allowed, false, path);
      }
      assertEqual(pathDecision('../etc/passwd', allow).allowed, false, 'traversal refused');
      assertEqual(
        pathDecision('packages/core/src/a.ts', DEFAULT_ALLOW_PATHS).allowed,
        true,
        'source is allowed',
      );
      assert(ALWAYS_DENY.length > 0, 'the deny list is not empty');
    },
  );

  t('autofix: only low-risk one-line suggestions become edits', () => {
    const { edits, skipped } = suggestionEdits(
      [
        finding({ title: 'low ok', severity: 'low' }),
        finding({ title: 'info ok', severity: 'info', line: 4, replacement: 'x' }),
        finding({ title: 'high refused', severity: 'high', line: 5 }),
        finding({ title: 'must-fix refused', kind: 'must-fix', line: 6 }),
        finding({ title: 'multi-line refused', line: 7, replacement: 'a\nb' }),
        finding({ title: 'no line refused', line: undefined }),
        finding({ title: 'duplicate refused', line: 3, replacement: 'other' }),
        finding({ title: 'outside allow list', file: 'secrets/x.ts', line: 8 }),
      ],
      DEFAULT_ALLOW_PATHS,
    );
    assertEqual(
      edits.map((e) => e.title),
      ['low ok', 'info ok'],
      'only the two low-risk single lines',
    );
    assertEqual(skipped.length, 5, 'every other suggestion is listed as skipped with its reason');
  });

  t('autofix: applying a replacement touches only its line, from the bottom up', () => {
    const content = 'one\ntwo\nthree\n';
    const out = applyLineEdits(content, [
      { line: 1, replacement: 'ONE', current: 'one' },
      { line: 3, replacement: 'THREE', current: 'three' },
    ]);
    assertEqual(out.content, 'ONE\ntwo\nTHREE\n', 'trailing newline kept');
    assertEqual(out.applied, 2, 'both applied');
  });

  t('autofix: a line outside the file, or a CRLF file, is refused and nothing changes', () => {
    const out = applyLineEdits('a\nb\n', [{ line: 9, replacement: 'x', current: 'x' }]);
    assertEqual(out.content, 'a\nb\n', 'unchanged');
    assertEqual(out.rejected.length, 1, 'reported');
    const crlf = applyLineEdits('a\r\nb\r\n', [{ line: 1, replacement: 'x', current: 'a' }]);
    assertEqual(crlf.content, 'a\r\nb\r\n', 'CRLF file unchanged');
    const bareCr = applyLineEdits('a\rb\n', [{ line: 1, replacement: 'x', current: 'a' }]);
    assertEqual(bareCr.content, 'a\rb\n', 'a bare carriage return is refused too');
  });

  t('autofix: a line that changed since the review is left alone, and trailing spaces do not count', () => {
    const changed = applyLineEdits('one\ntwo\n', [{ line: 1, replacement: 'ONE', current: 'other' }]);
    assertEqual(changed.content, 'one\ntwo\n', 'the changed line is untouched');
    assertEqual(changed.rejected.length, 1, 'the refusal is reported');
    const trimmed = applyLineEdits('one  \ntwo\n', [{ line: 1, replacement: 'ONE', current: 'one' }]);
    assertEqual(trimmed.content, 'ONE\ntwo\n', 'trailing spaces are not a change');
  });

  t('autofix: a suggestion without the current text of its line is refused', () => {
    const withoutCurrent = { ...finding({ title: 'no current' }) };
    delete (withoutCurrent as { current?: string }).current;
    const { edits, skipped } = suggestionEdits([withoutCurrent], DEFAULT_ALLOW_PATHS);
    assertEqual(edits.length, 0, 'not an edit');
    assert(skipped.some((s) => s.includes('no current text')), 'the skip names the missing text');
  });

  t('autofix: the gate passes when every precondition holds', () => {
    assertEqual(autoFixGate(READY).run, true, 'ready');
  });

  t('autofix: the gate names every reason it refuses, and never runs on a human approval', () => {
    const decision = autoFixGate({
      ...READY,
      enabled: false,
      hasAppToken: false,
      pr: {
        ...READY.pr,
        draft: true,
        headRepo: 'mallory/widget',
        headSha: 'b'.repeat(40),
        labels: ['no-auto-fix'],
      },
      headCommitMessage: 'fix: x\n\nci-agent-autofix: head=abc',
      autofixCommits: 2,
      humanApproved: true,
      proposedChanges: 0,
    });
    assertEqual(decision.run, false, 'refused');
    for (const word of [
      'disabled',
      'App token',
      'draft',
      'not from this repository',
      'label',
      'moved',
      'automatic fix',
      'limit',
      'approved',
      'nothing',
    ]) {
      assert(
        decision.reasons.some((r) => r.includes(word)),
        `reason mentions ${word}`,
      );
    }
  });

  t('autofix: the commit message carries the marker the policy checks for', () => {
    const message = autofixCommitMessage('c'.repeat(40), ['formatted packages/core/src/a.ts']);
    assert(message.includes('ci-agent-autofix: head=' + 'c'.repeat(40)), 'marker present');
    assert(message.startsWith('fix: apply automated review suggestions'), 'subject');
  });
}
