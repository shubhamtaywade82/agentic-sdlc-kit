// packages/mod-sdk/src/testing/mock-runtime/types.ts
//
// Shapes shared by the MockRuntime modules: a captured registration and the
// result of firing an event.

import type { EventName, Matcher } from '../../types/events.js';

/** One `on(...)` registration captured from a Mod's register function. */
export interface Registration {
  event: EventName;
  matcher?: Matcher;
  // Stored as a loose function; the type narrowing happens at fire() time.
  handler: (...args: never[]) => unknown;
  // The .catch(handler) error handler, if one was chained.
  catchHandler?: (error: unknown) => unknown;
}

export interface FireResult {
  // The value the host would receive from the handler chain (the answer,
  // or what the terminal behavior resolved to).
  value: unknown;
  // True if any handler returned a result without calling next (answer).
  answered: boolean;
  // True if the chain forwarded to the host's own behavior (next called).
  forwarded: boolean;
  // The event the host's own behavior received (set when forwarded) —
  // lets tests assert rewrites (e.g. next({ ...e, model })).
  terminalEvent?: unknown;
  // For streaming events (turn.step): the chunks that were forwarded.
  chunks: unknown[];
}
