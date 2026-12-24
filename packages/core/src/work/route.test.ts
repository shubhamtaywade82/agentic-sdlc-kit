// packages/core/src/work/route.test.ts
//
// Work intake (ADR-0052): the golden routing corpus, the recipe table, pack
// manifest reading, capability selection and the read-only route.

import { execFile } from 'node:child_process';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { parse as parseYaml } from 'yaml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  STRICTNESS_MODES,
  WORK_KINDS,
  WorkRouteSchema,
  type WorkKind,
} from '@agentic-sdlc-kit/contracts';
import { formatWorkBrief, WORK_BRIEF_CAP } from './brief.js';
import { classifyWork } from './classify.js';
import { MAX_SKILLS, packServes, selectSkills, servingPacks } from './capabilities.js';
import { createRepoView } from '../packs/evidence.js';
import { WORK_RECIPES } from './recipes.js';
import { routeWork } from './route.js';
import {
  discoverSkillPacks,
  parseSkillPackManifest,
  skillPackSearchRoots,
  type SkillPack,
} from './skill-packs.js';

interface Case {
  readonly text: string;
  readonly attachments?: string[];
  readonly primary: WorkKind;
  readonly also?: WorkKind[];
  readonly not?: WorkKind[];
}

const corpus = parseYaml(
  readFileSync(new URL('./fixtures/routing-cases.yaml', import.meta.url), 'utf8'),
) as { cases: Case[] };

describe('classifyWork golden corpus', () => {
  it('has a case for every work kind', () => {
    const covered = new Set(corpus.cases.map((c) => c.primary));
    expect(WORK_KINDS.filter((k) => !covered.has(k))).toEqual([]);
  });

  for (const c of corpus.cases) {
    it(`${JSON.stringify(c.text)} → ${c.primary}`, () => {
      const kinds = classifyWork({ text: c.text, attachments: c.attachments });
      const names = kinds.map((k) => k.kind);
      expect(names[0], JSON.stringify(kinds)).toBe(c.primary);
      for (const k of c.also ?? []) expect(names, JSON.stringify(kinds)).toContain(k);
      for (const k of c.not ?? []) expect(names, JSON.stringify(kinds)).not.toContain(k);
    });
  }

  it('is deterministic and cites a signal for every kind', () => {
    const text = 'Fix the slow checkout and add tests';
    expect(classifyWork({ text })).toEqual(classifyWork({ text }));
    for (const k of classifyWork({ text })) expect(k.signals.length).toBeGreaterThan(0);
  });
});

describe('WORK_RECIPES', () => {
  it('has a recipe for every kind', () => {
    expect(Object.keys(WORK_RECIPES).sort()).toEqual([...WORK_KINDS].sort());
  });

  it('only feature and fix fit a governed run; read-only kinds stay at R0', () => {
    const governed = WORK_KINDS.filter((k) => WORK_RECIPES[k].governedRun !== null);
    expect(governed).toEqual(['feature', 'fix']);
    for (const k of ['explore', 'explain', 'research', 'architecture-review', 'review'] as const) {
      expect(WORK_RECIPES[k].ceiling).toBe('R0');
    }
  });

  it('requires TDD only where behaviour is added', () => {
    const tdd = WORK_KINDS.filter((k) => WORK_RECIPES[k].verification === 'red-green-refactor');
    expect(tdd).toEqual(['feature', 'extend']);
  });
});

const RAILS_MANIFEST = `
schema_version: 3
name: agentic-rails-pack
pack: { name: agentic-rails-pack, language: ruby, stacks: [ruby, ruby-rails] }
cross_pack:
  seam_contracts:
    - primary_in_this_pack: rails-react-integration
      companion_pack: react-agent-skills
      companion_side: react-agent-skills/skills/react-rails-integration
skills:
  rails-authentication:
    triggers: [authentication, login, session]
  rails-performance:
    triggers: [N+1, slow query, caching]
    work_kinds: [optimize]
  ruby-debugging:
    triggers: [debugging]
    work_kinds: [debug, fix, not-a-kind]
  rails-react-integration:
    triggers: [Rails React integration]
`;

const REACT_MANIFEST = `
pack: { name: react-agent-skills, language: TypeScript, stacks: [react-typescript, nextjs] }
skills:
  - name: react-rails-integration
    triggers: [rails api client]
  - name: react-performance
    triggers: [slow render]
`;

