// packages/cli/src/commands/init.ts
//
// `kit init [path] [--profile <id>] [--kind <kind>] [--force] [--json]`.
// Initializes or updates .ai-kit/project.yml non-destructively (diff-previewed).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  FileSystemRepositoryScanner,
  PROFILES_BY_ID,
  generateProfile,
  kitStateRoot,
  parseProfileFromYaml,
  proposeProfileForScan,
  serializeProfileToYaml,
  writeProfile,
  type ProfileId,
} from '@agentic-sdlc-kit/core';
import { PROJECT_KINDS, type ProjectKind, type ProjectProfile } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

interface ParsedInitArgs {
  readonly help: boolean;
  readonly isJson: boolean;
  readonly isForce: boolean;
  readonly targetArg?: string;
  readonly profileId?: string;
  readonly kind?: string;
}

function parseInitArgs(argv: readonly string[]): ParsedInitArgs {
  let targetArg: string | undefined;
  let profileId: string | undefined;
  let kind: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--profile' && argv[i + 1]) {
      profileId = argv[++i];
    } else if (arg === '--kind' && argv[i + 1]) {
      kind = argv[++i];
    } else if (!arg.startsWith('-') && targetArg === undefined) {
      targetArg = arg;
    }
  }
  return {
    help: argv.includes('--help') || argv.includes('-h'),
    isJson: argv.includes('--json'),
    isForce: argv.includes('--force') || argv.includes('-f'),
    targetArg,
    profileId,
    kind,
  };
}

/** lcs[i][j] is the length of the common subsequence of a[i..] and b[j..]. */
function lcsTable(a: readonly string[], b: readonly string[]): number[][] {
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  return lcs;
}

/**
 * Ordered line diff. Set membership cannot see a reorder or a removed duplicate, yet the write
 * decision can, so the preview walks the LCS and reports every line outside the common sequence.
 */
function computeLineDiff(before: string, after: string): string[] {
  const a = before.split('\n');
  const b = after.split('\n');
  const lcs = lcsTable(a, b);
  const diff: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      diff.push(`- ${a[i]}`);
      i += 1;
    } else {
      diff.push(`+ ${b[j]}`);
      j += 1;
    }
  }
  for (; i < a.length; i += 1) diff.push(`- ${a[i]}`);
  for (; j < b.length; j += 1) diff.push(`+ ${b[j]}`);
  return diff;
}

