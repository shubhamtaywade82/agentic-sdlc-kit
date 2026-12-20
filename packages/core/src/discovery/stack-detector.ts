// packages/core/src/discovery/stack-detector.ts
//
// Read-only inspection of repository manifests to identify stacks,
// package managers, and test frameworks without executing any scripts.

import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface StackDetectionResult {
  detectedStacks: string[];
  packageManagers: string[];
  testFrameworks: string[];
  /** Script names from package.json; undefined when there is no package.json. */
  packageScripts?: string[];
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const s = await fs.stat(filePath);
    return s.isFile();
  } catch {
    return false;
  }
}

async function dirExists(dirPath: string): Promise<boolean> {
  try {
    return (await fs.stat(dirPath)).isDirectory();
  } catch {
    return false;
  }
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * A package.json that exists but is not JSON. The scan fails on it rather than treating the manifest as
 * absent: a silent fallback would profile the repository without the Node commands it declares.
 */
export async function packageJsonFault(root: string): Promise<string | undefined> {
  const file = path.join(root, 'package.json');
  if (!(await fileExists(file))) return undefined;
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    // A read failure is not a parse failure: naming it as invalid JSON would send the user to the wrong fix.
    return `${file} cannot be read`;
  }
  try {
    JSON.parse(text);
    return undefined;
  } catch {
    return `${file} is not valid JSON`;
  }
}

function detectNodePackageManagers(
  locks: { pnpm: boolean; npm: boolean; yarn: boolean; bun: boolean },
  pkgJsonExists: boolean,
): string[] {
  const managers: string[] = [];
  if (locks.pnpm) managers.push('pnpm');
  if (locks.npm) managers.push('npm');
  if (locks.yarn) managers.push('yarn');
  if (locks.bun) managers.push('bun');
  if (managers.length === 0 && pkgJsonExists) managers.push('npm');
  return managers;
}

function detectNodeTestFrameworks(pkg: PackageJson | null): string[] {
  if (!pkg) return [];
  const tests: string[] = [];
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const testScript = pkg.scripts?.test ?? '';

  if (testScript.includes('node --test')) tests.push('node:test');
  if ('vitest' in deps || testScript.includes('vitest')) tests.push('vitest');
  if ('jest' in deps || testScript.includes('jest')) tests.push('jest');
  if ('mocha' in deps || testScript.includes('mocha')) tests.push('mocha');
  return tests;
}

function detectNodeStacks(pkg: PackageJson | null, hasTsConfig: boolean): string[] {
  if (!pkg && !hasTsConfig) return [];
  const stacks: string[] = [];
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const isTs = hasTsConfig || 'typescript' in deps;
  // A browser-UI project runs in the browser. Its Node side, if any, is declared by the pack that
  // serves it (ADR-0053), so TypeScript alone never earns a Node label on such a project.
  const browserUi = 'react' in deps || 'next' in deps;

  if ('next' in deps) stacks.push('nextjs');
  if ('react' in deps && isTs) stacks.push('react-typescript');
  if (!browserUi && isTs) stacks.push('node-typescript');
  // Plain JavaScript with a package.json gets the generic Node label; a browser app does not.
  if (!browserUi && !isTs && pkg) stacks.push('node');
  return stacks;
}

export async function detectStacks(root: string): Promise<StackDetectionResult> {
  const pkgPath = path.join(root, 'package.json');
  const pkg = await readJsonSafe<PackageJson>(pkgPath);
  const pkgExists = pkg !== null;
  const hasTsConfig = await fileExists(path.join(root, 'tsconfig.json'));

  const locks = {
    pnpm:
      (await fileExists(path.join(root, 'pnpm-lock.yaml'))) ||
      (await fileExists(path.join(root, 'pnpm-workspace.yaml'))),
    npm: await fileExists(path.join(root, 'package-lock.json')),
    yarn: await fileExists(path.join(root, 'yarn.lock')),
    bun:
      (await fileExists(path.join(root, 'bun.lockb'))) ||
      (await fileExists(path.join(root, 'bun.lock'))),
  };

  const detectedStacks = detectNodeStacks(pkg, hasTsConfig);
  const packageManagers = detectNodePackageManagers(locks, pkgExists);
  const testFrameworks = detectNodeTestFrameworks(pkg);

  await checkRails(root, detectedStacks, packageManagers, testFrameworks);
  await checkPython(root, detectedStacks, packageManagers, testFrameworks);
  await checkGoAndRust(root, detectedStacks, packageManagers, testFrameworks);

  return {
    detectedStacks,
    packageManagers,
    testFrameworks,
    ...(pkg ? { packageScripts: Object.keys(pkg.scripts ?? {}) } : {}),
  };
}

