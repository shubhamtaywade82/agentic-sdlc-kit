// packages/core/src/workflows/app-workflow.ts
//
// M8 Greenfield application workflow: scaffolds complete application repository,
// initial architecture ADRs, profile configuration, and first vertical slice.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  Errors,
  PROJECT_KINDS,
  type ProjectKind,
  type ProjectProfile,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import {
  PROFILES_BY_ID,
  type ProfileDefinition,
  type ProfileId,
} from '../project-profile/profiles.js';
import { serializeProfileYaml } from '../project-profile/serializer.js';
import { createAdr } from '../planning/adr.js';
import { scaffoldSpecification } from '../specification/scaffolder.js';
import { canonicalStackId, commandsForStack } from '../stacks/stack-commands.js';

export interface GreenfieldAppOptions {
  readonly name: string;
  readonly targetDir: string;
  readonly stack?: string;
  readonly profile?: string;
  readonly kind?: string;
  readonly packageManager?: string;
}

export interface GreenfieldAppResult {
  readonly name: string;
  readonly appDir: string;
  readonly profilePath: string;
  readonly specPath: string;
  readonly adrPath: string;
}

function resolveProfileSpec(
  opts: GreenfieldAppOptions,
): Result<{
  def?: ProfileDefinition;
  kind?: ProjectKind;
  stack: string;
  commands: ProjectProfile['commands'];
}> {
  let def: ProfileDefinition | undefined;
  if (opts.profile !== undefined) {
    def = PROFILES_BY_ID.get(opts.profile as ProfileId);
    if (!def) {
      return {
        ok: false,
        error: Errors.profileInvalid(`unknown profile '${opts.profile}'`, {
          profile: opts.profile,
        }),
      };
    }
  }

  let kind = def?.kind;
  if (opts.kind !== undefined) {
    if (!(PROJECT_KINDS as readonly string[]).includes(opts.kind)) {
      return {
        ok: false,
        error: Errors.profileInvalid(`unknown kind '${opts.kind}'`, { kind: opts.kind }),
      };
    }
    kind = opts.kind as ProjectKind;
  }

  const candidateStacks = opts.stack ? [opts.stack] : [...(def?.stacks ?? []), 'node-typescript'];
  const requested =
    opts.stack ??
    candidateStacks.find((s) => canonicalStackId(s) !== undefined) ??
    'node-typescript';
  const stack = canonicalStackId(requested);
  const pm = opts.packageManager ?? (def?.id === 'nextjs-workbench' ? 'bun' : 'npm');
  const commands =
    stack === undefined ? undefined : commandsForStack(stack, { packageManager: pm });
  if (stack === undefined || commands === undefined) {
    return {
      ok: false,
      error: Errors.profileInvalid(`unknown stack '${requested}'`, { stack: requested }),
    };
  }
  return { ok: true, value: { def, kind, stack, commands } };
}

export async function scaffoldGreenfieldApp(
  opts: GreenfieldAppOptions,
): Promise<Result<GreenfieldAppResult>> {
  const resolved = resolveProfileSpec(opts);
  if (!resolved.ok) return resolved;
  const { def, kind, stack, commands } = resolved.value;

  const appDir = path.resolve(opts.targetDir, opts.name);
  await fs.mkdir(appDir, { recursive: true });

  const gitDir = path.join(appDir, '.git');
  await fs.mkdir(gitDir, { recursive: true });
  await fs.writeFile(path.join(gitDir, 'HEAD'), 'ref: refs/heads/main\n', 'utf8');

  const aiKitDir = path.join(appDir, '.ai-kit');
  await fs.mkdir(aiKitDir, { recursive: true });
  const profile: ProjectProfile = {
    schemaVersion: 1,
    name: opts.name,
    ...(kind !== undefined ? { kind } : {}),
    stack: [stack],
    commands,
    ...(def && def.release !== 'none' ? { release: { channel: def.release } } : {}),
  };
  const profilePath = path.join(aiKitDir, 'project.yml');
  await fs.writeFile(profilePath, serializeProfileYaml(profile), 'utf8');

  const adrDir = path.join(appDir, 'docs', 'architecture', 'adr');
  const adrPath = await createAdr(adrDir, {
    number: 1,
    title: 'System Architecture Baseline',
    context: `Greenfield initialization for ${opts.name}${def ? ` (profile: ${def.id})` : ''}`,
    decision: `Adopt modular layered architecture using stack: ${stack}${kind ? `, kind: ${kind}` : ''}`,
    consequences: ['Explicit module boundaries', 'Automated verification from day zero'],
    status: 'accepted',
  });

  const specDir = path.join(appDir, 'docs', 'specifications', 'features');
  const specPath = await scaffoldSpecification({
    id: 'FEATURE-001',
    title: 'Core System Baseline',
    targetDir: specDir,
  });

  return {
    ok: true,
    value: { name: opts.name, appDir, profilePath, specPath, adrPath },
  };
}
