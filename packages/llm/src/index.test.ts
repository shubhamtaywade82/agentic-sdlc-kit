import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createAssistFromEnv } from './index.js';

describe('llm assist', () => {
  const prev = process.env.KIT_LLM_PROVIDER;
  afterEach(() => {
    if (prev === undefined) delete process.env.KIT_LLM_PROVIDER;
    else process.env.KIT_LLM_PROVIDER = prev;
  });

  it('returns null when disabled', async () => {
    process.env.KIT_LLM_PROVIDER = 'none';
    expect(await createAssistFromEnv()).toBeNull();
  });
});