async function checkRails(
  root: string,
  stacks: string[],
  managers: string[],
  tests: string[],
): Promise<void> {
  const hasGemfile = await fileExists(path.join(root, 'Gemfile'));
  const hasRailsApp = await fileExists(path.join(root, 'config', 'application.rb'));
  const hasRailsScript = await fileExists(path.join(root, 'bin', 'rails'));

  // Rails evidence: a Rails app layout, or an explicit rails gem. A plain
  // Ruby project (Gemfile without rails) must NOT be mislabeled as Rails.
  let hasRailsGem = false;
  if (hasGemfile) {
    try {
      const gemfile = await fs.readFile(path.join(root, 'Gemfile'), 'utf8');
      hasRailsGem = /^\s*gem\s+['"]rails['"].*$/m.test(gemfile);
    } catch {
      hasRailsGem = false;
    }
  }

  if (hasRailsApp || hasRailsScript || hasRailsGem) {
    stacks.push('ruby-rails');
  } else if (hasGemfile || (await fileExists(path.join(root, 'Gemfile.lock')))) {
    stacks.push('ruby');
  } else {
    return;
  }

  if (!managers.includes('bundler')) managers.push('bundler');
  // `spec` is a directory; checking it as a file never matched and hid RSpec projects behind the default.
  const hasRspec =
    (await fileExists(path.join(root, '.rspec'))) || (await dirExists(path.join(root, 'spec')));
  if (hasRspec && !tests.includes('rspec')) tests.push('rspec');
  // Rails generates test/test_helper.rb for Minitest; a project using RSpec has no such file by default.
  const hasMinitest = await fileExists(path.join(root, 'test', 'test_helper.rb'));
  if (hasMinitest && !tests.includes('minitest')) tests.push('minitest');
}

async function checkPython(
  root: string,
  stacks: string[],
  managers: string[],
  tests: string[],
): Promise<void> {
  const hasPyproject = await fileExists(path.join(root, 'pyproject.toml'));
  const hasReqs = await fileExists(path.join(root, 'requirements.txt'));
  if (!hasPyproject && !hasReqs) return;

  stacks.push('python');

  // Package manager: derive from actual markers, don't default blindly.
  let pyprojectText = '';
  if (hasPyproject) {
    try {
      pyprojectText = await fs.readFile(path.join(root, 'pyproject.toml'), 'utf8');
    } catch {
      pyprojectText = '';
    }
  }
  const hasPoetryLock = await fileExists(path.join(root, 'poetry.lock'));
  const hasUvLock = await fileExists(path.join(root, 'uv.lock'));
  if (hasPoetryLock || /\[tool\.poetry\]/.test(pyprojectText)) {
    if (!managers.includes('poetry')) managers.push('poetry');
  } else if (hasUvLock) {
    if (!managers.includes('uv')) managers.push('uv');
  } else if (!managers.includes('pip')) {
    managers.push('pip');
  }

  // Test framework: report pytest only when there is actual evidence of
  // it — a dependency mention or config file. A stdlib-unittest (or
  // test-free) project must not be reported as pytest.
  const hasPytestConfig =
    (await fileExists(path.join(root, 'pytest.ini'))) ||
    (await fileExists(path.join(root, 'conftest.py')));
  let requirementsText = '';
  if (hasReqs) {
    try {
      requirementsText = await fs.readFile(path.join(root, 'requirements.txt'), 'utf8');
    } catch {
      requirementsText = '';
    }
  }
  const mentionsPytest =
    /(^|\n)\s*[-\w[\]]*\s*pytest\b/.test(requirementsText) || /pytest\b/.test(pyprojectText);
  if ((hasPytestConfig || mentionsPytest) && !tests.includes('pytest')) {
    tests.push('pytest');
  }
}

async function checkGoAndRust(
  root: string,
  stacks: string[],
  managers: string[],
  tests: string[],
): Promise<void> {
  if (await fileExists(path.join(root, 'go.mod'))) {
    stacks.push('go');
    managers.push('go');
    tests.push('go test');
  }
  if (await fileExists(path.join(root, 'Cargo.toml'))) {
    stacks.push('rust');
    managers.push('cargo');
    tests.push('cargo test');
  }
}
