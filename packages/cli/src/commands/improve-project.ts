// packages/cli/src/commands/improve-project.ts
//
// `kit improve issues --target project` (ADR-0028 P2.3). Findings about the user's own repository
// become issues in that same repository, never upstream. The default is a dry run that needs no
// token and makes no GitHub call; --sync writes. Writes stop at the first failure and are never
// retried, so a re-run finds anything already written by its key instead of filing it twice.
// Exit codes: 0 done, 1 some issue was withheld by the privacy gate, 2 usage or runtime error.
import path from 'node:path';
import { improvement } from '@agentic-sdlc-kit/core';
import type { CommandContext, CommandResult } from './types.js';
import {
  createGitHubApi,
  type GitHubApi,
  type GitHubApiOptions,
} from '../application/improvement/github-api.js';
import { resolveRepo, resolveToken } from '../application/improvement/github-context.js';
import type { GhRunner } from '../application/improvement/upstream.js';

export interface ProjectIssueOptions {
  readonly sync: boolean;
  readonly format: 'json' | 'md';
  readonly repo?: string;
  readonly ignoreFile?: string;
  readonly extraIgnores: ReadonlyArray<string>;
}

export interface ProjectIssueDeps {
  readonly gh: GhRunner;
  readonly env: NodeJS.ProcessEnv;
  readonly github: (opts: GitHubApiOptions) => GitHubApi;
}

export const defaultGitHub = (opts: GitHubApiOptions): GitHubApi => createGitHubApi(opts);

interface Entry {
  readonly kind: string;
  readonly key: string;
  readonly title: string;
  readonly issue?: number;
  readonly url?: string;
  readonly rules?: ReadonlyArray<string>;
  readonly labels?: ReadonlyArray<string>;
  readonly body?: string;
}

interface Outcome {
  readonly entries: Entry[];
  readonly error?: string;
}

async function draftsFor(root: string, opts: ProjectIssueOptions) {
  const report = await improvement.scanRepo({
    root,
    ...(opts.ignoreFile !== undefined ? { ignoreFile: opts.ignoreFile } : {}),
    extraIgnores: opts.extraIgnores,
  });
  return improvement.groupFindings(report.findings).map((g) => improvement.renderProjectIssue(g));
}

/** A dry run shows each draft as written; it cannot know which issues already exist. */
function dryRunEntry(a: improvement.SyncAction): Entry {
  if (a.kind !== 'create') return a;
  return { kind: 'draft', key: a.key, title: a.title, labels: a.draft.labels, body: a.draft.body };
}

function linkedEntry(a: improvement.SyncAction): Entry {
  if (a.kind === 'blocked') return a;
  if (a.kind === 'create' || a.kind === 'update')
    return { kind: a.kind, key: a.key, title: a.title };
  return { kind: a.kind, key: a.key, title: a.title, issue: a.issue, url: a.url };
}

async function apply(
  api: GitHubApi,
  plan: ReadonlyArray<improvement.SyncAction>,
): Promise<Outcome> {
  const entries: Entry[] = [];
  for (const a of plan) {
    try {
      if (a.kind === 'create') {
        const i = await api.createIssue({
          title: a.draft.title,
          body: a.draft.body,
          labels: a.draft.labels,
        });
        entries.push({ kind: 'created', key: a.key, title: a.title, issue: i.number, url: i.url });
      } else if (a.kind === 'update') {
        await api.updateIssueBody(a.issue, a.draft.body);
        entries.push({ kind: 'updated', key: a.key, title: a.title, issue: a.issue, url: a.url });
      } else entries.push(linkedEntry(a));
    } catch (err) {
      return { entries, error: `sync stopped: ${(err as Error).message}` };
    }
  }
  return { entries };
}

