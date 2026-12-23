// Copies the six self-contained Claude Code plugins into packages/cli/dist/plugins
// so global/npm installs of @agentic-sdlc-kit/cli carry them (kit install links the four Mods).
// Also writes dist/.claude-plugin/marketplace.json so the installed package is a directory marketplace.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'packages', 'cli', 'dist');
const DEST = join(DIST, 'plugins');
const PLUGINS = [
  'sdlc-guard',
  'secret-guard',
  'model-router',
  'run-observer',
  'stop-gate',
  'session-brief',
];
const ENTRIES = ['.claude-plugin', 'hooks', 'policies', 'opencode', 'contract.d.ts', 'README.md'];

rmSync(DEST, { recursive: true, force: true });
for (const name of PLUGINS) {
  const srcDir = join(ROOT, 'plugins', name);
  const dstDir = join(DEST, name);
  mkdirSync(dstDir, { recursive: true });
  for (const entry of ENTRIES) {
    const from = join(srcDir, entry);
    if (existsSync(from)) cpSync(from, join(dstDir, entry), { recursive: true });
  }
}

const rootMarket = JSON.parse(
  readFileSync(join(ROOT, '.claude-plugin', 'marketplace.json'), 'utf8'),
);
const market = {
  ...rootMarket,
  plugins: rootMarket.plugins.filter((plugin) => PLUGINS.includes(plugin.name)),
};
const marketDir = join(DIST, '.claude-plugin');
mkdirSync(marketDir, { recursive: true });
writeFileSync(join(marketDir, 'marketplace.json'), `${JSON.stringify(market, null, 2)}\n`);
