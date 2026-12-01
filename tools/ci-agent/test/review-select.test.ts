// tools/ci-agent/test/review-select.test.ts
//
// Offline tests for choosing which changed files a capped review reads.

import { assertEqual, type Registrar } from './harness.js';
import type { DiffFile } from '../src/diff-parser.js';
import { classifyPath, orderRank, selectFiles } from '../src/review/select.js';

const file = (path: string, changed = 10, isBinary = false): DiffFile => ({
  path,
  oldPath: null,
  isBinary,
  isRename: false,
  hunks: [],
  additions: changed,
  deletions: 0,
});

// Diff order is alphabetical by path, as GitHub returns it: docs and config come first.
const PR: DiffFile[] = [
  file('.github/workflows/ci.yml'),
  file('AGENTS.md'),
  file('README.md'),
  file('docs/adr/ADR-0001.md'),
  file('packages/cli/src/a.test.ts'),
  file('packages/cli/src/a.ts', 40),
  file('packages/core/src/b.ts', 120),
  file('pnpm-lock.yaml', 900),
];

const paths = (files: readonly DiffFile[]): string[] => files.map((f) => f.path);

export function register(t: Registrar): void {
  t('select: classifies source, tests, config, docs and generated files', () => {
    assertEqual(classifyPath('packages/core/src/b.ts'), 'source', 'source');
    assertEqual(classifyPath('packages/cli/src/a.test.ts'), 'test', 'test suffix');
    assertEqual(classifyPath('tools/ci-agent/test/run.ts'), 'test', 'test directory');
    assertEqual(classifyPath('fixtures/node/app.js'), 'test', 'fixtures');
    assertEqual(classifyPath('.github/workflows/ci.yml'), 'config', 'workflow');
    assertEqual(classifyPath('.ai-kit/scan-ignore'), 'config', 'file inside a dot-directory');
    assertEqual(classifyPath('packages/cli/package.json'), 'config', 'manifest');
    assertEqual(classifyPath('eslint.config.js'), 'config', 'tool config');
    assertEqual(classifyPath('docs/adr/ADR-0001.md'), 'docs', 'markdown');
    assertEqual(classifyPath('pnpm-lock.yaml'), 'generated', 'lockfile');
    assertEqual(classifyPath('packages/cli/dist/index.js'), 'generated', 'build output');
  });

  t('select: correctness reads source first, larger changes first, instead of path order', () => {
    const { files, skipped } = selectFiles(PR, 'correctness', 3);
    assertEqual(
      paths(files),
      ['packages/core/src/b.ts', 'packages/cli/src/a.ts', 'packages/cli/src/a.test.ts'],
      'source, then tests',
    );
    assertEqual(
      skipped,
      { total: 5, byClass: { config: 1, docs: 3, generated: 1 } },
      'skipped counted by class',
    );
  });

  t('select: testing reads tests first; documentation reads docs first', () => {
    assertEqual(
      paths(selectFiles(PR, 'testing', 1).files),
      ['packages/cli/src/a.test.ts'],
      'tests first',
    );
    assertEqual(
      paths(selectFiles(PR, 'documentation', 3).files),
      ['AGENTS.md', 'README.md', 'docs/adr/ADR-0001.md'],
      'docs first',
    );
  });

  t('select: security reads configuration before tests', () => {
    const { files } = selectFiles(PR, 'security', 3);
    assertEqual(
      paths(files),
      ['packages/core/src/b.ts', 'packages/cli/src/a.ts', '.github/workflows/ci.yml'],
      'config third',
    );
  });

  t('select: lockfiles and binary files come last, whatever their size', () => {
    const withBinary = [...PR, file('logo.png', 5000, true)];
    const { files } = selectFiles(withBinary, 'correctness', 9);
    assertEqual(paths(files).slice(-2), ['pnpm-lock.yaml', 'logo.png'], 'unreviewable last');
  });

  t('select: a PR under the cap keeps every file and skips nothing', () => {
    const { files, skipped } = selectFiles(PR.slice(0, 2), 'correctness', 6);
    assertEqual(files.length, 2, 'all kept');
    assertEqual(skipped, { total: 0, byClass: {} }, 'nothing skipped');
  });
  t('select: go.sum is generated, and Go, Python and Ruby test files are tests', () => {
    assertEqual(classifyPath('go.sum'), 'generated', 'go.sum');
    assertEqual(classifyPath('go.work.sum'), 'generated', 'go.work.sum');
    assertEqual(classifyPath('tools/go.work.sum'), 'generated', 'go.work.sum in a subdirectory');
    assertEqual(classifyPath('internal/pkg/server_test.go'), 'test', 'Go test file');
    assertEqual(classifyPath('src/test_parser.py'), 'test', 'Python test_ prefix');
    assertEqual(classifyPath('spec/models/user_spec.rb'), 'test', 'Ruby spec');
  });

  t('select: names that only contain "test" are not mistaken for test files', () => {
    assertEqual(classifyPath('src/latest_test_utils.ts'), 'source', 'mid-name test');
    assertEqual(classifyPath('pkg/main.go'), 'source', 'plain Go source');
  });

  t('select: a Go change set reads its code, not its large go.sum', () => {
    const goFiles = [
      file('go.sum', 9000),
      file('cmd/app/main.go', 30),
      file('internal/pkg/server.go', 80),
      file('internal/pkg/server_test.go', 60),
    ];
    const { files } = selectFiles(goFiles, 'correctness', 2);
    assertEqual(paths(files), ['internal/pkg/server.go', 'cmd/app/main.go'], 'code before go.sum');
  });

  t('select: a class missing from an order ranks last, not first', () => {
    assertEqual(orderRank('source', ['source', 'test']), 0, 'listed class keeps its place');
    assertEqual(orderRank('docs', ['source', 'test']), 2, 'unlisted class ranks after listed ones');
    assertEqual(orderRank('generated', ['source', 'test']), 2, 'generated ranks last');
  });
}