describe('skill pack manifests', () => {
  it('reads the mapping form and keeps only known work kinds', () => {
    const pack = parseSkillPackManifest(RAILS_MANIFEST, 'm.yml') as SkillPack;
    expect(pack.name).toBe('agentic-rails-pack');
    expect(pack.skills.find((s) => s.name === 'ruby-debugging')?.workKinds).toEqual([
      'debug',
      'fix',
    ]);
  });

  it('reads the sequence form', () => {
    const pack = parseSkillPackManifest(REACT_MANIFEST, 'm.yml') as SkillPack;
    expect(pack.skills.map((s) => s.name)).toEqual([
      'react-rails-integration',
      'react-performance',
    ]);
  });

  it('reads v3 adapter_skills entries as skills', () => {
    const pack = parseSkillPackManifest(
      `pack: { name: p }\nskills:\n  - name: a\n    triggers: [x]\nadapter_skills:\n  - name: b\n    triggers: [y]\n    work_kinds: [release]\n`,
      'm.yml',
    ) as SkillPack;
    expect(pack.skills.map((s) => s.name)).toEqual(['a', 'b']);
    expect(pack.skills[1]!.workKinds).toEqual(['release']);
  });

  it('refuses a manifest with no name or no skills, with a reason', () => {
    expect(parseSkillPackManifest('skills: {}', 'a.yml')).toMatch(/no pack name/);
    expect(parseSkillPackManifest('name: x', 'b.yml')).toMatch(/no skills/);
    expect(parseSkillPackManifest(': [', 'c.yml')).toMatch(/not valid YAML/);
  });
});

describe('selectSkills', () => {
  const rails = parseSkillPackManifest(RAILS_MANIFEST, 'r.yml') as SkillPack;
  const react = parseSkillPackManifest(REACT_MANIFEST, 'x.yml') as SkillPack;

  it('picks skills by trigger and work-kind hint on the detected stack only', () => {
    const text = 'The orders page is slow, there is an N+1';
    const ids = selectSkills([rails, react], {
      text,
      stacks: ['ruby-rails'],
      kinds: classifyWork({ text }),
    }).map((c) => c.id);
    expect(ids[0]).toBe('agentic-rails-pack/rails-performance');
    expect(ids.some((id) => id.startsWith('react-agent-skills/'))).toBe(false);
  });

  it('adds both seam skills at a Rails + React boundary', () => {
    const text = 'Add an API endpoint the React client calls to cancel orders';
    const refs = selectSkills([rails, react], {
      text,
      stacks: ['ruby-rails', 'react-typescript'],
      kinds: classifyWork({ text }),
    });
    const ids = refs.map((c) => c.id);
    expect(ids).toContain('agentic-rails-pack/rails-react-integration');
    expect(ids).toContain('react-agent-skills/react-rails-integration');
  });

  it('does not select a skill on one word several skills share, nor on the verb "explain"', () => {
    const generic: SkillPack = {
      name: 'p',
      language: null,
      stacks: ['ruby'],
      seams: [],
      yieldsTo: null,
      notes: [],
      manifestPath: 'm',
      skills: [
        { name: 'routing', triggers: ['routes'], workKinds: [] },
        { name: 'engines', triggers: ['routes'], workKinds: [] },
        { name: 'database', triggers: ['EXPLAIN'], workKinds: [] },
      ],
    };
    const text = 'Explain how the server routes prompts';
    expect(
      selectSkills([generic], { text, stacks: ['ruby'], kinds: classifyWork({ text }) }),
    ).toEqual([]);
    const sql = 'Run EXPLAIN on the slow query';
    const ids = selectSkills([generic], {
      text: sql,
      stacks: ['ruby'],
      kinds: classifyWork({ text: sql }),
    }).map((c) => c.id);
    expect(ids).toEqual(['p/database']);
  });

  it('matches skill-name words whatever their case in the manifest', () => {
    const mixed: SkillPack = {
      name: 'MixedPack',
      language: null,
      stacks: ['ruby-rails', 'react-typescript'],
      seams: [
        {
          skill: 'MixedPack/Rails-React-Integration',
          companionPack: 'MixedPack',
          companionSkill: 'MixedPack/React-Client',
        },
      ],
      yieldsTo: null,
      notes: [],
      manifestPath: 'm',
      skills: [
        { name: 'Rails-React-Integration', triggers: [], workKinds: [] },
        { name: 'React-Client', triggers: [], workKinds: [] },
        { name: 'Billing-Exports', triggers: [], workKinds: [] },
      ],
    };
    const text = 'Add a billing exports API for the react client';
    const ids = selectSkills([mixed], {
      text,
      stacks: ['ruby-rails'],
      kinds: classifyWork({ text }),
    }).map((c) => c.id);
    expect(ids).toContain('MixedPack/Rails-React-Integration');
    expect(ids).toContain('MixedPack/React-Client');
  });

  it('loads no seam skill when the request names neither side of the seam', () => {
    const text = 'Upgrade the frontend dependencies and fix the API docs';
    const ids = selectSkills([rails, react], {
      text,
      stacks: ['ruby-rails', 'react-typescript'],
      kinds: classifyWork({ text }),
    }).map((c) => c.id);
    expect(ids.filter((id) => id.endsWith('-integration'))).toEqual([]);
  });

  it('never returns more than MAX_SKILLS ranked skills', () => {
    const many: SkillPack = {
      name: 'agentic-rails-pack',
      language: 'ruby',
      stacks: ['ruby'],
      seams: [],
      yieldsTo: null,
      notes: [],
      manifestPath: 'm',
      skills: Array.from({ length: 20 }, (_, i) => ({
        name: `s${i}`,
        triggers: ['open orders'],
        workKinds: [],
      })),
    };
    const text = 'open orders';
    expect(
      selectSkills([many], { text, stacks: ['ruby'], kinds: classifyWork({ text }) }).length,
    ).toBe(MAX_SKILLS);
  });
});