async function connect(ctx: CommandContext, opts: ProjectIssueOptions, deps: ProjectIssueDeps) {
  const repo = await resolveRepo(ctx.cwd, opts.repo, deps.env);
  if (typeof repo === 'string') return repo;
  const token = await resolveToken(deps.env, deps.gh);
  if (token === undefined)
    return 'no GitHub token: set GITHUB_TOKEN or GH_TOKEN, or log in with gh';
  return { api: deps.github({ token, repo }), slug: `${repo.owner}/${repo.name}` };
}

function summary(entries: ReadonlyArray<Entry>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of entries) counts[e.kind] = (counts[e.kind] ?? 0) + 1;
  return counts;
}

function markdown(mode: string, repo: string | undefined, entries: ReadonlyArray<Entry>): string {
  const head = `kit improve issues --target project (${mode}${repo ? `, ${repo}` : ''})`;
  const lines = entries.map((e) => {
    const ref = e.issue !== undefined ? ` #${e.issue}` : '';
    const why = e.rules ? ` (blocked by ${e.rules.join(', ')})` : '';
    return `- ${e.kind}${ref}: ${e.title}${why}`;
  });
  const counts = Object.entries(summary(entries)).map(([k, n]) => `${n} ${k}`);
  return [
    head,
    '',
    ...(lines.length > 0 ? lines : ['- nothing to report']),
    '',
    `Summary: ${counts.join(', ') || 'none'}`,
    '',
  ].join('\n');
}

function emit(
  ctx: CommandContext,
  opts: ProjectIssueOptions,
  mode: string,
  repo: string | undefined,
  entries: Entry[],
): void {
  if (opts.format === 'md') ctx.stdout(markdown(mode, repo, entries));
  else
    ctx.stdout(
      `${JSON.stringify({ mode, ...(repo ? { repo } : {}), summary: summary(entries), entries }, null, 2)}\n`,
    );
}

function finish(ctx: CommandContext, entries: ReadonlyArray<Entry>, error?: string): CommandResult {
  if (error !== undefined) {
    ctx.stderr(`kit improve: ${error}\n`);
    return { exitCode: 2, message: error };
  }
  const blocked = entries.filter((e) => e.kind === 'blocked').length;
  if (blocked > 0)
    ctx.stderr(
      `kit improve: ${blocked} issue(s) withheld by the privacy gate; see the blocked entries.\n`,
    );
  return { exitCode: blocked > 0 ? 1 : 0 };
}

type Drafts = ReturnType<typeof improvement.renderProjectIssue>[];

/** Drafts, or the error line to report. Error class and first line only: never file contents. */
async function tryDrafts(root: string, opts: ProjectIssueOptions): Promise<Drafts | string> {
  try {
    return await draftsFor(path.resolve(root), opts);
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    return `scan failed: ${e.code ?? e.name}: ${(e.message ?? '').split('\n')[0] ?? ''}`;
  }
}

async function sync(
  ctx: CommandContext,
  opts: ProjectIssueOptions,
  deps: ProjectIssueDeps,
  drafts: Drafts,
) {
  const conn = await connect(ctx, opts, deps);
  if (typeof conn === 'string') return finish(ctx, [], conn);
  let existing;
  try {
    existing = await conn.api.listIssuesByLabel(improvement.DISCOVERED_LABEL);
  } catch (err) {
    return finish(ctx, [], `sync stopped: ${(err as Error).message}`);
  }
  const outcome = await apply(conn.api, improvement.planIssueSync(drafts, existing));
  emit(ctx, opts, 'sync', conn.slug, outcome.entries);
  return finish(ctx, outcome.entries, outcome.error);
}

export async function projectIssues(
  ctx: CommandContext,
  root: string,
  opts: ProjectIssueOptions,
  deps: ProjectIssueDeps,
): Promise<CommandResult> {
  const drafts = await tryDrafts(root, opts);
  if (typeof drafts === 'string') return finish(ctx, [], drafts);
  if (opts.sync) return sync(ctx, opts, deps, drafts);
  const entries = improvement.planIssueSync(drafts, []).map(dryRunEntry);
  emit(ctx, opts, 'dry-run', undefined, entries);
  return finish(ctx, entries);
}
