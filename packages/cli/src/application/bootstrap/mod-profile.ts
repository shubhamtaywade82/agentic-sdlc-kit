// packages/cli/src/application/bootstrap/mod-profile.ts
//
// Applies an agentic-mods preset in Claude Code. agentic-mods owns the preset
// lists (ADR-ECO-003), so they are read from its installed marketplace and the
// Kit keeps no copy. Mods outside the preset are never turned off: the Kit keeps
// no record of what it installed, so it cannot tell a person's own choices from
// its own.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { escapeControls } from '../../output/index.js';

const MARKETPLACE = 'agentic-mods';
// Preset and mod names become file names and `claude` arguments: no path parts, no leading dash.
const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Runs `claude` with the given arguments and returns its stdout; throws when it fails. */
export type ClaudeRunner = (args: readonly string[]) => string;

export class ModProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModProfileError';
  }
}

export interface ModProfileResult {
  readonly installed: readonly string[];
  readonly enabled: readonly string[];
  readonly unchanged: readonly string[];
}

const runClaude: ClaudeRunner = (args) => {
  try {
    return execFileSync('claude', [...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (cause) {
    throw new ModProfileError(
      `claude ${args.join(' ')} failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }
};

type JsonEntry = { readonly [key: string]: unknown } | null;

/** The JSON list a `claude ... --json` command prints. */
function claudeList(run: ClaudeRunner, args: readonly string[]): readonly JsonEntry[] {
  const out = run(args);
  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    throw new ModProfileError(`claude ${args.join(' ')} did not print JSON`);
  }
  if (!Array.isArray(parsed))
    throw new ModProfileError(`claude ${args.join(' ')} did not print a JSON list`);
  return parsed as JsonEntry[];
}

/** The presets folder of the installed agentic-mods marketplace. */
export function presetsDir(run: ClaudeRunner = runClaude): string {
  const marketplaces = claudeList(run, ['plugin', 'marketplace', 'list', '--json']);
  const location = marketplaces.find((m) => m?.name === MARKETPLACE)?.installLocation;
  if (typeof location !== 'string') {
    throw new ModProfileError(
      `the ${MARKETPLACE} marketplace is not added: run \`claude plugin marketplace add shubhamtaywade82/agentic-mods\``,
    );
  }
  // A relative location would resolve against the repository being bootstrapped, not the marketplace.
  if (!path.isAbsolute(location)) {
    throw new ModProfileError(
      escapeControls(
        `the ${MARKETPLACE} marketplace location ${JSON.stringify(location)} is not absolute`,
      ),
    );
  }
  return path.join(location, 'presets');
}

/** The preset names a presets folder offers, sorted. */
export function availablePresets(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
}

/** The mods a preset lists; throws for an unknown preset or a malformed list. */
export function loadPreset(dir: string, preset: string): readonly string[] {
  const available = availablePresets(dir);
  if (!SAFE_NAME.test(preset) || !available.includes(preset)) {
    throw new ModProfileError(
      escapeControls(
        `unknown preset '${preset}'; ${MARKETPLACE} offers: ${available.join(', ') || 'none'}`,
      ),
    );
  }
  const file = path.join(dir, `${preset}.json`);
  let mods: unknown;
  try {
    mods = (JSON.parse(readFileSync(file, 'utf8')) as { mods?: unknown }).mods;
  } catch (cause) {
    throw new ModProfileError(
      escapeControls(
        `cannot read preset ${file}: ${cause instanceof Error ? cause.message : String(cause)}`,
      ),
    );
  }
  if (
    !Array.isArray(mods) ||
    !mods.every((mod) => typeof mod === 'string' && SAFE_NAME.test(mod))
  ) {
    throw new ModProfileError(escapeControls(`preset ${file} has no valid "mods" list`));
  }
  return mods as string[];
}

/**
 * The preset named after a detected stack, or after the stack's framework part (`<language>-<framework>` gives `<framework>`);
 * `essential` when none is offered. Later stacks win: the scanner lists Node first, and in a repository that
 * also has another stack the package.json usually serves only its frontend.
 */
export function presetForStacks(stacks: readonly string[], available: readonly string[]): string {
  for (const stack of [...stacks].reverse()) {
    const match = [stack, stack.slice(stack.lastIndexOf('-') + 1)].find((name) =>
      available.includes(name),
    );
    if (match !== undefined) return match;
  }
  return 'essential';
}

/** Installs or enables every mod the preset lists; a dry run only reports what it would do. */
export function applyModProfile(
  dir: string,
  preset: string,
  options: { dryRun: boolean; run?: ClaudeRunner },
): ModProfileResult {
  const run = options.run ?? runClaude;
  const ids = loadPreset(dir, preset).map((mod) => `${mod}@${MARKETPLACE}`);
  const state = new Map(
    claudeList(run, ['plugin', 'list', '--json']).map((p) => [p?.id, p?.enabled === true]),
  );
  const installed = ids.filter((id) => !state.has(id));
  const enabled = ids.filter((id) => state.get(id) === false);
  if (!options.dryRun) {
    for (const id of installed) run(['plugin', 'install', id]);
    for (const id of enabled) run(['plugin', 'enable', id]);
  }
  return { installed, enabled, unchanged: ids.filter((id) => state.get(id) === true) };
}
