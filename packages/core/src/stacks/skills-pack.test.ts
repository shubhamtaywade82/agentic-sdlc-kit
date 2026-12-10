import { describe, expect, it } from 'vitest';
import { listStackPacks } from './stack-pack.js';
import {
  NODE_SKILLS_PACK,
  OPERATOR_PERSONA_SKILLS_PACK,
  REACT_SKILLS_PACK,
  RUBY_SKILLS_PACK,
  WORKFLOW_STAGES,
  crossCuttingSkillsForStage,
  defaultSkillsPackForStack,
  listSkillsPacks,
  recommendSkillsByStage,
  recommendSkillsForStage,
  resolveSkillsPack,
  skillsPacksForStack,
} from './skills-pack.js';

const isKebab = (s: string): boolean => /^[a-z0-9][a-z0-9-]*$/.test(s);

const STACK_PACKS = [RUBY_SKILLS_PACK, NODE_SKILLS_PACK, REACT_SKILLS_PACK];

describe('Skills Packs registry', () => {
  it('resolves each external pack by id', () => {
    expect(resolveSkillsPack('ruby-agent-skills')).toBe(RUBY_SKILLS_PACK);
    expect(resolveSkillsPack('node-agent-skills')).toBe(NODE_SKILLS_PACK);
    expect(resolveSkillsPack('react-agent-skills')).toBe(REACT_SKILLS_PACK);
    expect(resolveSkillsPack('operator-persona-skills')).toBe(OPERATOR_PERSONA_SKILLS_PACK);
    expect(resolveSkillsPack('nope')).toBeUndefined();
  });

  it('lists exactly the four published packs', () => {
    expect(listSkillsPacks().map((p) => p.id)).toEqual([
      'ruby-agent-skills',
      'node-agent-skills',
      'react-agent-skills',
      'operator-persona-skills',
    ]);
  });

  it('declares measured skill counts, skills directories, and scopes', () => {
    expect(RUBY_SKILLS_PACK.skillCount).toBe(104);
    expect(NODE_SKILLS_PACK.skillCount).toBe(322);
    expect(REACT_SKILLS_PACK.skillCount).toBe(129);
    expect(OPERATOR_PERSONA_SKILLS_PACK.skillCount).toBe(2);
    for (const pack of STACK_PACKS) {
      expect(pack.skillsPath).toBe('skills');
      expect(pack.scope).toBe('stack');
    }
    // The persona pack publishes its skills at the repository root.
    expect(OPERATOR_PERSONA_SKILLS_PACK.skillsPath).toBe('.');
    expect(OPERATOR_PERSONA_SKILLS_PACK.scope).toBe('cross-cutting');
    for (const pack of listSkillsPacks()) {
      expect(pack.repository).toMatch(/^[^/]+\/[^/]+$/);
      expect(pack.url.startsWith('https://github.com/')).toBe(true);
    }
  });

  it('maps kit stack ids to their language pack plus cross-cutting packs', () => {
    expect(skillsPacksForStack('node-typescript')).toEqual([
      NODE_SKILLS_PACK,
      OPERATOR_PERSONA_SKILLS_PACK,
    ]);
    expect(skillsPacksForStack('react-typescript')).toEqual([
      REACT_SKILLS_PACK,
      OPERATOR_PERSONA_SKILLS_PACK,
    ]);
    expect(skillsPacksForStack('ruby-rails')).toEqual([
      RUBY_SKILLS_PACK,
      OPERATOR_PERSONA_SKILLS_PACK,
    ]);
    expect(skillsPacksForStack('ruby')).toEqual([RUBY_SKILLS_PACK, OPERATOR_PERSONA_SKILLS_PACK]);
    // Stacks without a published language pack still get the cross-cutting pack.
    expect(skillsPacksForStack('python')).toEqual([OPERATOR_PERSONA_SKILLS_PACK]);
    expect(skillsPacksForStack('go')).toEqual([OPERATOR_PERSONA_SKILLS_PACK]);
    // Unknown stack ids get nothing.
    expect(skillsPacksForStack('cobol')).toEqual([]);
    // The default pack stays the stack-scoped language pack, never the persona.
    expect(defaultSkillsPackForStack('node-typescript')).toBe(NODE_SKILLS_PACK);
    expect(defaultSkillsPackForStack('python')).toBeUndefined();
    expect(defaultSkillsPackForStack('go')).toBeUndefined();
    expect(defaultSkillsPackForStack('')).toBeUndefined();
  });

  it('covers every workflow stage for every known stack with valid skills', () => {
    const stacks = [
      'node-typescript',
      'react-typescript',
      'ruby-rails',
      'ruby',
      'python',
      'go',
    ];
    expect(WORKFLOW_STAGES.length).toBe(10);
    for (const stack of stacks) {
      for (const stage of WORKFLOW_STAGES) {
        const skills = recommendSkillsForStage(stack, stage);
        expect(skills.length, `${stack}/${stage}`).toBeGreaterThan(0);
        for (const skill of skills) {
          expect(isKebab(skill), `${stack}/${stage}/${skill}`).toBe(true);
        }
        expect(new Set(skills).size).toBe(skills.length);
      }
    }
  });

  it('returns empty recommendations for unknown stacks and stages', () => {
    expect(recommendSkillsForStage('cobol', 'tdd')).toEqual([]);
    expect(recommendSkillsForStage('cobol', 'release')).toEqual([]);
    expect(recommendSkillsForStage('node-typescript', 'nonexistent' as never)).toEqual([]);
    const byStage = recommendSkillsByStage('cobol');
    for (const stage of WORKFLOW_STAGES) {
      expect(byStage[stage]).toEqual([]);
    }
  });

  it('recommends the advisory persona for every stage of a language-less stack', () => {
    const byStage = recommendSkillsByStage('python');
    for (const stage of WORKFLOW_STAGES) {
      expect(byStage[stage].length).toBe(1);
    }
    expect(byStage.fix).toEqual(['operator-stoic-scientist']);
    expect(byStage.tdd).toEqual(['hyper-efficient-operator']);
  });

  it('appends the stage persona after the stack expertise on mapped stacks', () => {
    expect(recommendSkillsForStage('node-typescript', 'tdd')).toEqual([
      'node-testing',
      'node-test-isolation-engineering',
      'hyper-efficient-operator',
    ]);
    expect(recommendSkillsForStage('node-typescript', 'fix')).toEqual([
      'node-debugging',
      'node-repository-forensics',
      'operator-stoic-scientist',
    ]);
    // Investigation and evidence stages get the scientist; the rest get the operator.
    expect(crossCuttingSkillsForStage(OPERATOR_PERSONA_SKILLS_PACK, 'verify')).toEqual([
      'operator-stoic-scientist',
    ]);
    expect(crossCuttingSkillsForStage(OPERATOR_PERSONA_SKILLS_PACK, 'review')).toEqual([
      'hyper-efficient-operator',
    ]);
    expect(crossCuttingSkillsForStage(OPERATOR_PERSONA_SKILLS_PACK, 'nonsense' as never)).toEqual(
      [],
    );
  });

  it('keeps each cross-cutting pack as the sole owner of its advisory stage map', () => {
    // The stage map lives on the pack's registry entry, so show/recommend can
    // never render one cross-cutting pack's map for another.
    const map = OPERATOR_PERSONA_SKILLS_PACK.advisoryStageSkills!;
    for (const stage of WORKFLOW_STAGES) {
      expect(map[stage].length, `${stage}`).toBeGreaterThan(0);
      expect(crossCuttingSkillsForStage(OPERATOR_PERSONA_SKILLS_PACK, stage)).toEqual(map[stage]);
    }
    // Investigation/evidence stages route to the scientist, the rest to the operator.
    expect(map.fix).toEqual(['operator-stoic-scientist']);
    expect(map.verify).toEqual(['operator-stoic-scientist']);
    expect(map.tdd).toEqual(['hyper-efficient-operator']);
    // Stack packs carry no advisory map at all.
    for (const pack of STACK_PACKS) {
      expect(pack.advisoryStageSkills).toBeUndefined();
      expect(crossCuttingSkillsForStage(pack, 'tdd')).toEqual([]);
    }
  });

  it('keeps the stack registry the single unknown-stack authority for both lookups', () => {
    // skillsPacksForStack and defaultSkillsPackForStack share the same
    // resolveStackPack gate, so they cannot drift apart: for every stack the
    // core registry knows, the stack-scoped pack returned by the former is
    // exactly the latter's default; for ids outside the registry, both return
    // nothing (an orphaned STACK_TO_PACK key serves no pack anywhere).
    for (const stack of listStackPacks()) {
      const pack = skillsPacksForStack(stack.id).find((p) => p.scope === 'stack');
      expect(pack, stack.id).toBe(defaultSkillsPackForStack(stack.id));
    }
    expect(skillsPacksForStack('cobol')).toEqual([]);
    expect(defaultSkillsPackForStack('cobol')).toBeUndefined();
  });

  it('maps the kit TDD loop onto pack TDD and review skills', () => {
    expect(recommendSkillsForStage('ruby-rails', 'tdd')).toContain('ruby-tdd-refactoring');
    expect(recommendSkillsForStage('node-typescript', 'tdd')).toContain('node-testing');
    expect(recommendSkillsForStage('react-typescript', 'tdd')).toContain(
      'react-testing-engineering',
    );
    expect(recommendSkillsForStage('node-typescript', 'review')).toContain('node-code-review');
    expect(recommendSkillsForStage('ruby-rails', 'review')).toEqual(
      expect.arrayContaining(['ai-code-review', 'change-review', 'stack-minimality-review', 'rubocop']),
    );
    expect(recommendSkillsForStage('ruby', 'review')).toEqual(
      expect.arrayContaining(['change-review', 'stack-minimality-review', 'rubocop']),
    );
    expect(recommendSkillsForStage('ruby-rails', 'release')).toContain('rails-release-engineering');
    expect(recommendSkillsForStage('ruby-rails', 'develop')).toEqual(
      expect.arrayContaining([
        'ruby-clean-code',
        'rails-architecture',
        'rails-active-record',
        'ruby-domain-modeling',
        'stack-minimality',
        'hyper-efficient-operator',
      ]),
    );
  });
});
