import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGitHubApi, GitHubApiError, type GitHubApi } from './github-api.js';

interface Seen {
  readonly method: string;
  readonly url: string;
  readonly auth: string | undefined;
  readonly body: string;
}
type Reply = (req: Seen) => { status: number; json?: unknown; headers?: Record<string, string> };

let server: Server;
let seen: Seen[];
let replies: Reply[];
let api: GitHubApi;

const issue = (n: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  number: n,
  state: 'open',
  title: `t${n}`,
  body: `b${n}`,
  html_url: `https://example.invalid/i/${n}`,
  labels: [{ name: 'sdlc:discovered' }],
  ...extra,
});

function handle(req: IncomingMessage, res: ServerResponse): void {
  let body = '';
  req.on('data', (c: Buffer) => (body += c.toString()));
  req.on('end', () => {
    const s: Seen = {
      method: req.method ?? '',
      url: req.url ?? '',
      auth: req.headers.authorization,
      body,
    };
    seen.push(s);
    const reply = (replies.shift() ?? (() => ({ status: 500 })))(s);
    res.writeHead(reply.status, { 'content-type': 'application/json', ...reply.headers });
    res.end(reply.json === undefined ? '' : JSON.stringify(reply.json));
  });
}

beforeEach(async () => {
  seen = [];
  replies = [];
  server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  api = createGitHubApi({
    token: 'test-token',
    repo: { owner: 'o', name: 'r' },
    baseUrl: `http://127.0.0.1:${port}`,
  });
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('reads', () => {
  it('lists issues by label across pages, drops pull requests, and authenticates', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) =>
      i === 0 ? issue(1, { pull_request: {} }) : issue(i + 1),
    );
    replies.push(
      () => ({ status: 200, json: page1 }),
      () => ({ status: 200, json: [issue(101, { state: 'closed' })] }),
    );
    const issues = await api.listIssuesByLabel('sdlc:discovered');
    expect(issues).toHaveLength(100);
    expect(issues.at(-1)).toMatchObject({
      number: 101,
      state: 'closed',
      labels: ['sdlc:discovered'],
    });
    expect(seen[0]?.url).toBe(
      '/repos/o/r/issues?labels=sdlc%3Adiscovered&state=all&per_page=100&page=1',
    );
    expect(seen[1]?.url).toContain('page=2');
    expect(seen[0]?.auth).toBe('Bearer test-token');
  });

  it('retries a read once after a server error', async () => {
    replies.push(
      () => ({ status: 502 }),
      () => ({ status: 200, json: [issue(1)] }),
    );
    expect(await api.listIssuesByLabel('x')).toHaveLength(1);
    expect(seen).toHaveLength(2);
  });

  it('gives up on a read after the second server error', async () => {
    replies.push(
      () => ({ status: 503 }),
      () => ({ status: 503 }),
    );
    await expect(api.listIssuesByLabel('x')).rejects.toMatchObject({ status: 503 });
  });

  it('reads a collaborator permission, and a non-collaborator as none', async () => {
    replies.push(
      () => ({ status: 200, json: { permission: 'write' } }),
      () => ({ status: 404, json: {} }),
    );
    expect(await api.permissionOf('alice')).toBe('write');
    expect(await api.permissionOf('mallory')).toBe('none');
    expect(seen[0]?.url).toBe('/repos/o/r/collaborators/alice/permission');
  });
});

describe('repository', () => {
  it("reads the repository's default branch", async () => {
    replies.push(() => ({ status: 200, json: { default_branch: 'trunk' } }));
    expect(await api.defaultBranch()).toBe('trunk');
    expect(seen[0]?.url).toBe('/repos/o/r');
  });
});

describe('writes', () => {
  it('creates an issue with title, body and labels', async () => {
    replies.push(() => ({ status: 201, json: issue(7) }));
    const created = await api.createIssue({ title: 'T', body: 'B', labels: ['a', 'b'] });
    expect(created).toMatchObject({ number: 7, url: 'https://example.invalid/i/7' });
    expect(seen[0]?.method).toBe('POST');
    expect(JSON.parse(seen[0]?.body ?? '')).toEqual({ title: 'T', body: 'B', labels: ['a', 'b'] });
  });

  it('updates only the body of an existing issue', async () => {
    replies.push(() => ({ status: 200, json: issue(7) }));
    await api.updateIssueBody(7, 'new body');
    expect(seen[0]).toMatchObject({ method: 'PATCH', url: '/repos/o/r/issues/7' });
    expect(JSON.parse(seen[0]?.body ?? '')).toEqual({ body: 'new body' });
  });

  it('never retries a write, even after a server error', async () => {
    replies.push(
      () => ({ status: 502 }),
      () => ({ status: 201, json: issue(8) }),
    );
    await expect(api.createIssue({ title: 'T', body: 'B', labels: [] })).rejects.toBeInstanceOf(
      GitHubApiError,
    );
    expect(seen).toHaveLength(1);
  });

  it('dispatches a workflow on a ref with string inputs', async () => {
    replies.push(() => ({ status: 204 }));
    await api.dispatchWorkflow('ai-review.yml', 'main', { pr_number: '5', kind: 'security' });
    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: '/repos/o/r/actions/workflows/ai-review.yml/dispatches',
    });
    expect(JSON.parse(seen[0]?.body ?? '')).toEqual({
      ref: 'main',
      inputs: { pr_number: '5', kind: 'security' },
    });
  });
});

describe('errors are explicit', () => {
  it('names a rejected token on 401', async () => {
    replies.push(() => ({ status: 401, json: { message: 'Bad credentials' } }));
    await expect(api.listIssuesByLabel('x')).rejects.toThrow(/401.*token/i);
  });

  it('separates a rate limit from a missing permission on 403', async () => {
    replies.push(() => ({ status: 403, headers: { 'x-ratelimit-remaining': '0' } }));
    await expect(api.listIssuesByLabel('x')).rejects.toThrow(/rate limit/i);
    replies.push(() => ({
      status: 403,
      json: { message: 'Resource not accessible by integration' },
    }));
    await expect(api.createIssue({ title: 'T', body: 'B', labels: [] })).rejects.toThrow(
      /permission/i,
    );
  });

  it('reports a refused connection without retrying a write', async () => {
    const dead = createGitHubApi({
      token: 't',
      repo: { owner: 'o', name: 'r' },
      baseUrl: 'http://127.0.0.1:1',
    });
    await expect(dead.createIssue({ title: 'T', body: 'B', labels: [] })).rejects.toThrow(
      /network/i,
    );
  });
});
