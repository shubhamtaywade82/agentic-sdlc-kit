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
import { withTrailer } from './managed.js';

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

/** Cursor reads the rules file for the protocol and `.cursor/mcp.json` for the kit's tools (when the CLI resolved them). */
function cursorTargets(options: PlanOptions): HostTarget[] {
  const rules = file('.cursor/rules/sdlc.mdc', CURSOR_FRONTMATTER + protocolBlock('cursor'));
  return options.kitMcp ? [rules, kitMcpTarget('.cursor/mcp.json', options.kitMcp)] : [rules];
}

/** `.mcp.json` is project-level, so the kit entry attaches only to the project-scope install. */
function claudeCodeTargets(scope: HostScope, options: PlanOptions): HostTarget[] {
  const base = claudeCode(options.maintainer === true);
  return scope === 'project' && options.kitMcp
    ? [...base, kitMcpTarget('.mcp.json', options.kitMcp)]
    : base;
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
      return [block(scope === 'user' ? '.codex/AGENTS.md' : 'AGENTS.md', protocolBlock('codex'))];
    case 'gemini':
      return geminiTargets(scope, options);
    case 'opencode':
      return [
        block(
          scope === 'user' ? '.config/opencode/AGENTS.md' : 'AGENTS.md',
          protocolBlock('opencode'),
        ),
      ];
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
