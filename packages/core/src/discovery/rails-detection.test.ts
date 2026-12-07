// packages/core/src/discovery/rails-detection.test.ts
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectLintTools } from './conventions-detector.js';
import { detectStacks } from './stack-detector.js';

async function withTmp(files: Record<string, string>): Promise<string> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-rails-detect-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(tmp, rel);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, content, 'utf8');
  }
  return tmp;
}

describe('Rails test framework and lint detection', () => {
  it('detects Minitest from test/test_helper.rb in a Rails project', async () => {
    const tmp = await withTmp({
      Gemfile: 'gem "rails"\n',
      'config/routes.rb': '',
      'test/test_helper.rb': '',
    });
    try {
      const r = await detectStacks(tmp);
      expect(r.detectedStacks).toContain('ruby-rails');
      expect(r.testFrameworks).toContain('minitest');
      expect(r.testFrameworks).not.toContain('rspec');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('detects RSpec from a spec/ directory, the way RSpec projects are laid out', async () => {
    const tmp = await withTmp({
      Gemfile: 'gem "rails"\n',
      'config/routes.rb': '',
      'spec/rails_helper.rb': '',
    });
    try {
      const r = await detectStacks(tmp);
      expect(r.testFrameworks).toContain('rspec');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('reports RuboCop only when .rubocop.yml exists', async () => {
    const configured = await withTmp({ '.rubocop.yml': 'AllCops:\n  NewCops: enable\n' });
    const bare = await withTmp({ Gemfile: 'gem "rails"\n' });
    try {
      expect(await detectLintTools(configured)).toEqual(['rubocop']);
      expect(await detectLintTools(bare)).toEqual([]);
    } finally {
      await fs.rm(configured, { recursive: true, force: true });
      await fs.rm(bare, { recursive: true, force: true });
    }
  });
});
