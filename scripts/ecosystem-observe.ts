// scripts/ecosystem-observe.ts
//
// REG-016: generates ecosystem/observed.json, the per-repository evidence that the
// hand-written registry (ecosystem/registry.json) is checked against. For every
// registered repository it records the default branch and its HEAD SHA, the latest
// release tag and version, the npm version of each listed public package, and
// repository-specific counts (today: agentic-mods mod counts). Same inputs give the
// same file: repositories and packages are sorted, keys are written in a fixed order.
//
// The registry's own repository is recorded at inventoryEvidence.sourceCommit, not at
// its moving HEAD: committing this file moves that HEAD, so a live value could never
// match. The validator then requires sourceCommit to be a real, non-registry commit.
//
// Reads use public endpoints only: `git ls-remote` for heads and tags,
// raw.githubusercontent.com for files at a pinned SHA, and the npm registry's
// dist-tags endpoint. Nothing here writes anywhere except --write to observed.json.
//
// Run:
//   tsx scripts/ecosystem-observe.ts --check   regenerate and diff; exit 1 on drift (default)
//   tsx scripts/ecosystem-observe.ts --write   regenerate and write ecosystem/observed.json

import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const OBSERVED_PATH = 'ecosystem/observed.json';
export const GENERATED_BY = 'scripts/ecosystem-observe.ts';
const REGISTRY_HOST = 'shubhamtaywade82/agentic-sdlc-kit';

export interface ObservationSource {
  headOf(slug: string): Promise<{ branch: string; sha: string }>;
  tagsOf(slug: string): Promise<string[]>;
  npmVersion(pkg: string): Promise<string | null>;
  fileAt(slug: string, sha: string, file: string): Promise<string | null>;
}

export interface RepoObservation {
  name: string;
  repository: string;
  defaultBranch: string;
  headSha: string;
  latestRelease: { tag: string; version: string } | null;
  npm: { name: string; version: string | null }[];
  facts?: Record<string, number>;
}

export interface ObservedRegistry {
  generatedBy: string;
  observedOn: string;
  repositories: RepoObservation[];
}

interface RegistryRecordShape {
  name?: unknown;
  repository?: unknown;
  distributions?: { type?: unknown; publicPackages?: unknown }[];
}

interface RegistryShape {
  inventoryEvidence?: { sourceCommit?: unknown };
  repositories?: RegistryRecordShape[];
}

interface FactProducer {
  file: string;
  produce: (text: string) => Record<string, number>;
}

// An optional package-name prefix is allowed (ci-agent tags releases ci-agent-vX.Y.Z).
const SEMVER_TAG = /^(?:[a-z0-9][a-z0-9-]*-)?v?(\d+)\.(\d+)\.(\d+)$/;

/** Highest X.Y.Z tag (optionally v- or name-prefixed). Pre-releases and other tags are ignored. */
export function latestSemverTag(tags: string[]): { tag: string; version: string } | null {
  let best: { tag: string; parts: number[] } | null = null;
  for (const tag of tags) {
    const m = SEMVER_TAG.exec(tag);
    if (!m) continue;
    const parts = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (best === null || compareParts(parts, best.parts) > 0) best = { tag, parts };
  }
  return best === null ? null : { tag: best.tag, version: best.parts.join('.') };
}

function compareParts(a: number[], b: number[]): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * agentic-mods registry/native-mods.json: entries under mods/ are native mods, entries
 * under plugins/ are Kit plugins vendored into Mods. Any other path fails closed.
 */
export function modsFacts(text: string): Record<string, number> {
  const parsed = JSON.parse(text) as { mods?: unknown };
  if (!Array.isArray(parsed.mods)) throw new Error('native-mods.json: expected a "mods" array');
  let nativeMods = 0;
  let vendoredKitPlugins = 0;
  for (const entry of parsed.mods as { path?: unknown }[]) {
    const p = typeof entry?.path === 'string' ? entry.path : '';
    if (p.startsWith('mods/')) nativeMods += 1;
    else if (p.startsWith('plugins/')) vendoredKitPlugins += 1;
    else throw new Error(`native-mods.json: entry path "${p}" is neither mods/ nor plugins/`);
  }
  return { nativeMods, vendoredKitPlugins, totalMods: parsed.mods.length };
}

