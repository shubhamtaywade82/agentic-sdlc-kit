// scripts/ecosystem-observe/observe.ts
//
// Builds the evidence for every registered repository. Fails closed on any read error.

import { GENERATED_BY } from './constants.js';
import { FACT_PRODUCERS } from './facts.js';
import { latestSemverTag } from './semver.js';
import type {
  ObservationSource,
  ObservedRegistry,
  RegistryRecordShape,
  RegistryShape,
  RepoObservation,
} from './types.js';

function npmPackagesOf(record: RegistryRecordShape): string[] {
  const out: string[] = [];
  for (const d of record.distributions ?? []) {
    if (d.type !== 'npm' || !Array.isArray(d.publicPackages)) continue;
    for (const p of d.publicPackages as unknown[]) if (typeof p === 'string') out.push(p);
  }
  return [...new Set(out)].sort();
}

async function npmObservations(
  record: RegistryRecordShape,
  source: ObservationSource,
): Promise<RepoObservation['npm']> {
  const npm: RepoObservation['npm'] = [];
  for (const pkg of npmPackagesOf(record)) {
    npm.push({ name: pkg, version: await source.npmVersion(pkg) });
  }
  return npm;
}

/** The facts a repository's registered producer counts at its HEAD, if it has one. */
async function factsOf(
  name: string,
  slug: string,
  headSha: string,
  source: ObservationSource,
): Promise<Record<string, number> | undefined> {
  const producer = FACT_PRODUCERS[name];
  if (!producer) return undefined;
  const text = await source.fileAt(slug, headSha, producer.file);
  if (text === null) throw new Error(`cannot read ${producer.file} at ${headSha}`);
  return producer.produce(text);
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
  const obs: RepoObservation = {
    name,
    repository: slug,
    defaultBranch: head.branch,
    headSha,
    latestRelease,
    npm: await npmObservations(record, source),
  };
  const facts = await factsOf(name, slug, headSha, source);
  if (facts) obs.facts = facts;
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
