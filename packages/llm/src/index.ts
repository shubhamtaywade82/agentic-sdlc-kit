// Optional LLM assist adapter for the Agentic SDLC Kit.
//
// This package is the only place that knows about a concrete LLM provider.
// Core and CLI stay provider-agnostic; they consume the LlmAssist port below.
// The adapter is optional: callers must handle its absence gracefully.

export interface LlmAssistOptions {
  host?: string;
  apiKey?: string;
  model?: string;
}

export interface LlmAssist {
  readonly provider: string;
  complete(prompt: string): Promise<string>;
}

export async function createOllamaAssist(opts: LlmAssistOptions = {}): Promise<LlmAssist> {
  const { OllamaClient } = await import('@nemesis-oss/ollama-sdk');
  const baseUrl = opts.host ?? process.env.OLLAMA_HOST ?? 'http://localhost:11434';
  const apiKey = opts.apiKey ?? process.env.OLLAMA_API_KEY;
  const model = opts.model ?? process.env.OLLAMA_MODEL ?? 'llama3.2';
  const client = new OllamaClient({ baseUrl, apiKey });
  return {
    provider: 'ollama',
    async complete(prompt: string): Promise<string> {
      return client.chatText({ model, messages: [{ role: 'user', content: prompt }] });
    },
  };
}

export async function createAssistFromEnv(): Promise<LlmAssist | null> {
  const provider = (process.env.KIT_LLM_PROVIDER ?? 'ollama').toLowerCase();
  if (provider === 'none') return null;
  if (provider === 'ollama') return createOllamaAssist();
  return null;
}