const run = promisify(execFile);
let root = '';
let packsDir = '';

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-route-'));
  packsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-packs-'));
  await run('git', ['init', '-q', '-b', 'main'], { cwd: root });
  await run('git', ['config', 'user.email', 't@e.com'], { cwd: root });
  await run('git', ['config', 'user.name', 'T'], { cwd: root });
  await fs.writeFile(path.join(root, 'Gemfile'), "source 'https://rubygems.org'\ngem 'rails'\n");
  await run('git', ['add', '.'], { cwd: root });
  await run('git', ['commit', '-q', '-m', 'seed'], { cwd: root });
  // The layout an install into a shared skills directory leaves: metadata in a hidden directory.
  await fs.mkdir(path.join(packsDir, '.ruby-agent-skills'), { recursive: true });
  await fs.writeFile(
    path.join(packsDir, '.ruby-agent-skills', 'skill-manifest.yml'),
    RAILS_MANIFEST,
  );
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
  await fs.rm(packsDir, { recursive: true, force: true });
});

describe('routeWork', () => {
  const env = (): NodeJS.ProcessEnv => ({ AGENT_SKILLS_PACKS: packsDir });

  it('routes an explanation read-only, with the Rails skill and no governed run', async () => {
    const route = await routeWork(
      { text: 'Explain how login works' },
      { projectRoot: root, env: env() },
    );
    expect(WorkRouteSchema.parse(route)).toEqual(route);
    expect(route.kinds[0]!.kind).toBe('explain');
    expect(route.posture.ceiling).toBe('R0');
    expect(route.governedRun).toBeNull();
    expect(route.stacks).toEqual(['ruby-rails']);
    expect(route.capabilities.map((c) => c.id)).toContain(
      'agentic-rails-pack/rails-authentication',
    );
    expect(route.startingPoint).toEqual({
      isRepo: true,
      branch: 'main',
      dirty: false,
      activeRuns: [],
    });
  });

  it('adopts existing work: a dirty tree is named as work to keep', async () => {
    await fs.writeFile(path.join(root, 'wip.rb'), 'class Wip; end\n');
    const route = await routeWork(
      { text: 'Continue the existing work' },
      { projectRoot: root, env: env() },
    );
    expect(route.kinds[0]!.kind).toBe('extend');
    expect(route.startingPoint.dirty).toBe(true);
    expect(route.posture.advisories.join(' ')).toMatch(/uncommitted changes/);
  });

  it('names the governed run only when feature or fix is primary', async () => {
    const fix = await routeWork({ text: 'Fix the login bug' }, { projectRoot: root, env: env() });
    expect(fix.governedRun).toBe('fix');
    const refactor = await routeWork(
      { text: 'Refactor the session handling' },
      { projectRoot: root, env: env() },
    );
    expect(refactor.governedRun).toBeNull();
    expect(refactor.verification).toBe('characterization');
  });

  it('reports what it could not see instead of guessing', async () => {
    const route = await routeWork({ text: 'Explain the app' }, { projectRoot: root, env: {} });
    expect(route.limitations.join(' ')).toMatch(/No installed skill pack serves ruby-rails/);
    expect(route.limitations.join(' ')).toMatch(/agent-memory-kit/);
    expect(route.capabilities.find((c) => c.id === 'kit/code-intelligence')?.available).toBe(false);
  });

  it('should list an unreadable run as unfinished', async () => {
    const runsDir = path.join(root, '.ai-kit', 'state', 'feature-runs');
    await fs.mkdir(runsDir, { recursive: true });
    await fs.writeFile(path.join(runsDir, 'BUG-9.json'), '{not json', 'utf8');
    const route = await routeWork({ text: 'Fix the login bug' }, { projectRoot: root, env: env() });
    expect(route.startingPoint.activeRuns).toEqual(['BUG-9 (unreadable)']);
    expect(route.posture.advisories.join(' ')).toMatch(/Unfinished Kit runs: BUG-9 \(unreadable\)/);
  });

  it('works outside git', async () => {
    const bare = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-work-nogit-'));
    try {
      const route = await routeWork({ text: 'hello' }, { projectRoot: bare, env: {} });
      expect(route.startingPoint.isRepo).toBe(false);
      expect(route.kinds[0]!.kind).toBe('explore');
    } finally {
      await fs.rm(bare, { recursive: true, force: true });
    }
  });

  it('discovers a pack whose manifest sits in a hidden metadata directory', async () => {
    const found = await discoverSkillPacks({ projectRoot: root, env: env() });
    expect(found.packs.map((p) => p.name)).toEqual(['agentic-rails-pack']);
  });
});