export const initCommand: Command = {
  name: 'init',
  summary: 'Initialize the Agentic SDLC Kit profile (.ai-kit/project.yml) for a repository.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const args = parseInitArgs(ctx.argv);
    if (args.help) {
      ctx.stdout(formatHelp());
      return { exitCode: 0 };
    }

    const explicitProfile =
      args.profileId !== undefined ? PROFILES_BY_ID.get(args.profileId as ProfileId) : undefined;
    if (args.profileId !== undefined && !explicitProfile) {
      ctx.stderr(`kit init: unknown profile '${args.profileId}'\n`);
      return { exitCode: 1, message: `unknown profile '${args.profileId}'` };
    }
    if (args.kind !== undefined && !(PROJECT_KINDS as readonly string[]).includes(args.kind)) {
      ctx.stderr(`kit init: unknown kind '${args.kind}'\n`);
      return { exitCode: 1, message: `unknown kind '${args.kind}'` };
    }

    const targetRoot = path.resolve(ctx.cwd, args.targetArg ?? '.');
    const configPath = path.join(targetRoot, '.ai-kit', 'project.yml');

    const scanner = new FileSystemRepositoryScanner();
    const scanRes = await scanner.scan(targetRoot);
    if (!scanRes.ok) {
      ctx.stderr(`kit init: discovery failed: ${scanRes.error.message}\n`);
      return { exitCode: 1, message: scanRes.error.message };
    }

    const profileRes = generateProfile(scanRes.value);
    if (!profileRes.ok) {
      ctx.stderr(`kit init: profile generation failed: ${profileRes.error.message}\n`);
      return { exitCode: 1, message: profileRes.error.message };
    }

    const suggestedId = explicitProfile?.id ?? proposeProfileForScan(scanRes.value);
    const suggestedDef = PROFILES_BY_ID.get(suggestedId);
    const existingText = (await fileExists(configPath))
      ? await fs.readFile(configPath, 'utf8')
      : null;
    const existingParsed = existingText !== null ? parseProfileFromYaml(existingText) : null;
    const preserved = existingParsed?.ok ? existingParsed.value : undefined;

    // Precedence: an explicit flag or profile, then what the file already declares, then the
    // suggestion. A re-run must not reset the user's own release channel or kind.
    const releaseChannel =
      explicitProfile?.release ?? preserved?.release?.channel ?? suggestedDef?.release;
    const profile: ProjectProfile = {
      ...profileRes.value,
      kind:
        (args.kind as ProjectKind | undefined) ??
        explicitProfile?.kind ??
        preserved?.kind ??
        profileRes.value.kind,
      // A channel the file already declares is kept even as 'none': an explicit opt-out must
      // not be re-suggested on the next run.
      ...(releaseChannel && (releaseChannel !== 'none' || preserved?.release !== undefined)
        ? { release: { channel: releaseChannel } }
        : {}),
      ...(preserved?.verification ? { verification: preserved.verification } : {}),
      ...(preserved?.constitution ? { constitution: preserved.constitution } : {}),
      // The posture `kit work route` reports and the write gates read (ADR-0052): a re-run must
      // not silently fall back to advisory.
      ...(preserved?.strictness ? { strictness: preserved.strictness } : {}),
      // The stop-gate overlay (ADR-0034, ADR-0052) is project policy the gate reads, so a
      // re-run keeps it.
      ...(preserved?.stopGate ? { stopGate: preserved.stopGate } : {}),
      // The feature-run budget (ADR-0036), the approvals section (ADR-0060) and the review gate
      // are the project's own too; a re-run keeps them rather than rebuilding them from the scan.
      ...(preserved?.budgets ? { budgets: preserved.budgets } : {}),
      ...(preserved?.approvals ? { approvals: preserved.approvals } : {}),
      // The routing policy (ADR-0054) is the project's own too, so a re-run keeps it.
      ...(preserved?.routing ? { routing: preserved.routing } : {}),
      ...(preserved?.review ? { review: preserved.review } : {}),
      // Generator defaults for the reuse rule and the code-intelligence provider apply only where the
      // file is silent. A value the file declares is the project's own choice, so a re-run keeps it.
      ...(preserved?.reuseDecisions ? { reuseDecisions: preserved.reuseDecisions } : {}),
      ...(preserved?.codeIntelligence ? { codeIntelligence: preserved.codeIntelligence } : {}),
    };

    const proposedText = serializeProfileToYaml(profile);
    if (existingText !== null && !args.isForce) {
      const diff = computeLineDiff(existingText, proposedText);
      const hint =
        proposedText !== existingText
          ? `Proposed diff:\n${diff.join('\n')}\n`
          : 'Proposed profile matches existing configuration.\n';
      ctx.stderr(`kit init: .ai-kit/project.yml already exists (use --force to apply)\n${hint}`);
      return { exitCode: 1, message: 'project profile already exists' };
    }

    if (existingText === null || proposedText !== existingText) {
      const writeRes = await writeProfile(targetRoot, profile);
      if (!writeRes.ok) {
        ctx.stderr(`kit init: write failed: ${writeRes.error.message}\n`);
        return { exitCode: 1, message: writeRes.error.message };
      }
    }

    await ensureDirectories(targetRoot);

    if (args.isJson) {
      ctx.stdout(JSON.stringify(profile, null, 2) + '\n');
    } else {
      ctx.stdout(formatOutput(targetRoot, profile, suggestedId, suggestedDef?.concerns ?? []));
    }

    return { exitCode: 0 };
  },
};

async function fileExists(p: string): Promise<boolean> {
  try {
    const s = await fs.stat(p);
    return s.isFile();
  } catch {
    return false;
  }
}

async function ensureDirectories(root: string): Promise<void> {
  // Machinery dirs follow KIT_STATE_DIR; project.yml itself stays project-rooted.
  const stateRoot = kitStateRoot(root);
  await fs.mkdir(path.join(stateRoot, 'state'), { recursive: true });
  await fs.mkdir(path.join(stateRoot, 'reports'), { recursive: true });
}

function formatOutput(
  root: string,
  profile: ProjectProfile,
  profileId: ProfileId,
  concerns: readonly string[],
): string {
  const lines: string[] = [
    `Initialized Agentic SDLC Kit profile for '${profile.name}':`,
    `  Profile:  ${profileId} (kind=${profile.kind ?? 'generic'})`,
    `  Stack:    ${profile.stack.join(', ')}`,
    `  Release:  ${profile.release?.channel ?? 'none'}`,
    `  Commands: ${Object.keys(profile.commands).join(', ') || '(none)'}`,
    `  Concerns: ${concerns.slice(0, 4).join(', ') || '(none)'}`,
    `  Config:   ${path.join(root, '.ai-kit', 'project.yml')}`,
    '',
    "Next: Run 'kit inspect' to verify repository information.",
    '',
  ];
  return lines.join('\n');
}

function formatHelp(): string {
  return [
    'Usage: kit init [path] [--profile <id>] [--kind <kind>] [--force] [--json]',
    '',
    'Inspect a repository and generate .ai-kit/project.yml configuration.',
    '',
    'Options:',
    '  --profile <id>  Apply curated profile (e.g. node-typescript-sdk, ruby-gem, rails-app, nextjs-workbench)',
    '  --kind <kind>   Override project kind (library, ruby-gem, application, service, workbench, trading-bot, agent-runtime, monorepo)',
    '  --force, -f     Apply changes if .ai-kit/project.yml already exists (preserves verification/constitution settings)',
    '  --json          Output generated profile as JSON',
    '  -h, --help      Show this help message',
    '',
  ].join('\n');
}
