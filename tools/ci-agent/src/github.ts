// tools/ci-agent/src/github.ts
//
// Minimal GitHub REST client: only what the two agents need, all fail-closed
// on non-2xx. Uses global fetch. The write token comes from CI_AGENT_TOKEN
// (GitHub App installation token minted by the workflow, preferred) falling
// back to GITHUB_TOKEN; reads accept the same resolution.

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** GitHub's per-field error codes (for example 'already_exists'), from a JSON error body. */
    readonly errorCodes: readonly string[] = [],
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

function errorCodesOf(body: string): string[] {
  try {
    const parsed = JSON.parse(body) as { errors?: unknown };
    if (!Array.isArray(parsed.errors)) return [];
    return parsed.errors.flatMap((e: unknown) => {
      const code = (e as { code?: unknown } | null)?.code;
      return typeof code === 'string' ? [code] : [];
    });
  } catch {
    return [];
  }
}

export interface RepoContext {
  readonly owner: string;
  readonly repo: string;
}

export function repoContext(): RepoContext {
  const raw = process.env.GITHUB_REPOSITORY ?? '';
  const parts = raw.split('/');
  const owner = parts[0] ?? '';
  const repo = parts[1] ?? '';
  if (owner === '' || repo === '') {
    throw new GitHubError('GITHUB_REPOSITORY is not set to "owner/name"', 0);
  }
  return { owner, repo };
}

/** CI_AGENT_TOKEN (App token) wins when present; GITHUB_TOKEN otherwise. */
/** A token for one scoped step (the App token for automatic fix pushes). Null restores the default. */
let authOverride: string | null = null;
export function setAuthOverride(token: string | null): void {
  authOverride = token !== null && token !== '' ? token : null;
}

export function authToken(): string {
  if (authOverride !== null) return authOverride;
  for (const name of ['CI_AGENT_TOKEN', 'GITHUB_TOKEN'] as const) {
    const value = process.env[name] ?? '';
    if (value !== '') return value;
  }
  throw new GitHubError('neither CI_AGENT_TOKEN nor GITHUB_TOKEN is set', 0);
}

/** Resolved per request so tests (and runners) can override it late. */
function apiBase(): string {
  return process.env.GITHUB_API_URL ?? 'https://api.github.com';
}

type Transport = (url: string, init: RequestInit) => Promise<Response>;

let transport: Transport = (url, init) => globalThis.fetch(url, init);

/** Replace the transport (offline unit tests only). */
export function setTransport(next: Transport | null): void {
  transport = next ?? ((url, init) => globalThis.fetch(url, init));
}

async function ghFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = path.startsWith('http') ? path : `${apiBase()}${path}`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${authToken()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'agentic-sdlc-kit-ci-agent',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  const res = await transport(url, { ...init, headers });
  if (!res.ok) {
    let text = '';
    try {
      text = await res.text();
    } catch {
      // body unreadable — the status code is enough
    }
    throw new GitHubError(
      `${init.method ?? 'GET'} ${path} failed (${res.status}): ${text.slice(0, 400)}`,
      res.status,
      errorCodesOf(text),
    );
  }
  return res;
}

async function ghJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await ghFetch(path, init);
  const text = await res.text();
  return (text === '' ? {} : JSON.parse(text)) as T;
}

function repoPath(): string {
  const { owner, repo } = repoContext();
  return `/repos/${owner}/${repo}`;
}

// ---------------------------------------------------------------------------
// Pull requests
// ---------------------------------------------------------------------------

export interface PullRequestHead {
  readonly ref: string;
  readonly sha: string;
  readonly repo?: { readonly full_name: string };
}

export interface PullRequest {
  readonly number: number;
  readonly title: string;
  readonly state: string;
  readonly draft: boolean;
  readonly body: string | null;
  readonly base: { readonly ref: string };
  readonly head: PullRequestHead;
  readonly labels?: ReadonlyArray<{ readonly name: string }>;
  readonly additions?: number;
  readonly deletions?: number;
  readonly changed_files?: number;
}

export async function getPullRequest(n: number): Promise<PullRequest> {
  return ghJson<PullRequest>(`${repoPath()}/pulls/${n}`);
}

/** One CI result on a commit: a check run, or a legacy commit status mapped onto the same shape. */
export interface CheckRun {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
}

const PAGE = 100;
const MAX_PAGES = 10;

/** Every check run on `sha`, across all apps. */
export async function listCheckRuns(sha: string): Promise<readonly CheckRun[]> {
  const runs: CheckRun[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await ghJson<{ check_runs?: CheckRun[] }>(`${repoPath()}/commits/${sha}/check-runs?per_page=${PAGE}&page=${page}`);
    const batch = r.check_runs ?? [];
    runs.push(...batch);
    if (batch.length < PAGE) break;
  }
  return runs;
}

