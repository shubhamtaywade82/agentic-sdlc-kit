// Optional LLM assist adapter for the Agentic SDLC Kit.
//
// This package is the only place that knows about a concrete LLM provider.
// Core and CLI stay provider-agnostic; they consume the LlmAssist port below.
// The adapter is optional: callers must handle its absence gracefully.

import type { ModelAssistanceProvider, ModelAssistanceRequest, ModelAssistanceResponse, ModelAssistanceHealth } from '@agentic-sdlc-kit/contracts';

export interface LlmAssistOptions {
  host?: string;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

export type LlmAssist = ModelAssistanceProvider;

export async function createOllamaAssist(opts: LlmAssistOptions = {}): Promise<LlmAssist> {
  const { OllamaClient } = await import('@nemesis-oss/ollama-sdk');
  const baseUrl = opts.host ?? process.env.OLLAMA_HOST ?? 'http://localhost:11434';
  const apiKey = opts.apiKey ?? process.env.OLLAMA_API_KEY;
  const model = opts.model ?? process.env.OLLAMA_MODEL ?? 'llama3.2';
  const timeoutMs = opts.timeoutMs ?? Number(process.env.OLLAMA_TIMEOUT_MS ?? 120000);
  const client = new OllamaClient({ baseUrl, apiKey, timeoutMs });
  return {
    id: 'ollama',
    async healthCheck(): Promise<ModelAssistanceHealth> {
      try {
        await client.chatText({ model, messages: [{ role: 'user', content: 'ping' }] });
        return { available: true };
      } catch (err) {
        return { available: false, message: (err as Error).message };
      }
    },
    async complete(request: ModelAssistanceRequest): Promise<ModelAssistanceResponse> {
      const content = await client.chatText({ model, messages: [{ role: 'user', content: request.prompt }] });
      return { provider: 'ollama', model, content };
    },
  };
}

export async function createAssistFromEnv(): Promise<LlmAssist | null> {
  const provider = (process.env.KIT_LLM_PROVIDER ?? 'ollama').toLowerCase();
  if (provider === 'none') return null;
  if (provider === 'ollama') return createOllamaAssist();
  return null;
}