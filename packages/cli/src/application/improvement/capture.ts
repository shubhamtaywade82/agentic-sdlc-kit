// packages/cli/src/application/improvement/capture.ts
//
// Opt-in capture of kit failures as sanitized feedback (ADR-0028, "kit" target). Runs after a
// command fails. It records only when the user enabled kitFeedback.capture in
// .ai-kit/improvement.yml, writes only a sanitized record, sends nothing, never throws, and never
// changes the command's exit code.
import { improvement } from '@agentic-sdlc-kit/core';
import type { KitFeedback } from '@agentic-sdlc-kit/contracts';
import { VERSION } from '../version.js';
import { collectScrubTerms, defaultGit, type GitRunner } from './scrub-terms.js';

export interface FailureEvent {
  readonly cwd: string;
  readonly command: string;
  readonly exitCode: number;
  readonly failure: KitFeedback['failure'];
  readonly message?: string;
  /** The full argv, command first. Everything the user typed is scrubbed out. */
  readonly argv?: ReadonlyArray<string>;
}

export interface CaptureDeps {
  readonly git?: GitRunner;
  readonly env?: NodeJS.ProcessEnv;
  readonly kitVersion?: string;
}

/** The stored record, or undefined when capture is off, the input is unusable, or anything fails. */
export async function captureKitFailure(event: FailureEvent, deps: CaptureDeps = {}): Promise<KitFeedback | undefined> {
  try {
    const config = await improvement.loadImprovementConfig(event.cwd);
    if (!config.ok || !config.value.kitFeedback.capture) return undefined;
    const terms = await collectScrubTerms(event.cwd, deps.git ?? defaultGit, event.argv ?? []);
    const feedback = improvement.buildKitFeedback(
      {
        kitVersion: deps.kitVersion ?? VERSION,
        command: event.command,
        failure: event.failure,
        exitCode: event.exitCode,
        ...(event.message !== undefined ? { message: event.message } : {}),
        platform: process.platform,
        nodeVersion: process.versions.node,
      },
      { terms },
    );
    return feedback ? await improvement.recordKitFeedback(event.cwd, feedback, deps.env) : undefined;
  } catch {
    return undefined;
  }
}

/** Called by the entry point after dispatch. Only runtime failures of known commands qualify. */
export async function afterDispatch(
  cwd: string,
  argv: ReadonlyArray<string>,
  result: { readonly exitCode: number; readonly command?: string; readonly message?: string },
  isKnownCommand: (name: string) => boolean,
  deps: CaptureDeps = {},
): Promise<void> {
  if (result.exitCode < 2 || !result.command || !isKnownCommand(result.command)) return;
  await captureKitFailure(
    {
      cwd,
      argv,
      command: result.command,
      exitCode: result.exitCode,
      failure: 'runtime-error',
      ...(result.message !== undefined ? { message: result.message } : {}),
    },
    deps,
  );
}
