// packages/mod-sdk/src/testing/mock-runtime.ts
//
// MockRuntime: captures registered handlers and lets tests fire events
// without launching Claude Code. This is the testing utility RESEARCH.md §6
// recommends ("packages/testing should make event middleware testable
// without starting a Claude Code session").
//
// The mock mirrors the REAL host contract (verified against
// @anthropic-ai/claude-code 2.1.329 — see types/events.ts header), so a
// test that passes here exercises the shapes Claude Code actually
// delivers:
//   - tool.call events carry the tool's arguments as fields (e.command),
//     tool.check carries them under e.input;
//   - on(...) returns a registration with .catch(handler); when a hook
//     throws, the .catch handler's return value replaces its contribution
//     (and without one the hook is skipped, like the host does);
//   - turn.step's next is an async generator, so `yield* next(e)` works;
//   - $.ui.ask / $.process.run / $.clock.now / $.session.id are mocked
//     explicitly (tests queue answers and process results) — nothing is
//     fabricated behind the test's back;
//   - $.clock.now / $.session.id / $.session.cwd / $.state.get / $.state.set
//     are ASYNC and state reads resolve to StateRead<T> (unwrap `.value`),
//     exactly as on the official engine.
//
// Implementation lives in ./mock-runtime/ (types, stores, api, matching,
// chain); this file is the MockRuntime class and its public surface.

import type { EventName, EventOf, ModsApi, On, RegisterFn, StateRef } from '../types/events.js';
import { createModsApi } from './mock-runtime/api.js';
import {
  buildChain,
  drain,
  hostStreamTerminal,
  hostTerminal,
  isAsyncGenerator,
} from './mock-runtime/chain.js';
import { matcherMatches } from './mock-runtime/matching.js';
import { MockStores, stateKey } from './mock-runtime/stores.js';
import type { FireResult, Registration } from './mock-runtime/types.js';

export type { FireResult } from './mock-runtime/types.js';

export class MockRuntime {
  private readonly registrations: Registration[] = [];
  private readonly stores: MockStores;
  readonly api: ModsApi;

  constructor(nowMs: number = Date.parse('2026-11-20T12:00:00.000Z')) {
    this.stores = new MockStores(nowMs);
    this.api = createModsApi(this.stores);
  }

  /**
   * The `on` function passed to a Mod's register(). Captures registrations
   * and returns a registration object with a .catch(handler) method, the
   * same shape the real host returns.
   */
  readonly on: On = ((event: string, ...rest: unknown[]) => {
    let matcher: Registration['matcher'];
    let handler: (...args: never[]) => unknown;
    if (rest.length === 1) {
      const h = rest[0] as (...args: never[]) => unknown;
      handler = h;
    } else {
      matcher = rest[0] as Registration['matcher'];
      handler = rest[1] as (...args: never[]) => unknown;
    }
    const registration: Registration = { event: event as EventName, matcher, handler };
    this.registrations.push(registration);
    return {
      catch: (catchHandler: (error: unknown) => unknown) => {
        registration.catchHandler = catchHandler;
      },
    };
  }) as unknown as On;

  /**
   * Load a Mod by calling its register function with this runtime's `on`.
   */
  load(register: RegisterFn): void {
    register(this.on);
  }

  /**
   * Fire an event. Builds the middleware chain from every registration
   * whose matcher accepts the event (registration order = outside-in) and
   * returns what the host would see.
   */
  async fire<N extends EventName>(event: N, e: EventOf<N>): Promise<FireResult> {
    const matching = this.registrations.filter(
      (r) => r.event === event && matcherMatches(r.matcher, e),
    );
    if (matching.length === 0) {
      // No hook matches: the event goes straight to the host's own
      // behavior, unimpeded.
      return { value: this.stores.hostResult, answered: false, forwarded: true, chunks: [] };
    }
    // Kept in this method (not a helper) on purpose: an extra async layer
    // shifts microtask timing for handlers that outlive the fire.
    const result: FireResult = { value: undefined, answered: false, forwarded: false, chunks: [] };
    // turn.step is streaming: its host behavior is an async generator, so `yield* next(e)` delegates.
    const terminal =
      event === 'turn.step'
        ? hostStreamTerminal(result, this.stores)
        : hostTerminal(result, this.stores);
    // Run the outermost link. A streaming handler surfaces a generator: drain it
    // (its yields already forwarded through the chain).
    const outer = buildChain(matching, terminal, this.api)(e);
    const value = isAsyncGenerator(outer) ? await drain(outer) : await outer;
    result.value = value;
    // `answered` = the chain produced a value the host alone would not have: a
    // hook short-circuited (or rewrote the result) instead of merely forwarding
    // the host's own behavior.
    result.answered = value !== undefined && !(result.forwarded && value === this.stores.hostResult);
    return result;
  }