/** Legacy commit statuses on `sha` (external CI), mapped onto the check-run shape. */
export async function listCommitStatuses(sha: string): Promise<readonly CheckRun[]> {
  const r = await ghJson<{ statuses?: Array<{ context: string; state: string }> }>(`${repoPath()}/commits/${sha}/status`);
  return (r.statuses ?? []).map((st) => ({
    name: st.context,
    status: st.state === 'pending' ? 'in_progress' : 'completed',
    conclusion: st.state === 'pending' ? null : st.state === 'success' ? 'success' : 'failure',
  }));
}

export interface PullRequestReview {
  readonly body: string | null;
}

export async function listReviews(n: number): Promise<readonly PullRequestReview[]> {
  const reviews: PullRequestReview[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await ghJson<PullRequestReview[]>(`${repoPath()}/pulls/${n}/reviews?per_page=${PAGE}&page=${page}`);
    reviews.push(...batch);
    if (batch.length < PAGE) break;
  }
  return reviews;
}

export async function getPullRequestDiff(n: number): Promise<string> {
  const res = await ghFetch(`${repoPath()}/pulls/${n}`, {
    headers: { Accept: 'application/vnd.github.diff+json' },
  });
  return res.text();
}

export async function listOpenPullRequests(base: string): Promise<readonly PullRequest[]> {
  return ghJson<readonly PullRequest[]>(
    `${repoPath()}/pulls?state=open&base=${encodeURIComponent(base)}&per_page=100`,
  );
}

export interface InlineReviewComment {
  readonly path: string;
  readonly line: number;
  readonly body: string;
}

/** Post exactly one advisory COMMENT review (never APPROVE/REQUEST_CHANGES). */
export async function createCommentReview(
  n: number,
  body: string,
  comments: readonly InlineReviewComment[],
  commitId: string,
): Promise<void> {
  await ghJson(`${repoPath()}/pulls/${n}/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      commit_id: commitId,
      body,
      event: 'COMMENT',
      comments: comments.map((c) => ({ path: c.path, line: c.line, side: 'RIGHT', body: c.body })),
    }),
  });
}

export async function createDraftPullRequest(
  head: string,
  base: string,
  title: string,
  body: string,
): Promise<{ readonly number: number }> {
  return ghJson<{ number: number }>(`${repoPath()}/pulls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, head, base, body, draft: true, maintainer_can_modify: false }),
  });
}

// ---------------------------------------------------------------------------
// Actions run introspection
// ---------------------------------------------------------------------------

export interface WorkflowRun {
  readonly id: number;
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly head_branch: string | null;
  readonly head_sha: string;
  readonly head_repository: { readonly full_name: string };
}

export async function getWorkflowRun(runId: number): Promise<WorkflowRun> {
  return ghJson<WorkflowRun>(`${repoPath()}/actions/runs/${runId}`);
}

export interface WorkflowJob {
  readonly id: number;
  readonly name: string;
  readonly conclusion: string | null;
  readonly html_url: string;
}

export async function listJobsForWorkflowRun(runId: number): Promise<readonly WorkflowJob[]> {
  const data = await ghJson<{ jobs: readonly WorkflowJob[] }>(
    `${repoPath()}/actions/runs/${runId}/jobs?per_page=100`,
  );
  return data.jobs;
}

/** Job logs (the endpoint 302s to a signed URL; fetch follows redirects). */
export async function downloadJobLogs(jobId: number): Promise<string> {
  const res = await ghFetch(`${repoPath()}/actions/jobs/${jobId}/logs`);
  return res.text();
}

// ---------------------------------------------------------------------------
// Contents & git data (autofix tree edits — never a local checkout)
// ---------------------------------------------------------------------------

export async function fetchFileContents(path: string, ref: string): Promise<string | null> {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  let res: Response;
  try {
    res = await ghFetch(`${repoPath()}/contents/${encoded}?ref=${encodeURIComponent(ref)}`);
  } catch (err) {
    if (err instanceof GitHubError && err.status === 404) return null;
    throw err;
  }
  const data = (await res.json()) as { content?: string; encoding?: string };
  if (data.content === undefined || data.encoding !== 'base64') {
    throw new GitHubError(`unexpected contents payload for ${path}`, 0);
  }
  return Buffer.from(data.content, 'base64').toString('utf8');
}

export interface GitCommit {
  readonly sha: string;
  readonly tree: { readonly sha: string };
  /** The commit message; the automatic-fix policy reads it to recognise its own commits. */
  readonly message?: string;
}

export async function getGitCommit(sha: string): Promise<GitCommit> {
  return ghJson<GitCommit>(`${repoPath()}/git/commits/${sha}`);
}

