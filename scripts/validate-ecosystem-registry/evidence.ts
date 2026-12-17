// scripts/validate-ecosystem-registry/evidence.ts
// REG-016 rules that tie the hand-written registry to facts it cannot vouch for itself:
// aliases, generated per-repository evidence (ecosystem/observed.json), hand-written
// counts that must match that evidence, staleness on the run date, and a sourceCommit
// that names the scanned commit rather than the commit that edits the registry.

import { DATE_RE, NAME_RE, isString } from './primitives.js';
import type { Fail } from './types.js';

/** The repository that hosts the registry; its evidence is pinned to sourceCommit. */
export const REGISTRY_HOST = 'shubhamtaywade82/agentic-sdlc-kit';
const SHA40 = /^[0-9a-f]{40}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

type Rec = Record<string, unknown>;

/** Aliases are kebab-case, never a registered name, and never shared by two records. */
export function checkAliases(repos: unknown[], fail: Fail): void {
  const names = new Set(repos.map((r) => String((r as Rec | null)?.name)));
  const owners = new Map<string, string>();
  for (const entry of repos) {
    const r = (entry ?? {}) as Rec;
    if (r.aliases === undefined) continue;
    const label = String(r.name);
    if (!Array.isArray(r.aliases)) {
      fail(`${label}: aliases must be an array of names`);
      continue;
    }
    for (const alias of r.aliases as unknown[]) {
      if (!isString(alias) || !NAME_RE.test(alias)) {
        fail(`${label}: alias "${String(alias)}" must be lowercase kebab-case`);
      } else if (names.has(alias)) {
        fail(`${label}: alias "${alias}" is already a registered name`);
      } else if (owners.has(alias)) {
        fail(`${label}: alias "${alias}" is also an alias of ${owners.get(alias)}`);
      } else {
        owners.set(alias, label);
      }
    }
  }
}

/** sourceCommit must not be one of the commits that edit ecosystem/registry.json. */
export function isSelfReferentialCommit(sha: string, registryEdits: readonly string[]): boolean {
  if (sha.length < 7) return false;
  return registryEdits.some((e) => e.startsWith(sha) || sha.startsWith(e));
}

export function checkSourceCommit(reg: Rec, registryEdits: readonly string[], fail: Fail): void {
  const inv = (reg.inventoryEvidence ?? {}) as Rec;
  if (isString(inv.sourceCommit) && isSelfReferentialCommit(inv.sourceCommit, registryEdits)) {
    fail(
      `inventoryEvidence.sourceCommit: ${inv.sourceCommit.slice(0, 10)} edits ecosystem/registry.json; ` +
        'it must name the commit the scan was based on',
    );
  }
}

function ageInDays(date: string, today: string): number {
  return Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / MS_PER_DAY,
  );
}

/** Evidence dates measured against the run date, never against another hand-set field. */
export function checkRunDateStaleness(
  reg: Rec,
  observed: Rec | undefined,
  today: string,
  fail: Fail,
): void {
  if (!DATE_RE.test(today)) {
    fail(`run date "${today}" is not an ISO date`);
    return;
  }
  const inv = (reg.inventoryEvidence ?? {}) as Rec;
  const max = inv.maxStalenessDays;
  if (typeof max !== 'number' || !Number.isInteger(max) || max < 0) {
    fail('inventoryEvidence.maxStalenessDays: required to check staleness');
    return;
  }
  const dated: [string, unknown][] = [['inventoryEvidence.scanDate', inv.scanDate]];
  if (observed) dated.push(['observed.observedOn', observed.observedOn]);
  for (const [field, value] of dated) {
    if (!isString(value) || !DATE_RE.test(value)) continue; // shape errors are reported elsewhere
    const age = ageInDays(value, today);
    if (age > max) fail(`${field} ${value} is ${age} days old on ${today} (max ${max})`);
  }
}

/** Every record has exactly one well-formed observation, and nothing else is observed. */
export function checkObservations(reg: Rec, observed: unknown, fail: Fail): void {
  if (typeof observed !== 'object' || observed === null) {
    fail('observed: expected an object with observedOn and repositories');
    return;
  }
  const o = observed as Rec;
  if (!isString(o.observedOn) || !DATE_RE.test(o.observedOn)) {
    fail('observed.observedOn: expected an ISO date');
  }
  const list = Array.isArray(o.repositories) ? (o.repositories as Rec[]) : [];
  const byName = new Map(list.map((x) => [String(x?.name), x]));
  const repos = Array.isArray(reg.repositories) ? (reg.repositories as Rec[]) : [];
  const registered = new Set(repos.map((r) => String(r?.name)));
  const sourceCommit = String(((reg.inventoryEvidence ?? {}) as Rec).sourceCommit ?? '');
  for (const r of repos) {
    const name = String(r?.name);
    const obs = byName.get(name);
    if (!obs) {
      fail(`observed: ${name} has no generated evidence`);
      continue;
    }
    if (obs.repository !== r.repository) {
      fail(`observed: ${name} repository ${String(obs.repository)} differs from the registry`);
    }
    if (!isString(obs.headSha) || !SHA40.test(obs.headSha)) {
      fail(`observed: ${name} headSha must be a 40-hex commit SHA`);
    } else if (
      r.repository === REGISTRY_HOST &&
      (sourceCommit.length < 7 || !obs.headSha.startsWith(sourceCommit))
    ) {
      fail(`observed: ${name} headSha must equal inventoryEvidence.sourceCommit`);
    }
  }
  for (const name of byName.keys()) {
    if (!registered.has(name)) fail(`observed: ${name} is not a registered repository`);
  }
}

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
const NUM = `(\\d+|${NUMBER_WORDS.join('|')})`;

/** Hand-written count phrases and the generated fact each one must equal. */
const COUNT_CLAIMS: { pattern: RegExp; fact: string; noun: string }[] = [
  {
    pattern: new RegExp(`\\b${NUM}\\s+(?:native\\s+)?mods\\b`, 'gi'),
    fact: 'nativeMods',
    noun: 'mods',
  },
  {
    pattern: new RegExp(`\\b${NUM}\\s+vendored\\s+Kit\\s+plugins?\\b`, 'gi'),
    fact: 'vendoredKitPlugins',
    noun: 'vendored Kit plugins',
  },
];

function toNumber(token: string): number {
  const word = NUMBER_WORDS.indexOf(token.toLowerCase());
  return word >= 0 ? word : Number(token);
}

/** Counts written into summary or notes must equal the generated count for that record. */
export function checkCountClaims(reg: Rec, observed: unknown, fail: Fail): void {
  const list = Array.isArray((observed as Rec | null)?.repositories)
    ? ((observed as Rec).repositories as Rec[])
    : [];
  const facts = new Map(
    list.map((x) => [String(x?.name), (x?.facts ?? undefined) as Rec | undefined]),
  );
  const repos = Array.isArray(reg.repositories) ? (reg.repositories as Rec[]) : [];
  for (const r of repos) {
    const name = String(r?.name);
    for (const field of ['summary', 'notes']) {
      const text = r[field];
      if (!isString(text)) continue;
      for (const claim of COUNT_CLAIMS) {
        for (const m of text.matchAll(claim.pattern)) {
          const said = m[1];
          const actual = facts.get(name)?.[claim.fact];
          if (typeof actual !== 'number') {
            fail(
              `${name}: ${field} says ${said} ${claim.noun}, but there is no generated count to check it against`,
            );
          } else if (toNumber(said) !== actual) {
            fail(`${name}: ${field} says ${said} ${claim.noun}; generated evidence says ${actual}`);
          }
        }
      }
    }
  }
}
