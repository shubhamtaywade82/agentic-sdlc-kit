// packages/cli/src/application/rule-adapters/process.ts
//
// Runs one external tool for a rule adapter, through the core's bounded runner: argv with no
// shell, a hard timeout that terminates the whole process group, and a cap on captured output.
// A tool that is not installed is reported as such, never as a clean run.

import path from 'node:path';
import { promises as fs } from 'node:fs';
import { runToSettlement, type RunOutcome } from '@agentic-sdlc-kit/core';

export function toolPath(projectRoot: string, name: string): string {
  // A project-local binary (node_modules/.bin) is the one the project's own scripts use.
  return path.join(projectRoot, 'node_modules', '.bin', name);
}

/** The executable to run: the project-local one when it exists, else the name on PATH. */
export async function resolveTool(projectRoot: string, name: string): Promise<string> {
  try {
    await fs.access(toolPath(projectRoot, name));
    return toolPath(projectRoot, name);
  } catch {
    return name;
  }
}

export function runTool(
  file: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
  maxOutputBytes: number,
): Promise<RunOutcome> {
  return runToSettlement(file, args, cwd, timeoutMs, maxOutputBytes);
}

/** Readable tail of tool output for an error detail. */
export function tail(text: string, max = 400): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `…${trimmed.slice(-max)}` : trimmed;
}

export const CHUNK_SIZE = 200;

export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