export async function createBlob(content: string): Promise<string> {
  const data = await ghJson<{ sha: string }>(`${repoPath()}/git/blobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, encoding: 'utf-8' }),
  });
  return data.sha;
}

export interface TreeEntry {
  readonly path: string;
  readonly mode: '100644';
  readonly type: 'blob';
  readonly sha: string;
}

export async function createTree(
  baseTreeSha: string,
  entries: readonly TreeEntry[],
): Promise<string> {
  const data = await ghJson<{ sha: string }>(`${repoPath()}/git/trees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_tree: baseTreeSha, tree: entries }),
  });
  return data.sha;
}

export async function createCommit(
  message: string,
  treeSha: string,
  parents: readonly string[],
): Promise<string> {
  const data = await ghJson<{ sha: string }>(`${repoPath()}/git/commits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, tree: treeSha, parents }),
  });
  return data.sha;
}

/** Creates refs/heads/<branch>; a 422 means the ref already exists. */
export async function createBranchRef(branch: string, sha: string): Promise<void> {
  await ghJson(`${repoPath()}/git/refs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha }),
  });
}

// ---------------------------------------------------------------------------
// Issues, comments and branch lookups (the issue pipeline)
// ---------------------------------------------------------------------------

export interface RepoIssue {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly state: 'open' | 'closed';
  readonly labels: readonly string[];
  readonly html_url: string;
  readonly created_at: string;
}

interface RawIssue {
  readonly number: number;
  readonly title: string;
  readonly body: string | null;
  readonly state: string;
  readonly labels: ReadonlyArray<{ name: string } | string>;
  readonly html_url: string;
  readonly created_at: string;
  readonly pull_request?: unknown;
}

function toRepoIssue(raw: RawIssue): RepoIssue {
  return {
    number: raw.number,
    title: raw.title,
    body: raw.body ?? '',
    state: raw.state === 'closed' ? 'closed' : 'open',
    labels: raw.labels.map((l) => (typeof l === 'string' ? l : l.name)),
    html_url: raw.html_url,
    created_at: raw.created_at,
  };
}

/** Issues (not pull requests) in the repository, all pages, optionally filtered by one label. */
export async function listRepoIssues(state: 'open' | 'closed' | 'all', label?: string): Promise<RepoIssue[]> {
  const out: RepoIssue[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const labelQuery = label === undefined ? '' : `&labels=${encodeURIComponent(label)}`;
    const batch = await ghJson<RawIssue[]>(`${repoPath()}/issues?state=${state}${labelQuery}&per_page=100&page=${page}`);
    for (const raw of batch) if (raw.pull_request === undefined) out.push(toRepoIssue(raw));
    if (batch.length < 100) break;
  }
  return out;
}

