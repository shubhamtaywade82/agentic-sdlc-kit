// packages/cli/src/commands/code-intelligence/shared.ts
//
// Types, constants and the refusal helper shared by the code-intelligence
// command modules. Declarations only, plus the one-line fail() helper.

import path from 'node:path';
import type { StackPackManifest } from '@agentic-sdlc-kit/contracts';
import type { LoadedPack } from '@agentic-sdlc-kit/core';
import type { CommandContext, CommandResult } from '../types.js';

export const PROFILE_PATH = path.join('.ai-kit', 'project.yml');

/** The contribution a manifest declares, with defaults applied by the manifest schema. */
export type Contribution = NonNullable<StackPackManifest['codeIntelligence']>;

/** The health contract a pack declares: the tool, its schema version, and the judgement constants. */
export interface HealthContract {
  readonly tool: string;
  readonly schemaVersion: string;
  readonly okStatus: string;
  readonly label: string;
}

/** A pack that declares a code-intelligence contribution. */
export interface ContributingPack {
  readonly pack: LoadedPack;
  readonly contribution: Contribution;
}

export interface Refusal {
  readonly message: string;
}

/** One line of the doctor report. */
export interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

export const USAGE = [
  'Usage: kit codeintel setup   select the code-intelligence provider a detected stack pack contributes',
  '                         creates .ai-kit/project.yml with kit init when it is missing; --no-init refuses instead',
  '                         --pack <id> chooses the pack explicitly when several are detected',
  '       kit codeintel doctor  check the whole chain, ending with a real health call',
  '       kit codeintel list    show the packs that contribute a provider, and which are detected here',
  '',
  'Setup needs the server installed first: the contribution names its server id (kit codeintel list shows it).',
  '',
].join('\n');

export function fail(ctx: CommandContext, message: string): CommandResult {
  ctx.stderr(`${message}\n`);
  return { exitCode: 1 };
}
