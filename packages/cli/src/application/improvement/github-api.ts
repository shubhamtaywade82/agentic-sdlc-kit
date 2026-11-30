// packages/cli/src/application/improvement/github-api.ts
//
// Minimal GitHub REST adapter for `kit improve` (ADR-0028 P2.2): issues in the user's own
// repository, a collaborator's permission, and workflow dispatch. Uses Node's fetch, with no new
// dependency.
//
// Failure policy: a read is retried once after a 5xx or a network error. A write is never retried,
// because a write that timed out may still have happened; the next sync finds it by its key
// instead of filing it twice. Every failure is a GitHubApiError with a message a user can act on.

export interface GitHubRepo {
  readonly owner: string;
  readonly name: string;
}

export interface GitHubApiOptions {
  readonly token: string;
  readonly repo: GitHubRepo;
  readonly baseUrl?: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

export interface IssueSummary {
  readonly number: number;
  readonly state: 'open' | 'closed';
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly labels: ReadonlyArray<string>;
}

export interface NewIssue {
  readonly title: string;
  readonly body: string;
  readonly labels: ReadonlyArray<string>;
}

export interface GitHubApi {
  listIssuesByLabel(label: string): Promise<IssueSummary[]>;
  createIssue(issue: NewIssue): Promise<IssueSummary>;
  updateIssueBody(issueNumber: number, body: string): Promise<IssueSummary>;
  permissionOf(username: string): Promise<string>;
  dispatchWorkflow(
    file: string,
    ref: string,
    inputs: Readonly<Record<string, string>>,
  ): Promise<void>;
  defaultBranch(): Promise<string>;
}

export class GitHubApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubApiError';
  }
}

const MAX_PAGES = 20;

function explain(status: number, headers: Headers, what: string): string {
  if (status === 401)
    return `GitHub rejected the token (401) for ${what}. Check GITHUB_TOKEN or GH_TOKEN.`;
  if (status === 403 && headers.get('x-ratelimit-remaining') === '0') {
    return `GitHub rate limit reached (403) for ${what}. Try again after the limit resets.`;
  }
  if (status === 403)
    return `GitHub refused ${what} (403): the token lacks the permission it needs.`;
  if (status === 404)
    return `GitHub could not find ${what} (404). Check the repository and the token's access.`;
  if (status >= 500) return `GitHub server error (${status}) for ${what}.`;
  return `GitHub returned ${status} for ${what}.`;
}

interface IssueJson {
  number: number;
  state: string;
  title: string;
  body: string | null;
  html_url: string;
  labels: Array<{ name: string } | string>;
  pull_request?: unknown;
}

function toSummary(j: IssueJson): IssueSummary {
  return {
    number: j.number,
    state: j.state === 'closed' ? 'closed' : 'open',
    title: j.title,
    body: j.body ?? '',
    url: j.html_url,
    labels: j.labels.map((l) => (typeof l === 'string' ? l : l.name)),
  };
}

type Requester = (method: string, path: string, body?: unknown) => Promise<unknown>;

interface Transport {
  readonly base: string;
  readonly doFetch: typeof fetch;
  readonly headers: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
}

function transportOf(opts: GitHubApiOptions): Transport {
  const headers = {
    authorization: `Bearer ${opts.token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'agentic-sdlc-kit',
    'content-type': 'application/json',
  };
  const base = (opts.baseUrl ?? 'https://api.github.com').replace(/\/$/, '');
  return { base, doFetch: opts.fetch ?? fetch, headers, timeoutMs: opts.timeoutMs ?? 30_000 };
}

async function sendOnce(
  t: Transport,
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const init: RequestInit = {
    method,
    headers: t.headers,
    signal: AbortSignal.timeout(t.timeoutMs),
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  let res: Response;
  try {
    res = await t.doFetch(`${t.base}${path}`, init);
  } catch (err) {
    throw new GitHubApiError(0, `network error for ${method} ${path}: ${(err as Error).message}`);
  }
  if (!res.ok)
    throw new GitHubApiError(res.status, explain(res.status, res.headers, `${method} ${path}`));
  const text = await res.text();
  return text.length > 0 ? JSON.parse(text) : undefined;
}

const retryable = (err: unknown): boolean =>
  err instanceof GitHubApiError && (err.status === 0 || err.status >= 500);

function requester(opts: GitHubApiOptions): Requester {
  const t = transportOf(opts);
  return async (method, path, body) => {
    if (method !== 'GET') return sendOnce(t, method, path, body);
    try {
      return await sendOnce(t, method, path);
    } catch (err) {
      if (retryable(err)) return sendOnce(t, method, path);
      throw err;
    }
  };
}

async function listByLabel(
  req: Requester,
  repoPath: string,
  label: string,
): Promise<IssueSummary[]> {
  const out: IssueSummary[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const q = `labels=${encodeURIComponent(label)}&state=all&per_page=100&page=${page}`;
    const items = (await req('GET', `${repoPath}/issues?${q}`)) as IssueJson[];
    out.push(...items.filter((i) => i.pull_request === undefined).map(toSummary));
    if (items.length < 100) break;
  }
  return out;
}

async function permission(req: Requester, repoPath: string, user: string): Promise<string> {
  try {
    const res = (await req(
      'GET',
      `${repoPath}/collaborators/${encodeURIComponent(user)}/permission`,
    )) as {
      permission?: string;
    };
    return res.permission ?? 'none';
  } catch (err) {
    if (err instanceof GitHubApiError && err.status === 404) return 'none';
    throw err;
  }
}

export function createGitHubApi(opts: GitHubApiOptions): GitHubApi {
  const req = requester(opts);
  const repoPath = `/repos/${encodeURIComponent(opts.repo.owner)}/${encodeURIComponent(opts.repo.name)}`;
  return {
    listIssuesByLabel: (label) => listByLabel(req, repoPath, label),
    createIssue: async (issue) =>
      toSummary(
        (await req('POST', `${repoPath}/issues`, {
          ...issue,
          labels: [...issue.labels],
        })) as IssueJson,
      ),
    updateIssueBody: async (n, body) =>
      toSummary((await req('PATCH', `${repoPath}/issues/${n}`, { body })) as IssueJson),
    permissionOf: (user) => permission(req, repoPath, user),
    dispatchWorkflow: async (file, ref, inputs) => {
      await req('POST', `${repoPath}/actions/workflows/${encodeURIComponent(file)}/dispatches`, {
        ref,
        inputs,
      });
    },
    defaultBranch: async () =>
      ((await req('GET', repoPath)) as { default_branch: string }).default_branch,
  };
}
