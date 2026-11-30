// packages/cli/src/application/improvement/upstream.ts
//
// Transport for upstream kit feedback (ADR-0028). Issues are filed with the user's own `gh`
// login, only when they run `kit improve issues --target kit --submit --yes`. Arguments go to gh
// as an array (no shell). When gh is unavailable the user gets a prefilled new-issue link instead.
import { execFile } from 'node:child_process';

/** The kit's own repository. A test keeps it in step with packages/cli/package.json. */
export const KIT_UPSTREAM_REPO = 'shubhamtaywade82/agentic-sdlc-kit';

export interface GhResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}
export type GhRunner = (args: string[]) => Promise<GhResult>;

/** Runs `gh` without a shell. A missing binary is code 127. */
export const defaultGh: GhRunner = (args) =>
  new Promise((resolve) => {
    execFile('gh', args, { timeout: 30_000 }, (err, stdout, stderr) => {
      if (!err) return resolve({ code: 0, stdout, stderr });
      const e = err as NodeJS.ErrnoException & { code?: number | string };
      resolve({ code: e.code === 'ENOENT' ? 127 : typeof e.code === 'number' ? e.code : 1, stdout, stderr });
    });
  });

/** URL of an existing upstream issue carrying `token`, or undefined. */
export async function findExistingIssue(gh: GhRunner, token: string): Promise<GhResult & { url?: string }> {
  const q = `repo:${KIT_UPSTREAM_REPO} is:issue in:body ${token}`;
  const r = await gh(['api', '-X', 'GET', 'search/issues', '-f', `q=${q}`, '--jq', '.items[0].html_url // ""']);
  const url = r.stdout.trim();
  return url.length > 0 ? { ...r, url } : r;
}

export async function createIssue(gh: GhRunner, title: string, body: string): Promise<GhResult> {
  return gh(['api', `repos/${KIT_UPSTREAM_REPO}/issues`, '-X', 'POST', '-f', `title=${title}`, '-f', `body=${body}`, '--jq', '.html_url']);
}

/** A prefilled new-issue link, for submitting in the browser when gh is not available. */
export function newIssueUrl(title: string, body: string): string {
  return `https://github.com/${KIT_UPSTREAM_REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
