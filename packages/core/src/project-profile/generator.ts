// packages/core/src/project-profile/generator.ts
//
// Generates a ProjectProfile from a RepositoryScan.
// The scan is read-only; the generator shapes data, never executes anything.

import {
  Errors,
  type ProjectKind,
  type ProjectProfile,
  type RepositoryScan,
  type Result,
} from '@agentic-sdlc-kit/contracts';
import { validateProfile } from './validator.js';
import { commandsForStack, type StackCommands } from '../stacks/stack-commands.js';

// failOpen: an unreachable rfe-mcp must degrade verify to a recorded note, never block a Rails repo
// that has not registered the server yet (.ai-kit/mcp-servers.json is still a manual step).
const RAILS_CODE_INTELLIGENCE: NonNullable<ProjectProfile['codeIntelligence']> = {
  provider: 'rails-flow-explorer',
  serverId: 'rails-flow-explorer',
  failOpen: true,
  requireFreshRevision: true,
};

function deriveCommands(scan: RepositoryScan): ProjectProfile['commands'] {
  const commands: ProjectProfile['commands'] = {};
  const primary = scan.detectedStacks[0];
  const pm = scan.packageManagers[0] ?? 'pnpm';

  // Presence, not position: the Node stack is detected first in a repository that also has a package.json.
  if (scan.detectedStacks.includes('ruby-rails')) return railsCommands(scan);

  if (scan.testFrameworks.includes('node:test')) {
    // Use auto-discovery (no path argument): `node --test tests/` with a bare
    // directory argument breaks on Node >= 24 (the test runner treats the
    // directory as a test file). Auto-discovery works on Node 18.13+ through
    // 24+, finds **/*.test.?(c|m)js files, and excludes node_modules.
    commands.test = [['node', '--test']];
    return commands;
  }
  if (primary === undefined) return commands;
  const fromPack = commandsForStack(primary, { packageManager: pm }) ?? {};
  // The scan can confirm pytest but not ruff or mypy. Writing their commands
  // for a project that does not use them would make every verify run fail, so
  // only the test command is derived for Python. Add lint/typecheck by hand.
  // Plain Ruby gets the same treatment: the scan confirms RSpec, not RuboCop,
  // so deriving `bundle exec rubocop` would fail every verify run.
  if (primary === 'python' || primary === 'ruby')
    return fromPack.test ? { test: fromPack.test } : commands;
  return onlyDeclaredScripts(fromPack, scan.packageScripts);
}

/** Manager subcommands that are not script names, so such a command is never filtered out. */
const MANAGER_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'install',
  'i',
  'ci',
  'add',
  'exec',
  'dlx',
  'x',
  'publish',
  'pack',
]);

/** The package.json script a Node command runs: `<manager> run lint` and `<manager> lint` both name `lint`. */
function scriptName(argv: readonly string[]): string | undefined {
  if (!NODE_MANAGERS.has(argv[0] ?? '')) return undefined;
  if (argv[1] === 'run') return argv[2];
  return MANAGER_SUBCOMMANDS.has(argv[1] ?? '') ? undefined : argv[1];
}

/**
 * A stack pack lists lint, typecheck and build for every Node project, but a project that has no such
 * script would fail every verify run. Commands that are not package scripts (`node --test`) are kept.
 */
function onlyDeclaredScripts(
  commands: ProjectProfile['commands'],
  scripts: readonly string[] | undefined,
): ProjectProfile['commands'] {
  if (scripts === undefined) return commands;
  const kept: ProjectProfile['commands'] = {};
  for (const [step, argvs] of Object.entries(commands)) {
    const declared = (argvs ?? []).filter((argv) => {
      const name = scriptName(argv);
      return name === undefined || scripts.includes(name);
    });
    if (declared.length > 0) kept[step as keyof typeof kept] = declared;
  }
  return kept;
}

/**
 * Rails commands come from what the repository contains, never from a fixed default. RSpec wins when both
 * frameworks are present. Minitest runs through `bin/rails test`, which every Rails app has. RuboCop runs only
 * when its configuration exists. A project with no detected framework gets no test command rather than an invented one.
 */
