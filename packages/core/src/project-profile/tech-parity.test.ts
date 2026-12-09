// packages/core/src/project-profile/tech-parity.test.ts
//
// Phase 0 parity oracle for the stack-pack migration. It runs the real scanner and the real profile
// generator over fixture repositories and compares the result with a golden file recorded before any
// technology logic moves. The golden file is the behaviour the migration must keep. A diff inside a
// migration commit is a behaviour change and needs its own commit with a stated decision. Do not
// regenerate the golden file (vitest -u) to make a migration pass.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RepositoryScan } from '@agentic-sdlc-kit/contracts';
import { FileSystemRepositoryScanner } from '../discovery/repository-scanner.js';
import { generateProfile } from './generator.js';

type Files = Readonly<Record<string, string>>;

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const RUBY_GEMFILE = 'source "https://rubygems.org"\ngem "rspec"\n';
const RAILS_GEMFILE = 'source "https://rubygems.org"\ngem "rails", "~> 7.1"\n';
const RUBOCOP = 'AllCops:\n  TargetRubyVersion: 3.2\n';
const RAILS_APP: Files = {
  Gemfile: RAILS_GEMFILE,
  'config/application.rb': 'module Shop; class Application < Rails::Application; end; end\n',
  'bin/rails': '#!/usr/bin/env ruby\n',
  'config/routes.rb': 'Rails.application.routes.draw do\nend\n',
  'app/controllers/application_controller.rb': 'class ApplicationController; end\n',
};
const MINITEST_HELPER = 'ENV["RAILS_ENV"] ||= "test"\n';

const TS_SCRIPTS = {
  lint: 'eslint .',
  typecheck: 'tsc --noEmit',
  build: 'tsc -p tsconfig.json',
};

export const FIXTURES: Readonly<Record<string, Files>> = {
  'plain-ruby-gem': {
    Gemfile: RUBY_GEMFILE,
    'Gemfile.lock': 'GEM\n  remote: https://rubygems.org/\n',
    'lib/tool.rb': 'module Tool; end\n',
    'spec/tool_spec.rb': 'RSpec.describe "tool" do\nend\n',
    '.rspec': '--require spec_helper\n',
    '.rubocop.yml': RUBOCOP,
  },
  'rails-rspec': {
    ...RAILS_APP,
    '.rspec': '--require spec_helper\n',
    'spec/rails_helper.rb': 'require "rails_helper"\n',
    'db/migrate/20260101000000_create_users.rb':
      'class CreateUsers < ActiveRecord::Migration[7.1]; end\n',
    '.rubocop.yml': RUBOCOP,
  },
  'rails-minitest': {
    ...RAILS_APP,
    'test/test_helper.rb': MINITEST_HELPER,
  },
  'rails-react': {
    ...RAILS_APP,
    'test/test_helper.rb': MINITEST_HELPER,
    'package.json': json({
      name: 'shop-web',
      scripts: { test: 'vitest run', ...TS_SCRIPTS },
      dependencies: { react: '^19.0.0' },
      devDependencies: { typescript: '^6.0.0', vitest: '^5.0.0' },
    }),
    'tsconfig.json': '{}\n',
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'app/javascript/App.tsx': 'export const App = () => null;\n',
  },
  'node-typescript': {
    'package.json': json({
      name: 'api',
      scripts: { test: 'vitest run', ...TS_SCRIPTS },
      devDependencies: { typescript: '^6.0.0', vitest: '^5.0.0' },
    }),
    'tsconfig.json': '{}\n',
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'src/index.ts': 'export {};\n',
  },
  // A TypeScript project whose test script is `node --test`. The generator returns early for this case,
  // so lint, typecheck and build are dropped. This fixture is the only one that reaches that branch.
  'node-test-typescript': {
    'package.json': json({
      name: 'api',
      scripts: { test: 'node --test', ...TS_SCRIPTS },
      devDependencies: { typescript: '^6.0.0' },
    }),
    'tsconfig.json': '{}\n',
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'src/index.ts': 'export {};\n',
  },
  'react-typescript': {
    'package.json': json({
      name: 'dashboard',
      scripts: { test: 'vitest run', build: 'vite build', lint: 'eslint .' },
      dependencies: { react: '^19.0.0' },
      devDependencies: { typescript: '^6.0.0', vitest: '^5.0.0' },
    }),
    'tsconfig.json': '{}\n',
    'package-lock.json': '{}\n',
    'src/App.tsx': 'export const App = () => null;\n',
  },
  nextjs: {
    'package.json': json({
      name: 'site',
      scripts: { build: 'next build', test: 'vitest run' },
      dependencies: { next: '^15.0.0', react: '^19.0.0' },
      devDependencies: { typescript: '^6.0.0' },
    }),
    'tsconfig.json': '{}\n',
    'yarn.lock': '# yarn lockfile v1\n',
    'app/page.tsx': 'export default function Page() { return null; }\n',
  },
  'plain-node': {
    'package.json': json({ name: 'cli-tool', scripts: { test: 'node --test' } }),
    'index.js': 'module.exports = {};\n',
    'package-lock.json': '{}\n',
  },
  'python-pytest': {
    'pyproject.toml':
      '[project]\nname = "ingest"\n\n[project.optional-dependencies]\ndev = ["pytest"]\n',
    'uv.lock': 'version = 1\n',
    'main.py': 'def main() -> None:\n    pass\n',
    'tests/test_main.py': 'def test_main() -> None:\n    pass\n',
  },
  go: {
    'go.mod': 'module example.com/ledger\n\ngo 1.22\n',
    'main.go': 'package main\n\nfunc main() {}\n',
  },
  rust: {
    'Cargo.toml': '[package]\nname = "geo"\nversion = "0.1.0"\n',
    'src/main.rs': 'fn main() {}\n',
  },
  generic: {
    'README.md': '# notes\n',
  },
};

