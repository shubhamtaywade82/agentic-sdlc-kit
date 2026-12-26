// packages/cli/src/application/human-only.ts
//
// The human-only command registry (PORT-10, ADR-0040). Five commands
// (accept-changes, feature, lesson, review, tune) each grew their own
// copy of the same rule — "an invocation declared as an agent host is
// refused with exit 3" (ADR-0021) — and drift was already showing in
// five small ways. This is the single place that owns the rule now.
//
// The trust model is unchanged: the host DECLARES itself (--host <name>
// or KIT_HOST); an undeclared invocation is a human. The kit cannot
// verify the declaration (a lying host is out of scope — ADR-0021 says
// so plainly), but it can guarantee that a declared agent never makes
// a human-only decision, and that the registry is the ONE list the
// dispatcher, the docs and sdlc-guard all read.
//
// The plugin side (sdlc-guard Bash classification): a Bash command that
// invokes a human-only kit subcommand is `kit.human-only` — destructive
// from the guard's point of view, so an interactive host asks the
// human and a non-interactive one is denied, fail-closed. The CLI exit-3
// check remains the enforcement; the guard is the outer belt.

import type { JournalActor } from '@agentic-sdlc-kit/contracts';

/** Resolve the declared actor from argv/env. Undeclared = human (ADR-0021). */
export function resolveDeclaredActor(argv: ReadonlyArray<string>, env: NodeJS.ProcessEnv = process.env): JournalActor {
  const i = argv.indexOf('--host');
  const fromFlag = i >= 0 ? argv[i + 1] : undefined;
  const host =
    fromFlag !== undefined && fromFlag.length > 0 && !fromFlag.startsWith('-')
      ? fromFlag
      : env['KIT_HOST'] && env['KIT_HOST'].length > 0
        ? env['KIT_HOST']
        : undefined;
  return host !== undefined ? { kind: 'agent', host } : { kind: 'human' };
}

/**
 * The registry: every human-only (sub)command, one flat table both the
 * CLI and sdlc-guard read. `command` is the kit command, `sub` its
 * optional subcommand. A command with `sub: null` is human-only in full.
 *
 * `flag` makes a command human-only only when that flag is present
 * (`kit elicit <ID> --exempt`). It is matched against the whole argv,
 * never the first positional: the positional there is a feature id, so
 * a `sub`-based rule can never see the flag. A flag entry ignores `sub`.
 */
export interface HumanOnlyEntry {
  readonly command: string;
  readonly sub: string | null;
  readonly flag?: string;
  readonly what: string;
}

export const HUMAN_ONLY_REGISTRY: ReadonlyArray<HumanOnlyEntry> = [
  { command: 'accept-changes', sub: null, what: 're-defining acceptance criteria is a human decision (ADR-0021)' },
  { command: 'feature', sub: 'accept', what: 'accepting a feature run is a human decision (ADR-0021)' },
  { command: 'lesson', sub: 'activate', what: 'activating a lesson is a human decision (ADR-0038)' },
  { command: 'lesson', sub: 'encode', what: 'encoding a lesson is a human decision (ADR-0038)' },
  { command: 'lesson', sub: 'reject', what: 'rejecting a lesson is a human decision (ADR-0038)' },
  { command: 'tune', sub: 'apply', what: 'applying a tuning proposal is a human decision (ADR-0039)' },
  { command: 'tune', sub: 'reject', what: 'rejecting a tuning proposal is a human decision (ADR-0039)' },
  { command: 'tune', sub: 'keep', what: 'keeping a tuning change is a human decision (ADR-0039)' },
  { command: 'tune', sub: 'revert', what: 'reverting a tuning change is a human decision (ADR-0039)' },
  { command: 'elicit', sub: null, flag: '--exempt', what: 'exempting a feature from clarification' },
  { command: 'feature', sub: null, flag: '--provider', what: 'choosing the execution provider of a feature run' },
  { command: 'fix', sub: null, flag: '--provider', what: 'choosing the execution provider of a fix run' },
  // Matched like a flag: as a `sub`, `verdict-key --host x rotate` would pass, because `x` is the first positional.
  { command: 'verdict-key', sub: null, flag: 'rotate', what: 'rotating the completion-verdict signing key' },
  { command: 'bootstrap', sub: null, what: 'bootstrapping the gates and mods of a repository' },
  { command: 'mod-profile', sub: null, what: 'switching the active mod profile' },
  // Matched like a flag for the same reason as `verdict-key rotate`.
  { command: 'config', sub: null, flag: 'init', what: 'writing the gate configuration' },
  { command: 'approvals', sub: 'add', what: 'adding a standing allow-always approval grant' },
];

/** The exit-3 refusal message for a human-only decision by an agent host. */
export function humanOnlyRefusal(verb: string, id: string, host: string, extra = ''): string {
  return (
    `HUMAN_ONLY: ${verb} is a human decision. This invocation is declared as agent host ` +
    `'${host}' (--host or KIT_HOST) — clear the declaration and run it from a human ` +
    `terminal${extra ? ` (${extra})` : ''}. Refusing ${id} without touching anything.`
  );
}

/**
 * Does this invocation need a human? The dispatcher calls this before
 * dispatching, so a future human-only subcommand or flag inherits the
 * refusal and the exit-3 test for free. `argv` is the full argv: flag
 * entries read it directly, and a required parameter means no caller can
 * forget to pass it and silently disable the flag rules.
 */
export function isHumanOnly(
  command: string,
  sub: string | null,
  argv: ReadonlyArray<string>,
): HumanOnlyEntry | undefined {
  return HUMAN_ONLY_REGISTRY.find((e) => e.command === command && entryApplies(e, sub, argv));
}

function entryApplies(e: HumanOnlyEntry, sub: string | null, argv: ReadonlyArray<string>): boolean {
  if (e.flag !== undefined) return argv.includes(e.flag);
  return e.sub === null || e.sub === sub;
}
