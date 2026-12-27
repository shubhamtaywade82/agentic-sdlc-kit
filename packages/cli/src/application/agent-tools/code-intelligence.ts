// packages/cli/src/application/agent-tools/code-intelligence.ts
//
// The kit_code_* tools: the assistant's view of the indexed codebase. Each call reads the project's
// code-intelligence profile and reaches the provider through the external broker, so the grant and
// the execution record apply to every call. An unconfigured project answers `disabled`. A provider
// that cannot answer answers `unavailable`, unless the profile sets failOpen to false: then the call
// fails, because the project declared that it cannot proceed without the architecture context.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  KitCodeChangedImpactInputSchema,
  KitCodeContextInputSchema,
  KitCodeExplainInputSchema,
  KitCodeGraphInputSchema,
  KitCodeHealthInputSchema,
  KitCodeImpactInputSchema,
  KitCodePathInputSchema,
  KitCodeSearchInputSchema,
  KitCodeSourceInputSchema,
  KitCodeSymbolInputSchema,
  type ProjectProfile,
} from '@agentic-sdlc-kit/contracts';
import { parseProfileFromYaml } from '@agentic-sdlc-kit/core';
import type { RailsFlowExplorerProvider } from '../code-intelligence/rails-flow-provider.js';
import { truncation } from '../code-intelligence/flow-provider/truncation.js';
import {
  createCodeIntelligenceProvider,
  type CreatedCodeIntelligence,
  ProviderRefusedError,
} from '../code-intelligence/rfe-bridge.js';
import type { RegistryLocation } from '../external-mcp/index.js';

type Result =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: string };
type RepoId = () => Promise<string>;

/** The one capability the handlers need from a contract schema; every Zod schema satisfies it. */
interface Parser<T> {
  safeParse(
    input: unknown,
  ): { success: true; data: T } | { success: false; error: { message: string } };
}

const CONTEXT_SEARCH_LIMIT = 10;
const CONTEXT_EDGE_LIMIT = 25;
const CONTEXT_DEFAULT_FOCUS = 3;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function memo<T>(fn: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => (pending ??= fn());
}

async function readProfile(projectRoot: string): Promise<ProjectProfile | undefined> {
  let yaml: string;
  try {
    yaml = await fs.readFile(path.join(projectRoot, '.ai-kit', 'project.yml'), 'utf8');
  } catch {
    return undefined;
  }
  const parsed = parseProfileFromYaml(yaml);
  if (!parsed.ok) throw new Error(`.ai-kit/project.yml is invalid: ${parsed.error.message}`);
  return parsed.value;
}

function unavailable(created: CreatedCodeIntelligence, reason: string): Result {
  if (created.failOpen) return { ok: true, value: { status: 'unavailable', reason } };
  return {
    ok: false,
    error: `code intelligence is required by this project (failOpen: false) and is unavailable: ${reason}`,
  };
}

type Call = (provider: RailsFlowExplorerProvider, repoId: RepoId) => Promise<unknown>;

/** The project and, for tests or a relocated registry, where the user registry lives. */
export interface CodeContext {
  readonly projectRoot: string;
  readonly registry?: RegistryLocation;
}

/** Runs one provider call for the project, reporting disabled or unavailable states as values. */
export async function runWithProvider(ctx: CodeContext, call: Call): Promise<Result> {
  const { projectRoot } = ctx;
  let profile: ProjectProfile | undefined;
  try {
    profile = await readProfile(projectRoot);
  } catch (err) {
    return { ok: false, error: messageOf(err) };
  }
  const created = profile
    ? createCodeIntelligenceProvider({
        profile,
        projectRoot,
        ...(ctx.registry ? { registry: ctx.registry } : {}),
      })
    : null;
  if (created === null) {
    return {
      ok: true,
      value: { status: 'disabled', reason: 'the project profile has no codeIntelligence section' },
    };
  }
  const repoId = memo(
    async () => (await created.provider.discoverProject(projectRoot)).registeredId,
  );
  try {
    return { ok: true, value: { status: 'ok', result: await call(created.provider, repoId) } };
  } catch (err) {
    if (err instanceof ProviderRefusedError) {
      return { ok: true, value: { status: 'refused', reason: err.message } };
    }
    return unavailable(created, messageOf(err));
  }
}

async function handle<T>(
  schema: Parser<T>,
  input: unknown,
  ctx: CodeContext,
  call: (provider: RailsFlowExplorerProvider, repoId: RepoId, value: T) => Promise<unknown>,
): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: `invalid input: ${parsed.error.message}` };
  return runWithProvider(ctx, (provider, repoId) => call(provider, repoId, parsed.data));
}

