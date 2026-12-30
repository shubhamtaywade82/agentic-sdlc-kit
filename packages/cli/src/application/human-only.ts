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
import { inSessionRoute } from '@agentic-sdlc-kit/core';
import type { CommandContext } from '../commands/types.js';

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
 *
 * `tool` names the Kit MCP tool that puts the same decision to the user inside the session.
 *
 * `typedOnly`: the user writes the command. An agent call is refused even when the user approved it in the
 * host, because the agent would have written what the record says the user said.
 */
export interface HumanOnlyEntry {
  readonly command: string;
  readonly sub: string | null;
  readonly flag?: string;
  readonly what: string;
  readonly tool?: string;
  readonly typedOnly?: true;
}

export const HUMAN_ONLY_REGISTRY: ReadonlyArray<HumanOnlyEntry> = [
  { command: 'accept-changes', sub: null, what: 're-defining acceptance criteria (ADR-0021)', tool: 'kit_accept_changes' },
  { command: 'lesson', sub: 'encode', what: 'encoding a lesson (ADR-0038)', tool: 'kit_lesson_decide' },
  { command: 'tune', sub: 'apply', what: 'applying a tuning proposal (ADR-0039)', tool: 'kit_tune_decide' },
  { command: 'tune', sub: 'keep', what: 'keeping a tuning change (ADR-0039)', tool: 'kit_tune_decide' },
  { command: 'elicit', sub: null, flag: '--exempt', what: 'exempting a feature from clarification', tool: 'kit_elicit_exempt' },
  // Matched like a flag: as a `sub`, `verdict-key --host x rotate` would pass, because `x` is the first positional.
  { command: 'verdict-key', sub: null, flag: 'rotate', what: 'rotating the completion-verdict signing key', tool: 'kit_admin_action' },
  { command: 'bootstrap', sub: null, what: 'bootstrapping the gates and mods of a repository', tool: 'kit_admin_action' },
  { command: 'mod-profile', sub: null, what: 'switching the active mod profile', tool: 'kit_admin_action' },
  // Matched like a flag for the same reason as `verdict-key rotate`.
  { command: 'config', sub: null, flag: 'init', what: 'writing the gate configuration', tool: 'kit_admin_action' },
  { command: 'approvals', sub: 'add', what: 'adding a standing allow-always approval grant', tool: 'kit_approvals_add' },
  { command: 'red-exception', sub: null, what: 'approving a Red exception (SPEC §7.6)', tool: 'kit_approve_red_exception', typedOnly: true },
];

/** An argv as the user would type it: without the declaration that makes the caller an agent. */
export function withoutHost(argv: ReadonlyArray<string>): string[] {
  const at = argv.indexOf('--host');
  return at < 0 ? [...argv] : [...argv.slice(0, at), ...argv.slice(at + 2)];
}

/** The exit-3 refusal of a human-only decision by an agent host, and how the user can make it here. */
export function humanOnlyRefusal(entry: HumanOnlyEntry, argv: ReadonlyArray<string>, host: string): string {
  return (
    `HUMAN_ONLY: ${entry.what} is a human decision, and this call is declared as agent host ` +
    `'${host}' (--host or KIT_HOST). Nothing was changed. ${inSessionRoute(withoutHost(argv), entry.tool)}`
  );
}

/**
 * The refusal for a command reached without the dispatcher's own check, or null when it may run: the
 * caller is the user, or the user approved this exact call in the host (`approvedInSession`), which a
 * `typedOnly` command does not accept.
 */
export function refuseAgent(command: string, ctx: CommandContext): string | null {
  const argv = [command, ...ctx.argv];
  const sub = ctx.argv.find((a) => !a.startsWith('-')) ?? null;
  const entry = isHumanOnly(command, sub, argv);
  if (entry === undefined) return null;
  const actor = entry.typedOnly ? resolveDeclaredActor(ctx.argv) : actorOf(ctx);
  return actor.kind === 'agent' ? humanOnlyRefusal(entry, argv, actor.host ?? '(unnamed)') : null;
}

/** Who a command acts for: the user who approved it in the host, else the declared actor. */
export function actorOf(ctx: CommandContext): JournalActor {
  if (ctx.approvedInSession) return { kind: 'human', host: ctx.approvedInSession.host };
  return resolveDeclaredActor(ctx.argv);
}

/**
 * Who a decision is recorded under. An agent signs with its host name, whatever `--by` says, so it cannot
 * put a person's name to what it did. A person names themselves with `--by`.
 */
export function deciderOf(ctx: CommandContext, by: string | undefined): Decider | undefined {
  const actor = actorOf(ctx);
  if (actor.kind !== 'agent') return by === undefined ? undefined : { actor: { kind: 'human' }, by };
  const host = actor.host ?? 'unnamed';
  return { actor: { kind: 'agent', host }, by: host };
}

export interface Decider {
  readonly actor: { kind: 'human' } | { kind: 'agent'; host: string };
  readonly by: string;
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
