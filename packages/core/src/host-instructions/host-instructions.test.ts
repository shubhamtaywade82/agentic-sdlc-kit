// packages/core/src/host-instructions/host-instructions.test.ts
import { describe, expect, it } from 'vitest';
import { auditCommandBody } from './procedure.js';
import {
  BLOCK_BEGIN,
  DEFAULT_SCOPE,
  HOST_IDS,
  inspectManaged,
  planHostTargets,
  protocolBlock,
  stripBlock,
  upsertBlock,
  withTrailer,
  type HostScope,
} from './index.js';

describe('protocolBlock', () => {
  it('encodes the gates the kit actually enforces', () => {
    const t = protocolBlock('codex');
    expect(t).toContain('KIT_HOST=codex');
    expect(t).toContain('kit next --json');
    expect(t).toContain('run.completed');
    expect(t).toContain('assertion');
    expect(t).toContain('kit journal <ID> --verify');
  });

  it('asks for capability discovery before the spec and a duplication check at review', () => {
    const t = protocolBlock('codex');
    expect(t).toContain('## Reuse Decisions');
    expect(t).toContain('kit_code_context');
    expect(t).toContain('kit_code_changed_impact');
  });

  it('KIT-027: drives the loop through the kit_workflow MCP tool when the host has it', () => {
    const t = protocolBlock('claude-code');
    expect(t).toContain("kit_workflow({ featureId: <ID>, operation: 'start' })");
    expect(t).toContain('nextTool');
    expect(t).toContain("operation: 'status'");
    expect(t).toContain("operation: 'finalize'");
    // MCP-first: the tool comes before the CLI loop in the text.
    expect(t.indexOf('kit_workflow')).toBeLessThan(t.indexOf('kit next --json'));
  });

  it('KIT-027: keeps the CLI loop for hosts without the kit MCP tools', () => {
    const t = protocolBlock('aider');
    expect(t).toMatch(/[Ww]ithout the kit_workflow tool/);
    expect(t).toContain('kit next --json');
    expect(t).toContain('nextInvocation');
  });

  it('KIT-027: a baseline is the kit\'s own check, never agent work', () => {
    const t = protocolBlock('codex');
    expect(t).toContain('task.baseline');
  });

  it('routes defects through the gated engine and never says kit fix is unsafe', () => {
    const t = protocolBlock('codex');
    expect(t).toContain('`kit fix BUG-NNN <phase>` is the same engine');
    expect(t).not.toContain('Do not use `kit fix`');
  });

  it('a rejection with a recovery hint is retried, not reported back as a stop', () => {
    for (const host of HOST_IDS) {
      const text = protocolBlock(host);
      expect(text, host).not.toContain('On ANY rejection: stop');
      expect(text, host).toContain('recoveryHint');
      expect(text, host).toContain('blockingQuestions');
      expect(text, host).toMatch(/with neither, stop and\s+report the reason/);
      expect(text, host).toMatch(/never ask whether to continue/i);
    }
  });

  it('APPR-001: maps each host to its native question tool and keeps approvals in-session', () => {
    const expected: Record<string, string> = {
      'claude-code': 'AskUserQuestion',
      agy: 'ask_question',
      opencode: 'question',
      cursor: 'structured options in chat',
      codex: 'structured options in chat',
      gemini: 'structured options in chat',
      aider: 'structured options in chat',
    };
    for (const host of HOST_IDS) {
      const text = protocolBlock(host);
      expect(text, host).toContain(expected[host]!);
      expect(text, host).toContain('kit_elicit');
      expect(text, host).toContain('kit_admin_action');
      expect(text, host).toMatch(/never assume an\s+answer or send the user to a separate terminal/);
      expect(text, host).not.toMatch(/run (?:it|this|that) in (?:a |their )?(?:separate|own) terminal/i);
    }
  });

  it('APPR-001: a form the host cannot show becomes a line the user types here, never an answer from the agent', () => {
    for (const host of HOST_IDS) {
      const text = protocolBlock(host);
      expect(text, host).toContain('If a tool returns `route`');
      expect(text, host).toContain('never answer for them');
      // Only OpenCode has the relay, so advising it elsewhere sends the agent into a refusal.
      if (!['opencode', 'cursor', 'agy'].includes(host)) expect(text, host).not.toContain('kit_submit_approval');
    }
  });

  it('waits for the user: no timeout, dismissal or unshown question lets the agent choose', () => {
    for (const host of HOST_IDS) {
      const text = protocolBlock(host);
      expect(text, host).toContain('with a recommended option first');
      expect(text, host).toMatch(/A recommended option is not an answer until the\s+user picks it/);
      expect(text, host).toMatch(/no answer, is dismissed or cancelled, or cannot be shown, stop/);
      expect(text, host).toMatch(/even when the host says to continue without an answer/);
      expect(text, host).not.toMatch(/within \d+\s?s\b|record it as an\s+assumption/);
    }
  });

  it('tells OpenCode to ask the question itself, and to pass on only what the user picked', () => {
    const text = protocolBlock('opencode');
    expect(text).toMatch(/If a result has `interaction`, ask its questions with `question`, word for word/);
    expect(text).toMatch(/only what the user\s+picked or typed to `kit_submit_approval`/);
    expect(text).toMatch(/`route` and no `interaction`/);
  });

  it.each([
    ['cursor', '`AskQuestion`'],
    ['agy', '`ask_question`'],
  ])('tells %s to ask the question itself when no form can be shown', (host, tool) => {
    const text = protocolBlock(host);
    expect(text).toContain(`ask its questions with ${tool}`);
    expect(text).toContain('`kit_submit_approval`');
    expect(text).toContain('multiSelect');
  });

  it('APPR-001: includes Codex MCP config guidance for ~/.codex/config.toml', () => {
    const targets = planHostTargets('codex', 'user')!;
    expect(targets[0]!.content).toContain('.codex/config.toml');
    expect(targets[0]!.content).toContain('[mcp_servers.kit]');
  });
});