/** The feature's search matches, each with its own edges, direct callers and tests: bounded by focusLimit. */
async function contextPack(
  provider: RailsFlowExplorerProvider,
  repoId: RepoId,
  input: { readonly query: string; readonly focusLimit?: number },
): Promise<unknown> {
  const search = await provider.searchFeature(await repoId(), input.query, CONTEXT_SEARCH_LIMIT);
  const focus = [];
  for (const match of search.matches.slice(0, input.focusLimit ?? CONTEXT_DEFAULT_FOCUS)) {
    const detail = await provider.getSymbol(await repoId(), input.query, match.id);
    const impact = await provider.symbolImpact(await repoId(), input.query, match.id);
    const edgesDropped =
      Math.max(detail.incoming.length, detail.outgoing.length) > CONTEXT_EDGE_LIMIT;
    focus.push({
      symbol: match,
      incoming: detail.incoming.slice(0, CONTEXT_EDGE_LIMIT),
      outgoing: detail.outgoing.slice(0, CONTEXT_EDGE_LIMIT),
      directCallers: impact.directCallers,
      relatedTests: impact.relatedTests,
      unverifiedRisks: impact.unverifiedRisks,
      ...truncation([detail.truncated, impact.truncated, edgesDropped]),
    });
  }
  return { provenance: search.provenance, notes: search.notes, focus };
}

type Handler = (input: unknown, ctx: CodeContext) => Promise<Result>;

/** One handler per tool. A table keeps each entry on its own line and the router a single lookup. */
const HANDLERS = new Map<string, Handler>([
  [
    'kit_code_health',
    (input, ctx) => handle(KitCodeHealthInputSchema, input, ctx, (p) => p.health()),
  ],
  [
    'kit_code_search',
    (input, ctx) =>
      handle(KitCodeSearchInputSchema, input, ctx, async (p, repo, i) =>
        p.searchFeature(await repo(), i.query, i.limit),
      ),
  ],
  [
    'kit_code_graph',
    (input, ctx) =>
      handle(KitCodeGraphInputSchema, input, ctx, async (p, repo, i) =>
        p.getFeatureGraph(await repo(), i.query, {
          mode: i.mode,
          focus: i.focus,
          maxDepth: i.maxDepth,
        }),
      ),
  ],
  [
    'kit_code_symbol',
    (input, ctx) =>
      handle(KitCodeSymbolInputSchema, input, ctx, async (p, repo, i) =>
        p.getSymbol(await repo(), i.query, i.symbolId),
      ),
  ],
  [
    'kit_code_source',
    (input, ctx) =>
      handle(KitCodeSourceInputSchema, input, ctx, async (p, repo, i) =>
        p.getSource(await repo(), i.file, { startLine: i.startLine, endLine: i.endLine }),
      ),
  ],
  [
    'kit_code_path',
    (input, ctx) =>
      handle(KitCodePathInputSchema, input, ctx, async (p, repo, i) =>
        p.findPath(await repo(), i.query, i.sourceId, i.targetId),
      ),
  ],
  [
    'kit_code_impact',
    (input, ctx) =>
      handle(KitCodeImpactInputSchema, input, ctx, async (p, repo, i) =>
        p.symbolImpact(await repo(), i.query, i.symbolId),
      ),
  ],
  [
    'kit_code_changed_impact',
    (input, ctx) =>
      handle(KitCodeChangedImpactInputSchema, input, ctx, async (p, repo, i) =>
        i.sourceOnly === true
          ? p.analyzeSourceImpact(await repo(), i.query, i.files)
          : p.analyzeImpact(await repo(), i.query, i.files),
      ),
  ],
  [
    'kit_code_explain',
    (input, ctx) =>
      handle(KitCodeExplainInputSchema, input, ctx, async (p, repo, i) =>
        p.explainEdge(await repo(), i.query, i.edgeId),
      ),
  ],
  ['kit_code_context', (input, ctx) => handle(KitCodeContextInputSchema, input, ctx, contextPack)],
]);

/** Routes one kit_code_* call. Unknown names are refused, never guessed. */
export async function callCodeIntelligenceTool(
  name: string,
  input: unknown,
  ctx: CodeContext,
): Promise<Result> {
  const handler = HANDLERS.get(name);
  return handler ? handler(input, ctx) : { ok: false, error: `unknown tool '${name}'` };
}
