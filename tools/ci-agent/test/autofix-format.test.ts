// tools/ci-agent/test/autofix-format.test.ts
//
// Offline tests for tier 0: the default branch's prettier configuration, the refusal of plugins and overrides,
// the repository's ignore rules, and files prettier cannot parse.

import { assert, assertEqual, type Registrar } from './harness.js';
import { FormatterSession, formatSettings } from '../src/autofix/format.js';

const CONFIG = JSON.stringify({
  singleQuote: true,
  semi: true,
  trailingComma: 'all',
  printWidth: 100,
  tabWidth: 2,
});

export function register(t: Registrar): void {
  t('autofix format: a configuration with plugins or overrides is refused, never guessed', () => {
    const plugins = formatSettings(JSON.stringify({ plugins: ['x'] }), null);
    assertEqual(plugins.ok, false, 'plugins refused');
    const overrides = formatSettings(JSON.stringify({ overrides: [] }), null);
    assertEqual(overrides.ok, false, 'overrides refused');
    const nested = formatSettings(JSON.stringify({ semi: { deep: true } }), null);
    assertEqual(nested.ok, false, 'a non-plain option refused');
    assertEqual(formatSettings(null, null).ok, false, 'no configuration, no formatting');
  });

  t(
    'autofix format: an unformatted file is changed, and a formatted one is left alone',
    async () => {
      const settings = formatSettings(CONFIG, null);
      assert(settings.ok, 'settings read');
      if (!settings.ok) return;
      const session = await FormatterSession.open(settings);
      try {
        const changed = await session.format('packages/core/src/a.ts', 'const x = "a"\n');
        assert(changed.changed, 'changed');
        if (changed.changed)
          assertEqual(changed.content, "const x = 'a';\n", 'formatted by the repository settings');
        const same = await session.format('packages/core/src/a.ts', "const x = 'a';\n");
        assertEqual(same.changed, false, 'already formatted');
      } finally {
        await session.close();
      }
    },
  );

  t('autofix format: the repository ignore rules exclude a file from formatting', async () => {
    const settings = formatSettings(CONFIG, 'generated/\n');
    assert(settings.ok, 'settings read');
    if (!settings.ok) return;
    const session = await FormatterSession.open(settings);
    try {
      assertEqual(await session.isIgnored('generated/x.ts'), true, 'ignored path');
      assertEqual(await session.isIgnored('packages/core/src/a.ts'), false, 'other path');
      const skipped = await session.format('generated/x.ts', 'const x="a"\n');
      assertEqual(skipped.changed, false, 'not formatted');
    } finally {
      await session.close();
    }
  });

  t(
    'autofix format: a file prettier cannot parse is skipped, and a non-source file type is not touched',
    async () => {
      const settings = formatSettings(CONFIG, null);
      assert(settings.ok, 'settings read');
      if (!settings.ok) return;
      const session = await FormatterSession.open(settings);
      try {
        const broken = await session.format('packages/core/src/bad.ts', 'const = = =\n');
        assertEqual(broken.changed, false, 'unparseable file skipped');
        const binary = await session.format('assets/logo.png', 'x');
        assertEqual(binary.changed, false, 'not a formatted file type');
      } finally {
        await session.close();
      }
    },
  );
}