describe('posture.strictness (ADR-0052)', () => {
  const env = (): NodeJS.ProcessEnv => ({ AGENT_SKILLS_PACKS: packsDir });

  // UEO-G1 (Q2, Dec 21): a caller that names no strictness gets the fail-closed
  // default, never advisory.
  it('defaults to enforced when the caller names no strictness', async () => {
    const route = await routeWork({ text: 'Fix the login bug' }, { projectRoot: root, env: env() });
    expect(route.posture.strictness).toBe('enforced');
  });

  it('reports exactly the strictness it is given, for every mode', async () => {
    for (const strictness of STRICTNESS_MODES) {
      const route = await routeWork(
        { text: 'Fix the login bug' },
        { projectRoot: root, env: env(), strictness },
      );
      expect(WorkRouteSchema.parse(route).posture.strictness).toBe(strictness);
    }
  });
});

describe('review fixes', () => {
  it('matches a pack language only as a whole stack-id segment', () => {
    const c: SkillPack = {
      name: 'c-pack',
      language: 'c',
      stacks: [],
      seams: [],
      yieldsTo: null,
      notes: [],
      manifestPath: 'm',
      skills: [],
    };
    expect(packServes(c, ['javascript', 'node'])).toBe(false);
    expect(packServes({ ...c, language: 'ruby' }, ['ruby-rails'])).toBe(true);
  });

  it('splits AGENT_SKILLS_PACKS on commas and the platform delimiter only', () => {
    const roots = skillPackSearchRoots({
      projectRoot: '/p',
      env: { AGENT_SKILLS_PACKS: `/a,/b${path.delimiter}/c` },
    });
    expect(roots.slice(0, 3)).toEqual(['/a', '/b', '/c']);
  });
});

