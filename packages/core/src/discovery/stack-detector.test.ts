// packages/core/src/discovery/stack-detector.test.ts
//
// Regression tests for evidence-based detection: labels must come from
// real markers, not from the mere existence of a language's manifest.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectStacks } from './stack-detector.js';

async function withTmp(files: Record<string, string>): Promise<string> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-stack-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(tmp, rel);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, content, 'utf8');
  }
  return tmp;
}

describe('detectStacks (ruby)', () => {
  it('labels a plain Ruby project as ruby, NOT ruby-rails', async () => {
    const tmp = await withTmp({ Gemfile: 'source "https://rubygems.org"\ngem "rspec"\n' });
    try {
      const r = await detectStacks(tmp);
      expect(r.detectedStacks).toContain('ruby');
      expect(r.detectedStacks).not.toContain('ruby-rails');
      expect(r.packageManagers).toContain('bundler');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('labels a Rails project as ruby-rails (config/application.rb evidence)', async () => {
    const tmp = await withTmp({
      Gemfile: 'source "https://rubygems.org"\ngem "rails", "~> 7.0"\n',
      'config/application.rb': 'module MyApp; class Application < Rails::Application; end; end\n',
    });
    try {
      const r = await detectStacks(tmp);
      expect(r.detectedStacks).toContain('ruby-rails');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('labels a project with only a rails gem in the Gemfile as ruby-rails', async () => {
    const tmp = await withTmp({
      Gemfile: 'source "https://rubygems.org"\ngem "rails", "~> 7.0"\n',
    });
    try {
      const r = await detectStacks(tmp);
      expect(r.detectedStacks).toContain('ruby-rails');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('detectStacks (python)', () => {
  it('does NOT report pytest for a project with no pytest evidence', async () => {
    const tmp = await withTmp({
      'pyproject.toml': '[project]\nname = "x"\nversion = "0.1.0"\n',
    });
    try {
      const r = await detectStacks(tmp);
      expect(r.detectedStacks).toContain('python');
      expect(r.testFrameworks).not.toContain('pytest');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('reports pytest when requirements.txt mentions it', async () => {
    const tmp = await withTmp({ 'requirements.txt': 'flask==3.0.0\npytest==8.0.0\n' });
    try {
      const r = await detectStacks(tmp);
      expect(r.testFrameworks).toContain('pytest');
      expect(r.packageManagers).toContain('pip');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('reports poetry as the package manager for a poetry project', async () => {
    const tmp = await withTmp({
      'pyproject.toml': '[tool.poetry]\nname = "x"\nversion = "0.1.0"\n',
    });
    try {
      const r = await detectStacks(tmp);
      expect(r.packageManagers).toContain('poetry');
      expect(r.packageManagers).not.toContain('pip');
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});

describe('detectStacks (package scripts)', () => {
  it('reports the script names declared in package.json', async () => {
    const tmp = await withTmp({
      'package.json': JSON.stringify({ name: 'x', scripts: { test: 'vitest', build: 'tsc' } }),
    });
    try {
      expect((await detectStacks(tmp)).packageScripts).toEqual(['test', 'build']);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('reports nothing without a package.json', async () => {
    const tmp = await withTmp({ Gemfile: 'source "https://rubygems.org"\n' });
    try {
      expect((await detectStacks(tmp)).packageScripts).toBeUndefined();
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});

// ADR-0053: a browser-UI project (react or next) carries no Node label. A TypeScript project
// without one is node-typescript; a JavaScript project without one is node. The reference fixtures
// pin the labels they have today, except fixture-react-spa, which must carry no Node label.
const FIXTURES = new URL('../../../../fixtures/', import.meta.url).pathname;
const TSCONFIG = '{ "compilerOptions": { "strict": true } }';

function pkg(deps: Record<string, string>, devDeps: Record<string, string> = {}): string {
  return JSON.stringify({ name: 'x', dependencies: deps, devDependencies: devDeps });
}

async function labelsOf(files: Record<string, string>): Promise<string[]> {
  const tmp = await withTmp(files);
  try {
    return (await detectStacks(tmp)).detectedStacks;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

describe('detectStacks (ADR-0053: browser UI carries no Node label)', () => {
  it('labels fixture-react-spa react-typescript only: it has no Node backend', async () => {
    const r = await detectStacks(path.join(FIXTURES, 'fixture-react-spa'));
    expect(r.detectedStacks).toEqual(['react-typescript']);
  });

  it('keeps fixture-node-fullstack labelled node: plain JavaScript with no TypeScript', async () => {
    const r = await detectStacks(path.join(FIXTURES, 'fixture-node-fullstack'));
    expect(r.detectedStacks).toEqual(['node']);
  });

  it('keeps fixture-node-typescript labelled node: it declares no TypeScript toolchain', async () => {
    const r = await detectStacks(path.join(FIXTURES, 'fixture-node-typescript'));
    expect(r.detectedStacks).toEqual(['node']);
  });

  it('labels a Next.js TypeScript app nextjs and react-typescript, never node-typescript', async () => {
    const labels = await labelsOf({
      'package.json': pkg({ next: '16.0.0', react: '19.0.0' }, { typescript: '6.0.0' }),
      'tsconfig.json': TSCONFIG,
    });
    expect(labels).toEqual(['nextjs', 'react-typescript']);
  });

  it('labels a Next.js app with no React dependency nextjs only', async () => {
    const labels = await labelsOf({
      'package.json': pkg({ next: '16.0.0' }, { typescript: '6.0.0' }),
      'tsconfig.json': TSCONFIG,
    });
    expect(labels).toEqual(['nextjs']);
  });

  it('gives a JavaScript React app no Node label: it has no Node runtime of its own', async () => {
    const labels = await labelsOf({
      'package.json': pkg({ react: '19.0.0', 'react-dom': '19.0.0' }),
    });
    expect(labels).toEqual([]);
  });

  it('labels a React + Express TypeScript repo react-typescript only; its server is declared by its pack', async () => {
    const labels = await labelsOf({
      'package.json': pkg({ react: '19.0.0', express: '5.0.0' }, { typescript: '6.0.0' }),
      'tsconfig.json': TSCONFIG,
    });
    expect(labels).toEqual(['react-typescript']);
  });
});

describe('detectStacks (ADR-0053: non-browser projects keep their Node label)', () => {
  it('labels a TypeScript library node-typescript', async () => {
    const labels = await labelsOf({
      'package.json': pkg({}, { typescript: '6.0.0' }),
      'tsconfig.json': TSCONFIG,
    });
    expect(labels).toEqual(['node-typescript']);
  });

  it('labels a TypeScript Express service node-typescript', async () => {
    const labels = await labelsOf({
      'package.json': pkg({ express: '5.0.0' }, { typescript: '6.0.0' }),
      'tsconfig.json': TSCONFIG,
    });
    expect(labels).toEqual(['node-typescript']);
  });
});
