// Copies the four self-contained Claude Code runtime plugins into packages/cli/dist/plugins
// so global/npm installs of @agentic-sdlc-kit/cli can link them with `kit install`.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEST = join(ROOT, 'packages', 'cli', 'dist', 'plugins');
const PLUGINS = ['sdlc-guard', 'secret-guard', 'model-router', 'run-observer'];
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
