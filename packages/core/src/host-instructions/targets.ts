// packages/core/src/host-instructions/targets.ts
//
// Where each host reads its standing instructions. Pure data + rendering:
// no filesystem access (the CLI applies targets).

import {
  auditCommandBody,
  featurePrompt,
  fixPrompt,
  protocolBlock,
  resumePrompt,
  skillBody,
} from './procedure.js';
import { withCodeTrailer, withTrailer } from './managed.js';

export const HOST_IDS = [
  'claude-code',
  'codex',
  'cursor',
  'agy',
  'gemini',
  'opencode',
  'aider',
] as const;
export type HostId = (typeof HOST_IDS)[number];
export type HostScope = 'user' | 'project';

export interface HostTarget {
  /** Relative to the home directory (user scope) or the project root (project scope). */
  readonly path: string;
  /**
   * `file`: owned whole file. `block`: managed block inside a shared file. `mcp-server`: one entry under
   * `mcpServers` in a JSON file that other servers also use; `content` is that entry as JSON.
   */
  readonly mode: 'file' | 'block' | 'mcp-server';
  readonly content: string;
  /** Key under `mcpServers` for `mcp-server` targets. */
  readonly serverId?: string;
  /**
   * Object path the `mcp-server` entry sits under, for hosts that nest it (OpenCode: `mcp` then `servers`).
   * Default: `["mcpServers"]`.
   */
  readonly keyPath?: readonly string[];
}