/** Count producers keyed by registry name: the file to read at HEAD and how to count it. */
const FACT_PRODUCERS: Record<string, FactProducer> = {
  'agentic-mods': { file: 'registry/native-mods.json', produce: modsFacts },
};

function npmPackagesOf(record: RegistryRecordShape): string[] {
  const out: string[] = [];
  for (const d of record.distributions ?? []) {
    if (d.type !== 'npm' || !Array.isArray(d.publicPackages)) continue;
    for (const p of d.publicPackages as unknown[]) if (typeof p === 'string') out.push(p);
  }
  return [...new Set(out)].sort();
}

async function observeOne(
  record: RegistryRecordShape,
  source: ObservationSource,
  selfRepository: string,
  sourceCommit: string,
): Promise<RepoObservation> {
  const name = String(record.name);
  const slug = String(record.repository);
  const head = await source.headOf(slug);
  const headSha = slug === selfRepository ? sourceCommit : head.sha;
  const latestRelease = latestSemverTag(await source.tagsOf(slug));
  const npm: RepoObservation['npm'] = [];
  for (const pkg of npmPackagesOf(record)) {
    npm.push({ name: pkg, version: await source.npmVersion(pkg) });
  }
  const obs: RepoObservation = {
    name,
    repository: slug,
    defaultBranch: head.branch,
    headSha,
    latestRelease,
    npm,
  };
  const producer = FACT_PRODUCERS[name];
  if (producer) {
    const text = await source.fileAt(slug, headSha, producer.file);
    if (text === null) throw new Error(`cannot read ${producer.file} at ${headSha}`);
    obs.facts = producer.produce(text);
  }
  return obs;
}

/** Builds the evidence file for every registered repository. Fails closed on any read error. */
export async function observe(
  registry: unknown,
  source: ObservationSource,
  opts: { observedOn: string; selfRepository: string },
): Promise<ObservedRegistry> {
  const reg = registry as RegistryShape;
  const sourceCommit = String(reg.inventoryEvidence?.sourceCommit ?? '');
  const records = [...(reg.repositories ?? [])].sort((a, b) =>
    String(a.name).localeCompare(String(b.name)),
  );
  const repositories: RepoObservation[] = [];
  for (const record of records) {
    try {
      repositories.push(await observeOne(record, source, opts.selfRepository, sourceCommit));
    } catch (err) {
      const where = `${String(record.name)} (${String(record.repository)})`;
      throw new Error(`${where}: ${(err as Error).message}`, { cause: err });
    }
  }
  return { generatedBy: GENERATED_BY, observedOn: opts.observedOn, repositories };
}

function sortedFacts(facts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(facts).sort(([a], [b]) => a.localeCompare(b)));
}

