// packages/cli/src/commands/code.ts
//
// `kit code <tool> [--args <json>] [--project <dir>]`: the machine-readable entry point to the
// code-intelligence tools (kit_code_*) for a host that runs the kit as a command, such as the Mods
// RFE Explorer. It prints one JSON object on stdout and adds no logic of its own. It calls the same
// agent tool the MCP server serves, so input validation, provider selection, fail-open and freshness
// rules are the kit's, not the caller's.
//
// stdout: {"ok":true,"tool":"search","result":<envelope>} on success, or
//         {"ok":false,"tool":"search","error":"..."} when the tool fails.
// Exit codes: 0 ok, 1 the tool failed, 2 usage error (nothing was run).

import path from 'node:path';
import { AGENT_TOOL_NAMES } from '@agentic-sdlc-kit/contracts';
import { callAgentTool } from '../application/agent-tools/dispatch.js';
import type { Command, CommandContext, CommandResult } from './types.js';

const PREFIX = 'kit_code_';
export const CODE_TOOLS: readonly string[] = AGENT_TOOL_NAMES.filter((n) => n.startsWith(PREFIX)).map((n) =>
  n.slice(PREFIX.length),
);

const USAGE = [
  'Usage: kit code <tool> [--args <json>] [--project <dir>]',
  `       tools: ${CODE_TOOLS.join(', ')}`,
  '       --args is one JSON object for the tool input; --project defaults to the working directory.',
  '',
].join('\n');

export interface CodeInvocation {
  readonly tool: string;
  readonly args: unknown;
  readonly project: string | undefined;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

function readFlags(rest: readonly string[]): Parsed<{ args?: string; project?: string }> {
  const values: { args?: string; project?: string } = {};
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i];
    const value = rest[i + 1];
    if (name !== '--args' && name !== '--project') return fail(`unknown argument: ${name ?? '(none)'}`);
    if (value === undefined || value.startsWith('--')) return fail(`${name} needs a value`);
    if (name === '--args') values.args = value;
    else values.project = value;
  }
  return { ok: true, value: values };
}

function parseArgsJson(text: string | undefined): Parsed<unknown> {
  if (text === undefined) return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return fail('--args must be a JSON value');
  }
}

// Parses everything after `kit code`. Unknown tools, unknown flags and invalid JSON are usage errors, never guesses.
export function parseCodeArgv(argv: readonly string[]): Parsed<CodeInvocation> {
  const [tool, ...rest] = argv;
  if (tool === undefined || !CODE_TOOLS.includes(tool)) {
    return fail(`unknown or missing code tool: ${tool ?? '(none)'}`);
  }
  const flags = readFlags(rest);
  if (!flags.ok) return flags;
  const args = parseArgsJson(flags.value.args);
  if (!args.ok) return args;
  return { ok: true, value: { tool, args: args.value, project: flags.value.project } };
}

async function runTool(ctx: CommandContext, inv: CodeInvocation): Promise<CommandResult> {
  const projectRoot = path.resolve(ctx.cwd, inv.project ?? '.');
  const res = await callAgentTool(`${PREFIX}${inv.tool}`, inv.args, { projectRoot });
  if (!res.ok) {
    ctx.stdout(`${JSON.stringify({ ok: false, tool: inv.tool, error: res.error })}\n`);
    return { exitCode: 1, message: res.error };
  }
  ctx.stdout(`${JSON.stringify({ ok: true, tool: inv.tool, result: res.value })}\n`);
  return { exitCode: 0 };
}

export const codeCommand: Command = {
  name: 'code',
  summary: 'Query code intelligence as one JSON object: kit code <tool> [--args <json>].',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const first = ctx.argv[0];
    if (first === '--help' || first === '-h') {
      ctx.stdout(USAGE);
      return { exitCode: 0 };
    }
    const parsed = parseCodeArgv(ctx.argv);
    if (!parsed.ok) {
      ctx.stderr(`kit code: ${parsed.message}\n${USAGE}`);
      return { exitCode: 2, message: parsed.message };
    }
    return runTool(ctx, parsed.value);
  },
};