export async function createRepoIssue(input: {
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
}): Promise<{ readonly number: number; readonly html_url: string }> {
  return ghJson<{ number: number; html_url: string }>(`${repoPath()}/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: input.title, body: input.body, labels: [...input.labels] }),
  });
}

export interface IssueComment {
  readonly body: string;
  /** True when a GitHub App or bot wrote it. Anyone who can comment on an issue is a 'User'. */
  readonly fromBot: boolean;
}

/** Every comment on an issue, all pages, so the newest attempt markers are never missed. */
export async function listIssueComments(issueNumber: number): Promise<IssueComment[]> {
  const out: IssueComment[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await ghJson<Array<{ body: string | null; user?: { type?: string } | null }>>(
      `${repoPath()}/issues/${issueNumber}/comments?per_page=100&page=${page}`,
    );
    for (const c of batch) {
      out.push({ body: c.body ?? '', fromBot: c.user?.type === 'Bot' });
    }
    if (batch.length < 100) break;
  }
  return out;
}

/** Posts a comment and returns its id, so the same comment can be updated when the attempt ends. */
export async function createIssueComment(issueNumber: number, body: string): Promise<number> {
  const comment = await ghJson<{ id: number }>(`${repoPath()}/issues/${issueNumber}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return comment.id;
}

export async function updateIssueComment(commentId: number, body: string): Promise<void> {
  await ghJson(`${repoPath()}/issues/comments/${commentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
}

export async function getDefaultBranchName(): Promise<string> {
  const repo = await ghJson<{ default_branch: string }>(repoPath());
  return repo.default_branch;
}

export async function getBranchHeadSha(branch: string): Promise<string> {
  const ref = await ghJson<{ object: { sha: string } }>(`${repoPath()}/git/ref/heads/${encodeURIComponent(branch)}`);
  return ref.object.sha;
}

type PullHeadBatch = Array<{ head: { ref: string; repo: { full_name: string } | null } }>;

/**
 * Head branch names of this repository's open pull requests, so a repair does not stack a second PR on an open
 * one. A fork PR may use any branch name, so forks are excluded: a fork must not block a repair.
 */
export async function listOpenPullRequestHeads(): Promise<string[]> {
  const { owner, repo } = repoContext();
  const out: string[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await ghJson<PullHeadBatch>(
      `${repoPath()}/pulls?state=open&per_page=100&page=${page}`,
    );
    for (const pr of batch) {
      // Owner and repository names are case-insensitive on GitHub, so the comparison is too.
      const same = pr.head.repo?.full_name?.toLowerCase() === `${owner}/${repo}`.toLowerCase();
      if (same) out.push(pr.head.ref);
    }
    if (batch.length < 100) break;
  }
  return out;
}

/**
 * True when the token authenticates as a person. Attempt markers would then be user-authored, the attempt cap
 * could never engage, and a repair would retry the same issue forever. An installation token (GitHub App or
 * GITHUB_TOKEN) cannot read /user, which is the expected case.
 */
export async function tokenIsUser(): Promise<boolean> {
  try {
    const user = await ghJson<{ type?: string }>('/user');
    // Logs the account type only, never the login: the run log is public.
    console.log(`token check: /user answered with account type '${user.type ?? 'none'}'`);
    return user.type === 'User';
  } catch (err) {
    // An installation token is refused /user with this permission message. Anything else (a rate limit, a user
    // token denied profile access, a transient failure) is unknown, so it is rethrown: none of it may read as
    // "not a person" and let a repair past the attempt cap.
    if (
      err instanceof GitHubError &&
      err.status === 403 &&
      err.message.includes('Resource not accessible by integration')
    ) {
      console.log('token check: /user refused with the integration message, so the token is an installation token');
      return false;
    }
    const detail = err instanceof GitHubError ? `HTTP ${err.status}` : 'no HTTP status';
    console.log(`token check: /user failed (${detail}), so the token type is unknown and the repair stops`);
    throw err;
  }
}

/** Creates a label if it does not exist. An existing label (422) is not an error. */
export async function ensureLabel(name: string, color = 'ededed'): Promise<void> {
  try {
    await ghJson(`${repoPath()}/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color }),
    });
  } catch (err) {
    // GitHub answers 422 both for a label that exists and for a rejected name or colour. Only the
    // first is benign; the error code tells them apart, so a failed create is never skipped silently.
    const benign =
      err instanceof GitHubError && err.status === 422 && err.errorCodes.includes('already_exists');
    if (benign) return;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Automatic fixes (tools/ci-agent/src/autofix): reads for the policy, one ref update for the push
// ---------------------------------------------------------------------------

export interface PullRequestReviewState {
  readonly state: string;
  /** True when a bot wrote the review; a person's approval is what the policy protects. */
  readonly fromBot: boolean;
}

export async function listPullRequestReviewStates(n: number): Promise<PullRequestReviewState[]> {
  const out: PullRequestReviewState[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await ghJson<Array<{ state: string; user?: { type?: string } | null }>>(
      `${repoPath()}/pulls/${n}/reviews?per_page=${PAGE}&page=${page}`,
    );
    for (const r of batch) out.push({ state: r.state, fromBot: r.user?.type === 'Bot' });
    if (batch.length < PAGE) break;
  }
  return out;
}

/** Commit messages on the pull request, all pages. Used to count the automatic commits already made. */
export async function listPullRequestCommitMessages(n: number): Promise<string[]> {
  const out: string[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const batch = await ghJson<Array<{ commit: { message: string } }>>(
      `${repoPath()}/pulls/${n}/commits?per_page=${PAGE}&page=${page}`,
    );
    for (const c of batch) out.push(c.commit.message);
    if (batch.length < PAGE) break;
  }
  return out;
}

/**
 * Moves refs/heads/<branch> to a commit, without force. The update is refused unless the branch is still where the
 * commit was built from (a fast-forward), so a head that moved meanwhile is never overwritten.
 */
export async function updateBranchRef(branch: string, sha: string): Promise<void> {
  await ghJson(`${repoPath()}/git/refs/heads/${branch.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha, force: false }),
  });
}

/** The file mode of one path in a commit's tree. A truncated tree is an error, never a guess. */
export async function fileModeAt(commitSha: string, path: string): Promise<string | null> {
  const commit = await getGitCommit(commitSha);
  const tree = await ghJson<{ truncated?: boolean; tree: Array<{ path: string; mode: string }> }>(
    `${repoPath()}/git/trees/${commit.tree.sha}?recursive=1`,
  );
  if (tree.truncated === true) throw new GitHubError(`tree of ${commitSha} is truncated; mode of ${path} unknown`, 0);
  return tree.tree.find((e) => e.path === path)?.mode ?? null;
}

