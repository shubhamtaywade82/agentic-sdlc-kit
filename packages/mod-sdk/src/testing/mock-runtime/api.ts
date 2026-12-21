// packages/mod-sdk/src/testing/mock-runtime/api.ts
//
// The mocked $ surface. Every namespace is explicit: a test queues what
// each call returns, and nothing is fabricated behind the test's back.

import type { ModsApi, StateRef } from '../../types/events.js';
import { type MockStores, stateKey } from './stores.js';

function uiApi(stores: MockStores): ModsApi['ui'] {
  return {
    log: (msg: string) => {
      stores.logs.push(msg);
    },
    status: (text: string) => {
      stores.statuses.push(text);
    },
    ask: async (question: string, options: ReadonlyArray<string>) => {
      stores.asks.push({ question, options });
      const answer = stores.askAnswers.shift();
      if (answer === undefined) {
        throw new Error('mock ask: nobody to ask (headless run)');
      }
      return answer;
    },
  };
}

function fsApi(stores: MockStores): ModsApi['fs'] {
  return {
    read: async (path: string) => {
      if (!(path in stores.fsStore)) throw new Error(`mock fs: ${path} not found`);
      return stores.fsStore[path]!;
    },
    write: async (path: string, content: string) => {
      stores.fsStore[path] = content;
    },
    exists: async (path: string) => path in stores.fsStore || path in stores.fsListings,
    list: async (path: string) => {
      const listed = stores.fsListings[path];
      if (!listed) throw new Error(`mock fs: ${path} not listable`);
      return [...listed];
    },
  };
}

function processApi(stores: MockStores): ModsApi['process'] {
  return {
    run: async (args: ReadonlyArray<string>) => {
      stores.processCalls.push(args);
      const result = stores.processResults.shift();
      if (result === undefined) {
        throw new Error(`mock process: no result queued for [${args.join(' ')}]`);
      }
      return result;
    },
  };
}

function stateApi(stores: MockStores): ModsApi['state'] {
  return {
    get: async <T>(ref: StateRef) => {
      const key = stateKey(ref);
      if (stores.poisonedStateKeys.has(key)) {
        throw new Error(`mock state: ${key} is poisoned`);
      }
      return { value: stores.stateStore[key] as T | undefined };
    },
    set: async <T>(ref: StateRef, value: T): Promise<void> => {
      stores.stateStore[stateKey(ref)] = value;
    },
  };
}

/** Builds the ModsApi a hook receives as `$`. */
export function createModsApi(stores: MockStores): ModsApi {
  return {
    ui: uiApi(stores),
    fs: fsApi(stores),
    process: processApi(stores),
    command: {
      register: async (cmd: { name: string; description: string }) => {
        stores.registeredCommands.push({ name: cmd.name, description: cmd.description });
      },
    },
    session: {
      id: async () => stores.sessionIdentifier,
      cwd: async () => stores.sessionCwd,
    },
    clock: {
      now: async () => stores.clockNowMs,
    },
    state: stateApi(stores),
    http: {
      fetch: async () => {
        throw new Error('mock http: networkAccess not allowed in tests by default');
      },
    },
  };
}