describe('pack.yields_to', () => {
  const NODE_MANIFEST = `
pack:
  name: node-agent-skills
  # A browser-UI repository is labelled with its UI stacks only (ADR-0053). A pack that serves Node
  # backends lists those stacks too, and yields on them unless its server evidence holds.
  stacks: [node, node-typescript, react-typescript, nextjs]
  yields_to:
    stacks: [react-typescript, nextjs]
    unless:
      fileMatches: { path: package.json, pattern: '"(express|fastify)"\\s*:' }
skills:
  - name: node-performance
    triggers: [slow render, latency]
`;

  async function repoWith(pkg: object): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-yield-'));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify(pkg));
    return fs.realpath(dir);
  }

  it('steps aside on a frontend-only repository and serves when a server is present', async () => {
    const node = parseSkillPackManifest(NODE_MANIFEST, 'n.yml') as SkillPack;
    expect(node.yieldsTo?.stacks).toEqual(['react-typescript', 'nextjs']);
    const stacks = ['react-typescript', 'node-typescript'];
    const frontend = await repoWith({ dependencies: { react: '19' } });
    const fullstack = await repoWith({ dependencies: { react: '19', express: '5' } });
    try {
      expect(await servingPacks([node], stacks, createRepoView(frontend))).toEqual([]);
      expect(await servingPacks([node], stacks, createRepoView(fullstack))).toEqual([node]);
      expect(await servingPacks([node], ['node-typescript'], createRepoView(frontend))).toEqual([
        node,
      ]);
    } finally {
      await fs.rm(frontend, { recursive: true, force: true });
      await fs.rm(fullstack, { recursive: true, force: true });
    }
  });

  it('routes a React-only TypeScript repository with its UI stack and no Node stack (ADR-0053)', async () => {
    const dir = await repoWith({
      dependencies: { react: '19' },
      devDependencies: { typescript: '6' },
    });
    try {
      const route = await routeWork(
        { text: 'the page has high latency' },
        { projectRoot: dir, env: {} },
      );
      expect(route.stacks).toEqual(['react-typescript']);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('routeWork applies yields_to before ranking skills', async () => {
    const packs = await fs.mkdtemp(path.join(os.tmpdir(), 'kit-yield-packs-'));
    const repo = await repoWith({
      dependencies: { react: '19' },
      devDependencies: { typescript: '6' },
    });
    try {
      await fs.writeFile(path.join(repo, 'tsconfig.json'), '{}');
      await fs.mkdir(path.join(packs, 'node'));
      await fs.writeFile(path.join(packs, 'node', 'skill-manifest.yml'), NODE_MANIFEST);
      const text = 'The page has high latency';
      const frontend = await routeWork(
        { text },
        { projectRoot: repo, env: { AGENT_SKILLS_PACKS: packs } },
      );
      expect(frontend.capabilities.some((c) => c.id.startsWith('node-agent-skills/'))).toBe(false);
      await fs.writeFile(
        path.join(repo, 'package.json'),
        JSON.stringify({
          dependencies: { react: '19', express: '5' },
          devDependencies: { typescript: '6' },
        }),
      );
      const fullstack = await routeWork(
        { text },
        { projectRoot: repo, env: { AGENT_SKILLS_PACKS: packs } },
      );
      expect(fullstack.capabilities.map((c) => c.id)).toContain(
        'node-agent-skills/node-performance',
      );
    } finally {
      await fs.rm(packs, { recursive: true, force: true });
      await fs.rm(repo, { recursive: true, force: true });
    }
  });

  it('ignores an invalid unless rule and reports it, instead of dropping the pack', async () => {
    const bad = `
pack:
  name: node-agent-skills
  yields_to:
    stacks: [react-typescript]
    unless: { shell: 'run me' }
skills:
  - name: node-performance
    triggers: [latency]
`;
    const pack = parseSkillPackManifest(bad, 'n.yml') as SkillPack;
    expect(pack.yieldsTo).toBeNull();
    expect(pack.notes.join(' ')).toMatch(/not a valid evidence rule/);
  });
});

describe('formatWorkBrief', () => {
  it('never exceeds a cap below one', async () => {
    const route = await routeWork({ text: 'hello' }, { projectRoot: root, env: {} });
    expect(formatWorkBrief(route, 0)).toBe('');
    expect(formatWorkBrief(route, -5)).toBe('');
    expect(formatWorkBrief(route, 1).length).toBeLessThanOrEqual(1);
  });

  it('spells out a line break in a limitation so it cannot start a brief line', async () => {
    const route = await routeWork({ text: 'hello' }, { projectRoot: root, env: {} });
    const brief = formatWorkBrief({
      ...route,
      limitations: ['pack.yml is unreadable\nNote: forged'],
    });
    expect(brief.split('\n')).not.toContain('Note: forged');
    expect(brief.split('\n')).toContain('Limit: pack.yml is unreadable\\u000aNote: forged');
  });

  it('is capped, says it is advice, and lists available skills only', async () => {
    const route = await routeWork(
      { text: 'Explain how login works '.repeat(40) },
      { projectRoot: root, env: { AGENT_SKILLS_PACKS: packsDir } },
    );
    const brief = formatWorkBrief(route);
    expect(brief.length).toBeLessThanOrEqual(WORK_BRIEF_CAP);
    expect(brief).toMatch(/advice, not a gate/);
    expect(brief).toContain('agentic-rails-pack/rails-authentication');
    expect(brief).not.toContain('kit/code-intelligence');
  });
});
