// packages/mod-sdk/src/testing/mock-runtime/chain.ts
//
// The middleware chain: each matching registration becomes a link that
// wraps the next one, outside-in in registration order (the same order the
// host stacks hooks). A throw or rejection takes the error path: a chained
// .catch handler replaces the hook's contribution; without one the hook is
// skipped, the way the host skips it.

import type { ModsApi } from '../../types/events.js';
import type { MockStores } from './stores.js';
import type { FireResult, Registration } from './types.js';

/** One link of the chain: receives the (possibly rewritten) event. */
export type Link = (ev: unknown) => unknown;

export function isAsyncGenerator(v: unknown): v is AsyncGenerator<unknown, unknown, unknown> {
  return (
    v !== null &&
    typeof v === 'object' &&
    typeof (v as AsyncGenerator).next === 'function' &&
    typeof (v as AsyncGenerator)[Symbol.asyncIterator] === 'function'
  );
}

function isPlainThenable(v: unknown): v is PromiseLike<unknown> {
  return (
    v !== null &&
    typeof v === 'object' &&
    typeof (v as PromiseLike<unknown>).then === 'function' &&
    !isAsyncGenerator(v)
  );
}

/** Drain a generator to its return value. */
export async function drain(gen: AsyncGenerator<unknown, unknown, unknown>): Promise<unknown> {
  const it = gen[Symbol.asyncIterator]();
  let r = await it.next();
  while (!r.done) {
    r = await it.next();
  }
  return r.value;
}

/** Wraps one registration as a link. The handler signature is ($, e, next). */
function linkFor(reg: Registration, next: Link, api: ModsApi): Link {
  const handler = reg.handler;
  const catchHandler = reg.catchHandler;
  const handleError = async (err: unknown, ev: unknown): Promise<unknown> => {
    if (catchHandler !== undefined) {
      return catchHandler(err);
    }
    const downstream = next(ev);
    if (isAsyncGenerator(downstream)) {
      return drain(downstream);
    }
    return downstream;
  };
  // The link passes a downstream GENERATOR through synchronously so an outer
  // streaming handler can delegate with `yield* next(e)`.
  return (ev: unknown): unknown => {
    let out: unknown;
    try {
      out = handler(api as never, ev as never, next as never);
    } catch (err) {
      return handleError(err, ev);
    }
    if (isPlainThenable(out)) {
      return out.then(undefined, (err) => handleError(err, ev));
    }
    return out;
  };
}

/** Stacks the registrations (last registered is innermost) on top of the host terminal. */
export function buildChain(matching: readonly Registration[], terminal: Link, api: ModsApi): Link {
  let chain = terminal;
  for (let i = matching.length - 1; i >= 0; i--) {
    const reg = matching[i];
    if (reg) chain = linkFor(reg, chain, api);
  }
  return chain;
}

/** The host's own behavior for a non-streaming event: resolves to the configured host result. */
export function hostTerminal(result: FireResult, stores: MockStores): Link {
  return async (ev: unknown) => {
    result.forwarded = true;
    result.terminalEvent = ev;
    return stores.hostResult;
  };
}

async function* streamHost(
  result: FireResult,
  stores: MockStores,
  ev: unknown,
): AsyncGenerator<unknown, unknown, unknown> {
  result.forwarded = true;
  result.terminalEvent = ev;
  for (const chunk of stores.hostChunks) {
    result.chunks.push(chunk);
    yield chunk;
  }
  return stores.hostResult;
}

/** The host's own behavior for a streaming event: an async generator, so `yield* next(e)` delegates. */
export function hostStreamTerminal(result: FireResult, stores: MockStores): Link {
  return (ev: unknown) => streamHost(result, stores, ev);
}