  /**
   * Get the captured UI logs (from $.ui.log calls).
   */
  getLogs(): string[] {
    return [...this.stores.logs];
  }

  /**
   * Get every question $.ui.ask received, with its option labels (answered or not).
   */
  getAsks(): Array<{ question: string; options: ReadonlyArray<string> }> {
    return this.stores.asks.map((a) => ({ question: a.question, options: [...a.options] }));
  }

  /**
   * Get the captured status lines (from $.ui.status calls).
   */
  getStatuses(): string[] {
    return [...this.stores.statuses];
  }

  /**
   * Get the number of registrations for a given event.
   */
  registrationCount(event?: EventName): number {
    if (event === undefined) return this.registrations.length;
    return this.registrations.filter((r) => r.event === event).length;
  }

  /** Set mock filesystem content for $.fs.read. */
  setFile(path: string, content: string): void {
    this.stores.fsStore[path] = content;
  }

  /** Set a mock directory listing for $.fs.list. */
  setListing(path: string, entries: string[]): void {
    this.stores.fsListings[path] = entries;
  }

  /** Get the recorded state (for assertions). */
  getState<T>(ref: StateRef): T | undefined {
    return this.stores.stateStore[stateKey(ref)] as T | undefined;
  }

  /** Set state a test wants a hook to read via $.state.get. */
  setState<T>(ref: StateRef, value: T): void {
    this.stores.stateStore[stateKey(ref)] = value;
  }

  /** Make $.state.get throw for a key (to exercise fail-closed .catch). */
  poisonState(plugin: string, key: string): void {
    this.stores.poisonedStateKeys.add(`${plugin}.${key}`);
  }

  /** Queue the labels $.ui.ask resolves to, in order (FIFO). */
  queueAskAnswers(...answers: string[]): void {
    this.stores.askAnswers.push(...answers);
  }

  /** Queue $.process.run results, in order (FIFO). */
  queueProcessResults(
    ...results: Array<{ stdout: string; stderr?: string; exitCode?: number }>
  ): void {
    this.stores.processResults.push(
      ...results.map((r) => ({
        stdout: r.stdout,
        stderr: r.stderr ?? '',
        exitCode: r.exitCode ?? 0,
      })),
    );
  }

  /** The argument arrays $.process.run was called with, in order. */
  getProcessCalls(): Array<ReadonlyArray<string>> {
    return [...this.stores.processCalls];
  }

  /** Commands registered via $.command.register. */
  getRegisteredCommands(): Array<{ name: string; description: string }> {
    return [...this.stores.registeredCommands];
  }

  /** Set what the host's own behavior resolves to (the terminal next). */
  setHostResult(value: unknown): void {
    this.stores.hostResult = value;
  }

  /** Set the chunks the host streams for turn.step. */
  setHostChunks(chunks: unknown[]): void {
    this.stores.hostChunks = [...chunks];
  }

  /** Set the mock clock (ms since epoch) — `await $.clock.now()` returns it. */
  setNow(nowMs: number): void {
    this.stores.clockNowMs = nowMs;
  }

  /** Advance the mock clock. */
  advanceClock(ms: number): void {
    this.stores.clockNowMs += ms;
  }

  /** The current mock clock value. */
  now(): number {
    return this.stores.clockNowMs;
  }

  /** Set the session identity `await $.session.id()` returns. */
  setSession(sessionId: string, cwd: string = '/project'): void {
    this.stores.sessionIdentifier = sessionId;
    this.stores.sessionCwd = cwd;
  }
}