/** An MCP server launch entry, as hosts read it from their config. */
export interface McpServerEntry {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

export const isHostId = (v: string): v is HostId => (HOST_IDS as readonly string[]).includes(v);

const file = (p: string, body: string): HostTarget => ({
  path: p,
  mode: 'file',
  content: withTrailer(body),
});
const block = (p: string, body: string): HostTarget => ({ path: p, mode: 'block', content: body });

export interface PlanOptions {
  /**
   * Also install the kit-maintainer commands (`/kit-audit-spec`, `/kit-audit-tokens`). They print the audit prompts
   * from this repository's docs/audits, so they are useful only inside the kit repository. Opt-in for that reason.
   */
  readonly maintainer?: boolean;
  /**
   * The kit's own MCP server entry for Cursor, which depends on this machine (absolute kit path, PATH). The CLI
   * resolves it and passes it in, so the planner stays free of filesystem and environment access.
   */
  readonly kitMcp?: McpServerEntry;
  /**
   * Absolute path of the kit's OpenCode guard module (sdlc-guard/opencode/guard.ts in the CLI install). When set,
   * OpenCode gets a one-line plugin that re-exports it, so tool calls pass through the kit's policies. The CLI
   * resolves it; the planner does no filesystem access.
   */
  readonly opencodeGuard?: string;
}

function claudeCode(maintainer: boolean): HostTarget[] {
  const dir = '.claude';
  const base = [
    file(`${dir}/commands/kit-feature.md`, featurePrompt()),
    file(`${dir}/commands/kit-fix.md`, fixPrompt()),
    file(`${dir}/commands/kit-resume.md`, resumePrompt()),
    file(`${dir}/skills/agentic-sdlc-kit/SKILL.md`, skillBody('claude-code', 'agentic-sdlc-kit')),
  ];
  if (!maintainer) return base;
  return [
    ...base,
    file(`${dir}/commands/kit-audit-spec.md`, auditCommandBody('spec')),
    file(`${dir}/commands/kit-audit-tokens.md`, auditCommandBody('tokens')),
  ];
}

const CURSOR_FRONTMATTER = [
  '---',
  'description: agentic-sdlc-kit SDLC protocol',
  'alwaysApply: true',
  '---',
  '',
].join('\n');

/** The kit's entry in a project MCP config. Other servers in that file are kept when it is applied. */
const kitMcpTarget = (p: string, entry: McpServerEntry): HostTarget => ({
  path: p,
  mode: 'mcp-server',
  serverId: 'kit',
  content: JSON.stringify(entry),
});

/**
 * Cursor project commands are plain Markdown at `.cursor/commands/<name>.md` (cursor.com/changelog/1-6). The
 * Claude-only frontmatter is dropped. Cursor's argument placeholder is not documented, so the body names the
 * argument in words before using `$ARGUMENTS`. Cursor's help also links a "migrate commands to skills" page, so
 * this location may move; that is recorded as unverified in B-10.
 */
const cursorCommand = (md: string): string =>
  [
    'Arguments: the text typed after the command name, referred to below as $ARGUMENTS.',
    '',
    md.replace(/^---\n[\s\S]*?\n---\n/, ''),
  ].join('\n');

/**
 * Cursor reads the rules file for the protocol, `.cursor/mcp.json` for the kit's tools (when the CLI resolved them),
 * and three project commands. User scope has no Cursor target: `~/.cursor/commands` is only a forum claim.
 */
function cursorTargets(options: PlanOptions): HostTarget[] {
  const rules = file('.cursor/rules/sdlc.mdc', CURSOR_FRONTMATTER + protocolBlock('cursor'));
  const commands = [
    file('.cursor/commands/kit-feature.md', cursorCommand(featurePrompt('cursor'))),
    file('.cursor/commands/kit-fix.md', cursorCommand(fixPrompt('cursor'))),
    file('.cursor/commands/kit-resume.md', cursorCommand(resumePrompt('cursor'))),
  ];
  const mcp = options.kitMcp ? [kitMcpTarget('.cursor/mcp.json', options.kitMcp)] : [];
  return [rules, ...commands, ...mcp];
}

/** `.mcp.json` is project-level, so the kit entry attaches only to the project-scope install. */
function claudeCodeTargets(scope: HostScope, options: PlanOptions): HostTarget[] {
  const base = claudeCode(options.maintainer === true);
  if (!options.kitMcp) return base;
  // Project scope: .mcp.json at the project root. User scope: ~/.claude.json
  // top-level mcpServers, so the kit MCP server is available across projects.
  const mcpPath = scope === 'project' ? '.mcp.json' : '.claude.json';
  return [...base, kitMcpTarget(mcpPath, options.kitMcp)];
}

function agyTargets(scope: HostScope, options: PlanOptions): HostTarget[] {
  if (scope === 'project') {
    return [file('.agents/skills/agentic-sdlc-kit/SKILL.md', skillBody('agy', 'agentic-sdlc-kit'))];
  }
  const skill = file(
    '.gemini/skills/agentic-sdlc-kit/SKILL.md',
    skillBody('agy', 'agentic-sdlc-kit'),
  );
  if (!options.kitMcp) return [skill];
  return [
    skill,
    kitMcpTarget('.gemini/antigravity-cli/mcp_config.json', options.kitMcp),
    kitMcpTarget('.gemini/config/mcp_config.json', options.kitMcp),
  ];
}

function geminiTargets(scope: HostScope, options: PlanOptions): HostTarget[] {
  const rules = block(
    scope === 'user' ? '.gemini/GEMINI.md' : 'GEMINI.md',
    protocolBlock('gemini'),
  );
  return options.kitMcp ? [rules, kitMcpTarget('.gemini/settings.json', options.kitMcp)] : [rules];
}

/**
 * OpenCode reads Markdown commands from `commands/` and MCP servers from `mcp.servers` in opencode.json. The Claude-only
 * `argument-hint` key is dropped: OpenCode's documented frontmatter is description, agent, model, subagent and subtask.
 */
const opencodeCommand = (md: string): string => md.replace(/^argument-hint:.*\n/m, '');

/** The kit's entry in OpenCode's own shape: `type: "local"`, `command` as an argv array, env under `environment`. */
const opencodeMcpTarget = (p: string, entry: McpServerEntry): HostTarget => ({
  path: p,
  mode: 'mcp-server',
  serverId: 'kit',
  keyPath: ['mcp', 'servers'],
  content: JSON.stringify({
    type: 'local',
    command: [entry.command, ...entry.args],
    ...(Object.keys(entry.env).length > 0 ? { environment: entry.env } : {}),
  }),
});

/** The instruction block stays first (existing path contract); commands, MCP and guard are project- or user-scoped. */
function opencodeTargets(scope: HostScope, options: PlanOptions): HostTarget[] {
  const dir = scope === 'user' ? '.config/opencode/commands' : '.opencode/commands';
  const instructions = block(
    scope === 'user' ? '.config/opencode/AGENTS.md' : 'AGENTS.md',
    protocolBlock('opencode'),
  );
  const commands = [
    file(`${dir}/kit-feature.md`, opencodeCommand(featurePrompt('opencode'))),
    file(`${dir}/kit-fix.md`, opencodeCommand(fixPrompt('opencode'))),
    file(`${dir}/kit-resume.md`, opencodeCommand(resumePrompt('opencode'))),
  ];
  const mcpPath = scope === 'user' ? '.config/opencode/opencode.json' : 'opencode.json';
  const mcp = options.kitMcp ? [opencodeMcpTarget(mcpPath, options.kitMcp)] : [];
  const guard = options.opencodeGuard
    ? [
        {
          path: scope === 'user' ? '.config/opencode/plugin/kit-guard.ts' : '.opencode/plugin/kit-guard.ts',
          mode: 'file' as const,
          content: withCodeTrailer(
            [
              `export { KitGuard } from ${JSON.stringify(options.opencodeGuard)};`,
              '// Installed by `kit host install opencode`: routes every OpenCode tool call through the kit guard.',
            ].join('\n'),
          ),
        },
      ]
    : [];
  return [instructions, ...commands, ...mcp, ...guard];
}

function codexTargets(scope: HostScope, options: PlanOptions): HostTarget[] {
  const entry = options.kitMcp ?? { command: 'kit', args: ['mcp'], env: {} };
  const argsToml = entry.args.map((a) => JSON.stringify(a)).join(', ');
  const mcpNote = [
    '',
    'Codex MCP config (`~/.codex/config.toml`):',
    '```toml',
    '[mcp_servers.kit]',
    `command = ${JSON.stringify(entry.command)}`,
    `args = [${argsToml}]`,
    '```',
  ].join('\n');
  return [block(scope === 'user' ? '.codex/AGENTS.md' : 'AGENTS.md', protocolBlock('codex') + '\n' + mcpNote)];
}

/** Returns null when the host has no instruction surface at that scope. */
export function planHostTargets(
  host: HostId,
  scope: HostScope,
  options: PlanOptions = {},
): HostTarget[] | null {
  switch (host) {
    case 'claude-code':
      return claudeCodeTargets(scope, options);
    case 'codex':
      return codexTargets(scope, options);
    case 'gemini':
      return geminiTargets(scope, options);
    case 'opencode':
      return opencodeTargets(scope, options);
    case 'agy':
      return agyTargets(scope, options);
    case 'cursor':
      return scope === 'project' ? cursorTargets(options) : null;
    case 'aider':
      return scope === 'project' ? [block('CONVENTIONS.md', protocolBlock('aider'))] : null;
  }
}

/** Default scope per host: user where the host has a global surface, else project. */
export const DEFAULT_SCOPE: Record<HostId, HostScope> = {
  'claude-code': 'user',
  codex: 'user',
  gemini: 'user',
  opencode: 'user',
  agy: 'user',
  cursor: 'project',
  aider: 'project',
};
