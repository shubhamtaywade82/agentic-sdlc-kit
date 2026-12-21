// packages/mod-sdk/src/testing/mock-runtime/stores.ts
//
// The mutable state a MockRuntime's $ surface reads and writes. The class
// owns one instance; the api factory closes over it.

import type { StateRef } from '../../types/events.js';

/** The state key for a plugin-scoped state reference. */
export function stateKey(ref: StateRef): string {
  return `${ref.plugin}.${ref.key}`;
}

export class MockStores {
  readonly logs: string[] = [];
  readonly statuses: string[] = [];
  readonly stateStore: Record<string, unknown> = {};
  readonly poisonedStateKeys = new Set<string>();
  readonly fsStore: Record<string, string> = {};
  readonly fsListings: Record<string, string[]> = {};
  // $.ui.ask: queued answers popped FIFO; when empty, ask REJECTS (nobody
  // to ask — the same refusal a headless claude -p run produces).
  readonly askAnswers: string[] = [];
  // Every question $.ui.ask was called with, so a test can assert what the user would have seen.
  readonly asks: Array<{ question: string; options: ReadonlyArray<string> }> = [];
  // $.process.run: queued results popped FIFO; when empty, run throws
  // (tests must be explicit about what git/... would return).
  readonly processResults: Array<{ stdout: string; stderr: string; exitCode: number }> = [];
  readonly processCalls: Array<ReadonlyArray<string>> = [];
  readonly registeredCommands: Array<{ name: string; description: string }> = [];
  clockNowMs: number;
  sessionIdentifier = 'session-mock';
  sessionCwd = '/project';
  // What the host's own behavior (the terminal next) resolves to.
  hostResult: unknown = undefined;
  // Chunks the host would stream for turn.step.
  hostChunks: unknown[] = [];

  constructor(nowMs: number) {
    this.clockNowMs = nowMs;
  }
}
