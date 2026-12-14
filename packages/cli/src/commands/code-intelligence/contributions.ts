// packages/cli/src/commands/code-intelligence/contributions.ts
//
// Which contribution the command acts on: an explicit --pack, or the one
// detected pack. Two live contributions are a refusal listing both — this
// command never silently picks a stack.

import { livePacks, type PackLoad } from '../../application/first-party-packs.js';
import type { CommandContext } from '../types.js';
import type { Contribution, ContributingPack, Refusal } from './shared.js';

/** Every loaded pack that declares a contribution, in load order. */
export function contributingPacks(load: PackLoad): readonly ContributingPack[] {
  return load.packs
    .filter((p) => p.manifest.codeIntelligence !== undefined)
    .map((pack) => ({ pack, contribution: pack.manifest.codeIntelligence as Contribution }));
}

function packFlag(argv: readonly string[]): string | undefined {
  const i = argv.indexOf('--pack');
  if (i !== -1) {
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('-')) return next;
  }
  const eq = argv.find((a) => a.startsWith('--pack='));
  return eq ? eq.slice('--pack='.length) : undefined;
}

function explicitContribution(
  contributors: readonly ContributingPack[],
  explicit: string,
): ContributingPack | Refusal {
  const chosen = contributors.find((c) => c.pack.manifest.id === explicit);
  if (chosen !== undefined) return chosen;
  const known = contributors.map((c) => c.pack.manifest.id).join(', ');
  return { message: `kit codeintel: no contributing pack with id '${explicit}' (known: ${known})` };
}

function detectedContribution(
  load: PackLoad,
  contributors: readonly ContributingPack[],
): ContributingPack | Refusal {
  const liveIds = new Set(livePacks(load).map((p) => p.manifest.id));
  const detected = contributors.filter((c) => liveIds.has(c.pack.manifest.id));
  if (detected.length === 1) {
    const only = detected[0];
    if (only !== undefined) return only;
  }
  if (detected.length > 1) {
    const names = detected.map((c) => c.pack.manifest.id).join(', ');
    return {
      message: `kit codeintel: several detected packs contribute a provider (${names}); choose one with --pack <id>`,
    };
  }
  const any = contributors.map((c) => c.pack.manifest.id).join(', ');
  return {
    message: `kit codeintel: no shipped pack detects this repository. Known contributing packs: ${any}. Use --pack <id> to force one.`,
  };
}

/**
 * Which contribution to install. Auto-detection is the default: the packs whose detection evidence
 * holds in this repository. Two live contributions are a refusal listing both — this command never
 * silently picks a stack — and `--pack <id>` resolves the tie or ignores detection deliberately.
 */
export async function selectContribution(
  ctx: CommandContext,
  load: PackLoad,
): Promise<ContributingPack | Refusal> {
  const contributors = contributingPacks(load);
  if (contributors.length === 0) {
    return {
      message:
        'kit codeintel: no shipped pack contributes a code-intelligence provider; nothing to set up',
    };
  }
  const explicit = packFlag(ctx.argv);
  if (explicit !== undefined) return explicitContribution(contributors, explicit);
  return detectedContribution(load, contributors);
}