/** Stable text form: fixed key order, two-space indent, one trailing newline. */
export function serializeObserved(o: ObservedRegistry): string {
  const ordered = {
    generatedBy: o.generatedBy,
    observedOn: o.observedOn,
    repositories: o.repositories.map((r) => ({
      name: r.name,
      repository: r.repository,
      defaultBranch: r.defaultBranch,
      headSha: r.headSha,
      latestRelease:
        r.latestRelease === null
          ? null
          : { tag: r.latestRelease.tag, version: r.latestRelease.version },
      npm: r.npm.map((p) => ({ name: p.name, version: p.version })),
      ...(r.facts ? { facts: sortedFacts(r.facts) } : {}),
    })),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/** JSON text with object keys sorted at every level, so key order is never drift. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_key, value: unknown) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  );
}

function short(v: unknown): string {
  const s = typeof v === 'string' ? v : canonical(v);
  return /^[0-9a-f]{40}$/.test(s) ? s.slice(0, 10) : s;
}

const COMPARED_FIELDS = [
  'repository',
  'defaultBranch',
  'headSha',
  'latestRelease',
  'npm',
  'facts',
] as const;

/** Field-level differences between committed and fresh evidence. observedOn is ignored. */
export function diffObservations(committed: ObservedRegistry, fresh: ObservedRegistry): string[] {
  const out: string[] = [];
  const old = new Map(committed.repositories.map((r) => [r.name, r]));
  const now = new Map(fresh.repositories.map((r) => [r.name, r]));
  const names = [...new Set([...old.keys(), ...now.keys()])].sort();
  for (const name of names) {
    const a = old.get(name);
    const b = now.get(name);
    if (!a) {
      out.push(`${name}: not in the committed evidence`);
      continue;
    }
    if (!b) {
      out.push(`${name}: no longer registered`);
      continue;
    }
    for (const key of COMPARED_FIELDS) {
      const x = a[key] ?? null;
      const y = b[key] ?? null;
      if (canonical(x) !== canonical(y)) {
        out.push(`${name}.${key}: committed ${short(x)}, fresh ${short(y)}`);
      }
    }
  }
  return out;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Reads the committed evidence file. */
export async function loadObserved(rel = OBSERVED_PATH): Promise<ObservedRegistry> {
  return JSON.parse(await readFile(path.join(ROOT, rel), 'utf8')) as ObservedRegistry;
}

function git(args: string[]): string {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${(r.stderr || '').trim()}`);
  return r.stdout;
}

/** Live source over public endpoints. Every argument goes through an argument array. */
export function liveSource(): ObservationSource {
  const url = (slug: string) => `https://github.com/${slug}.git`;
  return {
    async headOf(slug) {
      const out = git(['ls-remote', '--symref', url(slug), 'HEAD']);
      const branch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(out)?.[1];
      const sha = /^([0-9a-f]{40})\tHEAD$/m.exec(out)?.[1];
      if (!branch || !sha) throw new Error('ls-remote returned no HEAD');
      return { branch, sha };
    },
    async tagsOf(slug) {
      const out = git(['ls-remote', '--tags', '--refs', url(slug)]);
      return out
        .split('\n')
        .map((line) => /\trefs\/tags\/(.+)$/.exec(line)?.[1])
        .filter((t): t is string => typeof t === 'string');
    },
    async npmVersion(pkg) {
      const res = await fetch(
        `https://registry.npmjs.org/-/package/${pkg.replace('/', '%2f')}/dist-tags`,
      );
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`npm ${pkg}: HTTP ${res.status}`);
      const body = (await res.json()) as { latest?: unknown };
      return typeof body.latest === 'string' ? body.latest : null;
    },
    async fileAt(slug, sha, file) {
      const res = await fetch(`https://raw.githubusercontent.com/${slug}/${sha}/${file}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
      return res.text();
    },
  };
}

/** CLI entry. Returns the exit code. */
export async function main(argv: string[]): Promise<number> {
  const mode = argv.includes('--write') ? 'write' : 'check';
  const registryText = await readFile(path.join(ROOT, 'ecosystem/registry.json'), 'utf8');
  const observedOn = new Date().toISOString().slice(0, 10);
  let fresh: ObservedRegistry;
  try {
    fresh = await observe(JSON.parse(registryText), liveSource(), {
      observedOn,
      selfRepository: REGISTRY_HOST,
    });
  } catch (err) {
    console.error(`::error::ecosystem observe: ${(err as Error).message}`);
    return 1;
  }
  if (mode === 'write') {
    await writeFile(path.join(ROOT, OBSERVED_PATH), serializeObserved(fresh));
    console.log(
      `wrote ${OBSERVED_PATH} (${fresh.repositories.length} repositories, ${observedOn})`,
    );
    return 0;
  }
  const drift = diffObservations(await loadObserved(), fresh);
  for (const d of drift) console.error(`::error::evidence drift: ${d}`);
  if (drift.length > 0) {
    console.error(
      `ecosystem evidence: ${drift.length} field(s) differ from a fresh scan; run --write and review`,
    );
    return 1;
  }
  console.log('ecosystem evidence: matches a fresh scan');
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
