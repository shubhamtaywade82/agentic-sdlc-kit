import type { Command, CommandContext, CommandResult } from './types.js';

export const llmCommand: Command = {
  name: 'llm',
  summary: 'Optional LLM assist (Ollama local/cloud) for suggestions.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const help = ctx.argv.includes('--help') || ctx.argv.includes('-h');
    if (help) {
      ctx.stdout(['kit llm — Optional LLM assist.', '', 'USAGE:', '  kit llm status', '  kit llm complete "<prompt>"', ''].join('\n'));
      return { exitCode: 0 };
    }
    const sub = ctx.argv[0];
    if (sub === 'status') {
      try {
        const mod = (await import('@agentic-sdlc-kit/llm')) as unknown as {
          createAssistFromEnv: () => Promise<{ id: string; complete: (r: { task: string; prompt: string }) => Promise<{ content: string }> } | null>;
        };
        const assist = await mod.createAssistFromEnv();
        if (!assist) {
          ctx.stdout('llm assist: disabled (KIT_LLM_PROVIDER=none or unsupported provider)');
          return { exitCode: 0 };
        }
        ctx.stdout(`llm assist: available (${assist.id})`);
        return { exitCode: 0 };
      } catch (err) {
        ctx.stdout(`llm assist: unavailable (${(err as Error).message})`);
        return { exitCode: 0 };
      }
    }
    if (sub === 'complete') {
      const prompt = ctx.argv.slice(1).join(' ').trim();
      if (!prompt) {
        ctx.stderr('kit llm complete: missing prompt');
        return { exitCode: 2 };
      }
      try {
        const mod = (await import('@agentic-sdlc-kit/llm')) as unknown as {
          createAssistFromEnv: () => Promise<{ id: string; complete: (r: { task: string; prompt: string }) => Promise<{ content: string }> } | null>;
        };
        const assist = await mod.createAssistFromEnv();
        if (!assist) {
          ctx.stdout('llm assist: disabled');
          return { exitCode: 0 };
        }
        const out = await assist.complete({ task: 'assist', prompt });
        ctx.stdout(out.content);
        return { exitCode: 0 };
      } catch (err) {
        ctx.stderr(`llm assist failed: ${(err as Error).message}`);
        return { exitCode: 1 };
      }
    }
    ctx.stderr('kit llm: unknown subcommand. Use status or complete.');
    return { exitCode: 2 };
  },
};