async function materialize(tmp: string, name: string, files: Files): Promise<string> {
  const dir = path.join(tmp, name);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, 'utf8');
  }
  return dir;
}

// Only the fields the migration can change. `root` and `git` are excluded: the root is a temp path and
// git state is not part of stack detection.
function stableScan(scan: RepositoryScan): Record<string, unknown> {
  return {
    detectedStacks: scan.detectedStacks,
    packageManagers: scan.packageManagers,
    entryPoints: scan.entryPoints,
    testFrameworks: scan.testFrameworks,
    lintTools: scan.lintTools,
    hasMigrations: scan.hasMigrations,
    hasCi: scan.hasCi,
    agentInstructionFiles: scan.agentInstructionFiles,
  };
}

async function recordFor(dir: string): Promise<Record<string, unknown>> {
  const scanned = await new FileSystemRepositoryScanner().scan(dir);
  if (!scanned.ok) return { scanError: scanned.error.code };
  const profile = generateProfile(scanned.value);
  return {
    scan: stableScan(scanned.value),
    profile: profile.ok
      ? profile.value
      : { error: profile.error.code, message: profile.error.message },
  };
}

describe('stack-pack parity oracle (Phase 0)', () => {
  let tmp = '';

  beforeAll(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-parity-'));
  });

  afterAll(async () => {
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('matches the recorded behaviour for every fixture repository', async () => {
    const records: Record<string, unknown> = {};
    for (const name of Object.keys(FIXTURES).sort()) {
      const files = FIXTURES[name] ?? {};
      records[name] = await recordFor(await materialize(tmp, name, files));
    }
    await expect(json(records)).toMatchFileSnapshot('./__snapshots__/tech-parity.golden.json');
  });

  it('pins the node:test early return: lint, typecheck and build are dropped (known deviation, P3 decides)', async () => {
    const dir = await materialize(
      tmp,
      'node-test-typescript',
      FIXTURES['node-test-typescript'] ?? {},
    );
    const scanned = await new FileSystemRepositoryScanner().scan(dir);
    if (!scanned.ok) throw new Error('scan failed for node-test-typescript');
    const profile = generateProfile(scanned.value);
    if (!profile.ok) throw new Error('profile failed for node-test-typescript');
    expect(profile.value.commands).toEqual({ test: [['node', '--test']] });
  });
});
