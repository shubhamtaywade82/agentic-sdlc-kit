// packages/core/src/work/skill-packs.ts
//
// Read-only adapter over installed agent skill packs: any pack that ships
// the v3 `skill-manifest.yml` the first-party packs share. The Kit reads a pack's manifest to name its skills;
// it never copies skill content and never executes pack code (ADR-0052).
//
// Both manifest forms are accepted: `skills:` as a mapping of name → entry
// or as a sequence of entries with `name:`. v3 `adapter_skills` entries are
// read as skills too.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { WORK_KINDS, type WorkKind } from '@agentic-sdlc-kit/contracts';

export interface PackSkill {
  readonly name: string;
  readonly triggers: readonly string[];
  /** Optional pack-side hint (manifest `work_kinds`): the work this skill serves. */
  readonly workKinds: readonly WorkKind[];
}

/** A boundary both packs own (manifest `cross_pack.seam_contracts`): load both sides together. */
export interface PackSeam {
  /** Fully qualified skill in this pack. */
  readonly skill: string;
  readonly companionPack: string;
  /** Fully qualified skill in the companion pack. */
  readonly companionSkill: string;
}

export interface SkillPack {
  readonly name: string;
  readonly language: string | null;
  /**
   * Kit stack ids (core/discovery) the pack serves, from manifest `pack.stacks`.
   * Empty when the pack does not declare them; the pack's language decides then.
   */
  readonly stacks: readonly string[];
  readonly seams: readonly PackSeam[];
  readonly manifestPath: string;
  readonly skills: readonly PackSkill[];
}

export interface SkillPackDiscovery {
  readonly packs: readonly SkillPack[];
  /** Manifests found but unreadable; reported, never fatal. */
  readonly problems: readonly string[];
}

const KNOWN_KINDS: ReadonlySet<string> = new Set(WORK_KINDS);

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function toSkill(name: unknown, entry: unknown): PackSkill | null {
  if (typeof name !== 'string' || name === '' || typeof entry !== 'object' || entry === null)
    return null;
  const e = entry as Record<string, unknown>;
  return {
    name,
    triggers: strings(e['triggers']),
    workKinds: strings(e['work_kinds']).filter((k): k is WorkKind => KNOWN_KINDS.has(k)),
  };
}

function readSkills(skills: unknown): PackSkill[] {
  const entries: Array<[unknown, unknown]> = Array.isArray(skills)
    ? skills.map((s) => [(s as Record<string, unknown> | null)?.['name'], s])
    : typeof skills === 'object' && skills !== null
      ? Object.entries(skills)
      : [];
  return entries.map(([n, e]) => toSkill(n, e)).filter((s): s is PackSkill => s !== null);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/** `companion_side` is `<pack>/skills/<skill>` (or `<pack>/<skill>`); the qualified name drops `skills/`. */
function qualified(side: unknown): string | null {
  if (typeof side !== 'string') return null;
  const parts = side.split('/').filter((p) => p !== '' && p !== 'skills');
  return parts.length === 2 ? `${parts[0]}/${parts[1]}` : null;
}

function readSeams(packName: string, crossPack: unknown): PackSeam[] {
  const contracts = asRecord(crossPack)['seam_contracts'];
  if (!Array.isArray(contracts)) return [];
  return contracts.flatMap((c) => {
    const entry = asRecord(c);
    const ours = entry['primary_in_this_pack'];
    const theirs = qualified(entry['companion_side']);
    const companion = entry['companion_pack'];
    if (typeof ours !== 'string' || theirs === null || typeof companion !== 'string') return [];
    return [{ skill: `${packName}/${ours}`, companionPack: companion, companionSkill: theirs }];
  });
}

/** Parse a pack manifest; a string is the reason it was refused. */
export function parseSkillPackManifest(text: string, manifestPath: string): SkillPack | string {
  let doc: unknown;
  try {
    doc = parseYaml(text);
  } catch (error) {
    return `${manifestPath}: not valid YAML (${error instanceof Error ? error.message : 'parse error'})`;
  }
  if (typeof doc !== 'object' || doc === null) return `${manifestPath}: not a mapping`;
  const d = doc as Record<string, unknown>;
  const pack = (typeof d['pack'] === 'object' && d['pack'] !== null ? d['pack'] : {}) as Record<
    string,
    unknown
  >;
  const name =
    typeof pack['name'] === 'string'
      ? pack['name']
      : typeof d['name'] === 'string'
        ? d['name']
        : null;
  if (name === null) return `${manifestPath}: no pack name`;
  // v3 `adapter_skills` holds skill-shaped entries kept apart from `skills`; they are skills too.
  const skills = [...readSkills(d['skills']), ...readSkills(d['adapter_skills'])];
  if (skills.length === 0) return `${manifestPath}: no skills`;
  const language = typeof pack['language'] === 'string' ? pack['language'].toLowerCase() : null;
  const stacks = strings(pack['stacks']);
  return { name, language, stacks, seams: readSeams(name, d['cross_pack']), manifestPath, skills };
}

/**
 * Installed packs keep `skill-manifest.yml` at the root of a checkout or
 * install directory, or in a hidden metadata directory next to the skills
 * they install into a shared skills directory. Both sit at most one level
 * below a search root.
 */
const MANIFEST = 'skill-manifest.yml';

export interface SkillPackSearch {
  readonly projectRoot: string;
  readonly home?: string;
  readonly env?: NodeJS.ProcessEnv;
  /** Extra roots, searched first (tests, explicit configuration). */
  readonly roots?: readonly string[];
}

/**
 * `AGENT_SKILLS_PACKS` separators: commas everywhere, plus the platform's path
 * delimiter (`:` on POSIX, `;` on Windows), so a drive letter is never split.
 */
const PACK_LIST_SEPARATOR = new RegExp(`[,${path.delimiter === ';' ? ';' : ':'}]`);

/** The roots searched, in order; the first manifest for a pack name wins. */
export function skillPackSearchRoots(search: SkillPackSearch): string[] {
  const env = search.env ?? process.env;
  const fromEnv = (env['AGENT_SKILLS_PACKS'] ?? '')
    .split(PACK_LIST_SEPARATOR)
    .filter((p) => p.trim() !== '');
  const home = search.home;
  return [
    ...(search.roots ?? []),
    ...fromEnv,
    path.join(search.projectRoot, '.claude', 'skills'),
    ...(home
      ? [path.join(home, '.claude', 'skills'), path.join(home, '.local', 'share', 'agent-skills')]
      : []),
  ];
}

async function readable(file: string): Promise<string | null> {
  try {
    return await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
}

async function childDirs(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules')
      .map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
}

/** Candidate manifest files under one root: the root itself, then one directory level down. */
async function manifestCandidates(root: string): Promise<string[]> {
  const dirs = [root, ...(await childDirs(root))];
  return dirs.map((dir) => path.join(dir, MANIFEST));
}

/** Find every readable pack manifest. Nothing installed is a normal answer, not an error. */
export async function discoverSkillPacks(search: SkillPackSearch): Promise<SkillPackDiscovery> {
  const packs = new Map<string, SkillPack>();
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const root of skillPackSearchRoots(search)) {
    for (const file of await manifestCandidates(root)) {
      if (seen.has(file)) continue;
      seen.add(file);
      const text = await readable(file);
      if (text === null) continue;
      const parsed = parseSkillPackManifest(text, file);
      if (typeof parsed === 'string') problems.push(parsed);
      else if (!packs.has(parsed.name)) packs.set(parsed.name, parsed);
    }
  }
  return { packs: [...packs.values()], problems };
}
