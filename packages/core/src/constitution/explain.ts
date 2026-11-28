// packages/core/src/constitution/explain.ts
//
// `kit rules explain <ID>` (ADR-0023, platform roadmap Phase 1D). Read-only:
// the rule, where it came from in Git history, and how many repository files it
// applies to now. Missing history is reported as null, never guessed.

import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  Errors,
  err,
  ok,
  type CommitRef,
  type Result,
  type RuleExplanation,
} from '@agentic-sdlc-kit/contracts';
import { profileStacks } from './profile-stacks.js';
import { loadRules, RULES_DIR_RELATIVE } from './rule-loader.js';
import { listRepoFiles } from './repo-files.js';
import { resolveRules } from './rule-resolver.js';

const execFileAsync = promisify(execFile);
const FORMAT = '%H%x1f%an%x1f%aI%x1f%s';

function parseCommits(stdout: string): CommitRef[] {
  return stdout
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => {
      const [sha = '', author = '', date = '', subject = ''] = line.split('\u001f');
      return { sha, author, date, subject };
    })
    .filter((c) => /^[0-9a-f]{40}$/.test(c.sha));
}

async function gitCommits(projectRoot: string, args: string[], rel: string): Promise<CommitRef[]> {
  try {
    const { stdout } = await execFileAsync('git', [...args, `--format=${FORMAT}`, '--', rel], {
      cwd: projectRoot,
    });
    return parseCommits(stdout);
  } catch {
    return [];
  }
}

async function historyOf(projectRoot: string, rel: string): Promise<{
  introducedIn: CommitRef | null;
  lastChangedIn: CommitRef | null;
}> {
  const added = await gitCommits(projectRoot, ['log', '--follow', '--diff-filter=A'], rel);
  const latest = await gitCommits(projectRoot, ['log', '-n', '1'], rel);
  return {
    // git log lists newest first, so the earliest addition is last.
    introducedIn: added.at(-1) ?? null,
    lastChangedIn: latest[0] ?? null,
  };
}

export async function explainRule(projectRoot: string, ruleId: string): Promise<Result<RuleExplanation>> {
  const loaded = await loadRules(projectRoot);
  if (!loaded.ok) return loaded;
  const hit = loaded.value.rules.find((l) => l.rule.id === ruleId);
  if (hit === undefined) return err(Errors.contractInvalid(`no rule with id ${ruleId}`, { ruleId }));

  const rel = path.posix.join(RULES_DIR_RELATIVE.split(path.sep).join('/'), hit.file);
  const history = await historyOf(projectRoot, rel);
  const files = await listRepoFiles(projectRoot);
  if (!files.ok) return files;
  const resolved = resolveRules([hit.rule], { files: files.value, stacks: await profileStacks(projectRoot) });
  if (!resolved.ok) return resolved;
  return ok({
    schemaVersion: 1,
    ruleId,
    file: rel,
    rule: hit.rule,
    introducedIn: history.introducedIn,
    lastChangedIn: history.lastChangedIn,
    matchedFiles: resolved.value[0]?.matchedFiles.length ?? 0,
  });
}
