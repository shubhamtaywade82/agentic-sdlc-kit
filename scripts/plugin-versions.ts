// scripts/plugin-versions.ts
//
// The plugin version rule. Every plugin under plugins/ carries its version in three places
// (package.json, .claude-plugin/plugin.json, .claude-plugin/capabilities.json). This check
// fails closed when:
//   1. those three disagree, or
//   2. with --base <sha>: a shipped file of the plugin changed since <sha> and plugin.json's
//      version did not go up.
// Why rule 2 matters: Claude Code and every vendored copy (agentic-mods/plugins/*) key on
// that version. The v2.2.0 hardening of sdlc-guard and secret-guard shipped as 0.9.1, the
// same number as the stale copy it should have replaced, so nothing could tell them apart.
//
// Shipped means what a host loads or a user reads: tests, build config, package.json and
// host-generated type stubs are not. The kit is the only place this rule lives; copies
// downstream are pinned to a release and checked against it, never versioned by hand.
//
//   tsx scripts/plugin-versions.ts                 consistency only
//   tsx scripts/plugin-versions.ts --base <sha>    consistency + bump rule since <sha>

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface VersionFields {
  readonly package: string | undefined;
  readonly plugin: string | undefined;
  readonly capabilities: string | undefined;
}

const VERSION_FILES = {
  package: 'package.json',
  plugin: '.claude-plugin/plugin.json',
  capabilities: '.claude-plugin/capabilities.json',
} as const;

const NOT_SHIPPED = [/^tests\//, /\.test\.ts$/, /^vitest\.config\.ts$/, /^tsconfig(\..+)?\.json$/];

function parseVersion(version: string): [number, number, number] {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) throw new Error(`"${version}" is not a plain x.y.z version`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Negative, zero or positive as a is below, equal to or above b. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** True when a path, relative to the plugin root, is part of what the plugin ships. */
export function isShippedFile(rel: string): boolean {
  if (rel === 'package.json' || rel.startsWith('.claude-plugin/types/')) return false;
  return !NOT_SHIPPED.some((pattern) => pattern.test(rel));
}

export function consistencyProblems(name: string, fields: VersionFields): string[] {
  const problems: string[] = [];
  for (const key of ['package', 'plugin', 'capabilities'] as const) {
    if (fields[key] === undefined) {
      problems.push(`${name}: ${VERSION_FILES[key]} has no "version"`);
    } else if (key !== 'plugin' && fields.plugin !== undefined && fields[key] !== fields.plugin) {
      problems.push(
        `${name}: ${VERSION_FILES[key]} says ${fields[key]} but plugin.json says ${fields.plugin}`,
      );
    }
  }
  return problems;
}

export function bumpProblems(
  name: string,
  changed: readonly string[],
  baseVersion: string | undefined,
  headVersion: string,
): string[] {
  const shipped = changed.filter(isShippedFile);
  if (shipped.length === 0 || baseVersion === undefined) return [];
  if (compareVersions(headVersion, baseVersion) > 0) return [];
  const files = shipped.slice(0, 5).join(', ') + (shipped.length > 5 ? ', ...' : '');
  return [
    `${name}: shipped files changed (${files}) but plugin.json version ${headVersion} ` +
      `is not above the base version ${baseVersion}; bump package.json, plugin.json and ` +
      `capabilities.json together`,
  ];
}

function versionOf(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const value: unknown = (JSON.parse(text) as { version?: unknown }).version;
  return typeof value === 'string' ? value : undefined;
}

function readOptional(file: string): string | undefined {
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

function headFields(root: string, name: string): VersionFields {
  const dir = path.join(root, 'plugins', name);
  return {
    package: versionOf(readOptional(path.join(dir, VERSION_FILES.package))),
    plugin: versionOf(readOptional(path.join(dir, VERSION_FILES.plugin))),
    capabilities: versionOf(readOptional(path.join(dir, VERSION_FILES.capabilities))),
  };
}

function git(root: string, args: string[]): string {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** plugin.json's version at the base commit, or undefined when the plugin did not exist. */
function baseVersionOf(root: string, base: string, name: string): string | undefined {
  const spec = `${base}:plugins/${name}/${VERSION_FILES.plugin}`;
  try {
    git(root, ['cat-file', '-e', spec]);
  } catch {
    return undefined;
  }
  return versionOf(git(root, ['show', spec]));
}

/** Files changed since base, grouped by plugin, relative to each plugin root. */
function changedByPlugin(root: string, base: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const names = git(root, ['diff', '--name-only', `${base}...HEAD`, '--', 'plugins/']);
  for (const line of names.split('\n').filter(Boolean)) {
    const m = /^plugins\/([^/]+)\/(.+)$/.exec(line);
    if (!m) continue;
    const list = out.get(m[1] as string) ?? [];
    list.push(m[2] as string);
    out.set(m[1] as string, list);
  }
  return out;
}

function pluginNames(root: string): string[] {
  const dir = path.join(root, 'plugins');
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(path.join(dir, e.name, VERSION_FILES.plugin)))
    .map((e) => e.name)
    .sort();
}

/** Every problem for the repository at root; base enables the bump rule. */
export function checkPluginVersions(root: string, base: string | undefined): string[] {
  const problems: string[] = [];
  const changed = base === undefined ? new Map<string, string[]>() : changedByPlugin(root, base);
  for (const name of pluginNames(root)) {
    const fields = headFields(root, name);
    problems.push(...consistencyProblems(name, fields));
    if (base === undefined || fields.plugin === undefined) continue;
    const baseVersion = baseVersionOf(root, base, name);
    problems.push(...bumpProblems(name, changed.get(name) ?? [], baseVersion, fields.plugin));
  }
  return problems;
}

function main(argv: string[]): number {
  const baseIndex = argv.indexOf('--base');
  const base = baseIndex === -1 ? undefined : argv[baseIndex + 1];
  if (baseIndex !== -1 && (base === undefined || base.startsWith('--'))) {
    console.error('::error::plugin-versions: --base needs a commit');
    return 2;
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkPluginVersions(root, base);
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) return 1;
  console.log(`plugin versions OK${base ? ` (bump rule since ${base})` : ''}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`::error::plugin-versions: ${String(err)}`);
    process.exitCode = 1;
  }
}
