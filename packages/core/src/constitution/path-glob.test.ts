// packages/core/src/constitution/path-glob.test.ts
import { describe, expect, it } from 'vitest';
import { globToRegExp, normalizeRepoPath } from './path-glob.js';

const m = (glob: string, path: string): boolean => globToRegExp(glob).test(path);

describe('globToRegExp', () => {
  it.each([
    ['packages/core/src/**', 'packages/core/src/a.ts', true],
    ['packages/core/src/**', 'packages/core/src/deep/x/a.ts', true],
    ['packages/core/src/**', 'packages/cli/src/a.ts', false],
    ['app/**/*.rb', 'app/models/user.rb', true],
    ['app/**/*.rb', 'app/user.rb', true],
    ['app/**/*.rb', 'app/models/user.ts', false],
    ['**/*.spec.ts', 'a/b/c.spec.ts', true],
    ['**/*.spec.ts', 'c.spec.ts', true],
    ['src/*.ts', 'src/a.ts', true],
    ['src/*.ts', 'src/deep/a.ts', false],
    ['src/?.ts', 'src/a.ts', true],
    ['src/?.ts', 'src/ab.ts', false],
    ['src/a.ts', 'src/a.ts', true],
    ['src/a.ts', 'src/aXts', false],
    ['src/a+b.ts', 'src/a+b.ts', true],
    ['src/a(1).ts', 'src/a(1).ts', true],
    ['src/a.ts', 'src/a.ts.bak', false],
  ])('%s vs %s -> %s', (glob, path, expected) => {
    expect(m(glob, path)).toBe(expected);
  });

  it('does not treat a segment prefix as a directory match', () => {
    expect(m('packages/core/**', 'packages/core-extra/x.ts')).toBe(false);
  });
});

describe('normalizeRepoPath', () => {
  it('normalizes separators and strips leading ./', () => {
    expect(normalizeRepoPath('./src\\a.ts')).toBe('src/a.ts');
    expect(normalizeRepoPath('././a/b.ts')).toBe('a/b.ts');
  });

  it.each(['', '/etc/passwd', 'C:/x', '../escape.ts', 'a/../../b', './../x'])(
    'rejects unsafe path %p',
    (p) => {
      expect(normalizeRepoPath(p)).toBeNull();
    },
  );
});