function rubyRailsCommands(scan: RepositoryScan): ProjectProfile['commands'] {
  const commands: ProjectProfile['commands'] = {};
  if (scan.testFrameworks.includes('rspec')) commands.test = [['bundle', 'exec', 'rspec']];
  else if (scan.testFrameworks.includes('minitest')) commands.test = [['bin/rails', 'test']];
  if (scan.lintTools?.includes('rubocop')) commands.lint = [['bundle', 'exec', 'rubocop']];
  return commands;
}

const NODE_MANAGERS: ReadonlySet<string> = new Set(['npm', 'pnpm', 'yarn', 'bun']);

/** Concatenates command lists in order. Undefined when there is nothing to run, so the key is omitted. */
function joined(...parts: Array<readonly string[][] | undefined>): string[][] | undefined {
  const all = parts.flatMap((p) => p ?? []);
  return all.length > 0 ? all.map((argv) => [...argv]) : undefined;
}

/**
 * A repository with Rails verifies the Rails commands first, then runs any Node commands the frontend has. Both
 * lists run in order, so neither the backend nor the frontend goes unverified.
 */
function railsCommands(scan: RepositoryScan): ProjectProfile['commands'] {
  const rails = rubyRailsCommands(scan);
  const nodeStack = scan.detectedStacks.find((s) => s !== 'ruby-rails');
  const manager = scan.packageManagers.find((m) => NODE_MANAGERS.has(m)) ?? 'pnpm';
  const node: StackCommands =
    nodeStack === undefined ? {} : (commandsForStack(nodeStack, { packageManager: manager }) ?? {});
  const commands: ProjectProfile['commands'] = {};
  const test = joined(rails.test, node.test);
  const lint = joined(rails.lint, node.lint);
  const typecheck = joined(node.typecheck);
  const build = joined(node.build);
  if (test) commands.test = test;
  if (lint) commands.lint = lint;
  if (typecheck) commands.typecheck = typecheck;
  if (build) commands.build = build;
  return commands;
}

/**
 * Conservative project-kind derivation (ADR-ECO-006). The scan cannot see a
 * gemspec, publishConfig or intent, so only stack evidence strong enough to
 * matter is used; everything else stays `generic` — the explicitly
 * confirmed kind (plan D2). `kind` is a proposal that `kit init` shows to
 * the user for confirmation, never an assumption that changes behaviour.
 */
export function deriveKind(scan: RepositoryScan): ProjectKind {
  const stacks = scan.detectedStacks;
  const has = (s: string): boolean => stacks.includes(s);
  if (has('ruby-rails')) return 'application';
  // A detected Rails app is an application; a Rails *API* is a `service`
  // refinement a human confirms at init. Plain Ruby and plain
  // node-typescript projects can be libraries, apps or bots — the scan
  // cannot tell, so they stay generic until confirmed.
  return 'generic';
}

export function generateProfile(scan: RepositoryScan): Result<ProjectProfile> {
  const primary = scan.detectedStacks[0];
  if (!primary) {
    return {
      ok: false,
      error: Errors.discoveryFailed('RepositoryScan did not detect any stacks'),
    };
  }

  const candidate: ProjectProfile = {
    schemaVersion: 1,
    name: deriveName(scan),
    kind: deriveKind(scan),
    stack: scan.detectedStacks,
    commands: deriveCommands(scan),
    // A Rails feature must record its Reuse Decisions before implementation: without it an agent can add a second
    // client, job framework or service next to the one the application already has.
    ...(scan.detectedStacks.includes('ruby-rails')
      ? { codeIntelligence: RAILS_CODE_INTELLIGENCE, reuseDecisions: { required: true } }
      : {}),
  };
  return validateProfile(candidate);
}

function deriveName(scan: RepositoryScan): string {
  const trimmed = scan.root.replace(/\/+$/, '');
  const segments = trimmed.split('/');
  const last = segments[segments.length - 1];
  if (!last) return 'unnamed-project';
  return (
    last
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'unnamed-project'
  );
}