describe('planHostTargets', () => {
  it('every host has a surface at its default scope, with its own identity', () => {
    for (const host of HOST_IDS) {
      const targets = planHostTargets(host, DEFAULT_SCOPE[host]);
      expect(targets, host).not.toBeNull();
      for (const t of targets!) expect(t.content).toContain(`KIT_HOST=${host}`);
    }
  });

  it('refuses scopes a host has no surface for', () => {
    expect(planHostTargets('cursor', 'user')).toBeNull();
    expect(planHostTargets('aider', 'user')).toBeNull();
  });

  it('agy supports project-scoped workspace skills and opencode uses managed instruction blocks', () => {
    const agyProj = planHostTargets('agy', 'project')!;
    expect(agyProj.map((t) => t.path)).toEqual(['.agents/skills/agentic-sdlc-kit/SKILL.md']);
    expect(planHostTargets('opencode', 'user')![0]!.path).toBe('.config/opencode/AGENTS.md');
    expect(planHostTargets('opencode', 'project')![0]!.path).toBe('AGENTS.md');
  });

  it('claude-code ships three slash commands and one skill, relative paths only', () => {
    const t = planHostTargets('claude-code', 'user')!;
    expect(t.map((x) => x.path).sort()).toEqual([
      '.claude/commands/kit-feature.md',
      '.claude/commands/kit-fix.md',
      '.claude/commands/kit-resume.md',
      '.claude/skills/agentic-sdlc-kit/SKILL.md',
    ]);
    for (const x of t) expect(x.path.startsWith('/')).toBe(false);
  });

  it('cursor rule is always-apply and shared-file hosts use blocks', () => {
    const cursor = planHostTargets('cursor', 'project')![0]!;
    expect(cursor.content.startsWith('---\ndescription:')).toBe(true);
    expect(cursor.content).toContain('alwaysApply: true');
    for (const h of ['codex', 'gemini', 'opencode', 'aider'] as const) {
      const scope: HostScope = DEFAULT_SCOPE[h];
      expect(planHostTargets(h, scope)![0]!.mode).toBe('block');
    }
  });
});

describe('managed whole files', () => {
  it('detects absent, unmodified, modified and foreign', () => {
    const body = withTrailer('hello\nworld');
    expect(inspectManaged(null)).toBe('absent');
    expect(inspectManaged(body)).toBe('unmodified');
    expect(inspectManaged(body.replace('hello', 'HELLO'))).toBe('modified');
    expect(inspectManaged('my own notes\n')).toBe('foreign');
  });
});

describe('managed blocks', () => {
  it('preserves user text, replaces in place, and is idempotent', () => {
    const first = upsertBlock('# Mine\nkeep me\n', 'v1');
    expect(first).toContain('keep me');
    const second = upsertBlock(first, 'v2');
    expect(second).toContain('v2');
    expect(second).not.toContain('v1');
    expect(second.split(BLOCK_BEGIN).length - 1).toBe(1);
    expect(upsertBlock(second, 'v2')).toBe(second);
    expect(stripBlock(second).trim()).toBe('# Mine\nkeep me');
  });

  it('creates the file content when none exists', () => {
    expect(upsertBlock(null, 'x')).toContain(BLOCK_BEGIN);
  });
});

describe('kit-maintainer audit commands', () => {
  it('are planned for claude-code only when the maintainer option is set', () => {
    const plain = planHostTargets('claude-code', 'user')!.map((t) => t.path);
    expect(plain).not.toContain('.claude/commands/kit-audit-spec.md');

    const maintainer = planHostTargets('claude-code', 'user', { maintainer: true })!.map(
      (t) => t.path,
    );
    expect(maintainer).toContain('.claude/commands/kit-audit-spec.md');
    expect(maintainer).toContain('.claude/commands/kit-audit-tokens.md');
    expect(maintainer.length).toBe(plain.length + 2);
  });

  it('other hosts ignore the maintainer option', () => {
    const plain = planHostTargets('codex', 'user')!.map((t) => t.path);
    const maintainer = planHostTargets('codex', 'user', { maintainer: true })!.map((t) => t.path);
    expect(maintainer).toEqual(plain);
  });

  it('the command body delegates to kit audit prompt and says it is read-only', () => {
    const body = auditCommandBody('tokens');
    expect(body).toContain('kit audit prompt tokens');
    expect(body).toContain('read-only');
    expect(body).not.toContain('docs/audits');
  });
});
