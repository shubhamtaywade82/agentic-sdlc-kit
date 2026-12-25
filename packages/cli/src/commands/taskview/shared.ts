// packages/cli/src/commands/taskview/shared.ts
//
// Shared parsing and output helpers for the `kit taskview` subcommands:
// positive integer ids, refusal formatting, and control-safe JSON output.

import { escapeJsonFormatting } from '@agentic-sdlc-kit/core';
import type { CommandContext, CommandResult } from '../types.js';

export function positiveInt(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

export function refuse(ctx: CommandContext, message: string, exitCode: number): CommandResult {
  ctx.stderr(`kit taskview: ${message}\n`);
  return { exitCode, message };
}

export function writeJson(value: unknown): string {
  return `${escapeJsonFormatting(JSON.stringify(value, null, 2))}\n`;
}

export interface ParsedFlags {
  readonly json: boolean;
  readonly words: readonly string[];
}

/** Parse positional words and the boolean flags a subcommand accepts. */
export function parseFlags(
  argv: readonly string[],
  allowed: readonly string[],
): ParsedFlags | string {
  const words: string[] = [];
  const flags = new Set<string>();
  for (const arg of argv) {
    if (!arg.startsWith('-')) words.push(arg);
    else if (allowed.includes(arg)) flags.add(arg);
    else return `unknown option ${arg}`;
  }
  return { json: flags.has('--json'), words };
}
