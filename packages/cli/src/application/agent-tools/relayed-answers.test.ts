// The behaviour a host sees is tested through a real client in mcp-server.test.ts. This is what it cannot see.
import { afterEach, expect, it, vi } from 'vitest';
import type { PromptSpec, ToolContextLike } from './elicitation-bridge.js';
import { openRelay, type OpenRequests } from './relayed-answers.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const spec = (key: string): PromptSpec => ({
  key, operation: 'elicit', summary: key, form: { message: key, requestedSchema: { type: 'object', properties: {} } },
  questions: [], requiredConfirmPhrase: null, actionDigest: key,
});

it('drops expired requests when it opens a new one, and keeps the rest', () => {
  const openRequests: OpenRequests = new Map();
  const ctx: ToolContextLike = { clientName: 'opencode', canElicit: false, openRequests, call: { name: 'kit_elicit', args: {} } };
  const start = Date.now();
  const now = vi.spyOn(Date, 'now');
  for (const [key, minutes] of [['old', 0], ['recent', 20], ['new', 31]] as const) {
    now.mockReturnValue(start + minutes * 60_000);
    openRelay(ctx, spec(key));
  }
  expect([...openRequests.values()].map((open) => open.spec.key)).toEqual(['recent', 'new']);
});
