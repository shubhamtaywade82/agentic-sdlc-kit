// plugins/sdlc-guard/policies/write-guard.ts
//
// Control-plane write rule (kit trust P0, approved design). Pure: the caller supplies whether the
// feature a path belongs to is locked, so this module does no I/O.
//   - .ai-kit/**          kit-owned state: every agent write is governed.
//   - criteria-lock.json  the acceptance-criteria lock: only the kit writes it, so it is governed
//                         wherever it is, before or after a lock exists.
//   - a feature's plan or spec: free until its criteria lock exists, governed after it.
// Governed means: interactive -> ask the user; non-interactive -> deny (fail closed).

import { evaluateAction } from './evaluator';
import type { HookDecision } from './decision';
import type { ClassifiedAction, PolicyContext } from './types';

const CONTROL_DIR = '.ai-kit';
const LOCK_FILE = 'criteria-lock.json';

/** Resolves . and .. segments. Returns undefined when a relative path escapes its base. */
export function normalizeRelative(p: string): string | undefined {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg !== '..') {
      out.push(seg);
    } else if (out.length > 0) {
      out.pop();
    } else {
      return undefined;
    }
  }
  return out.join('/');
}

function absoluteSegments(p: string): string[] {
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out;
}

/**
 * The repository-relative form of a target path. An absolute path is compared segment by segment
 * after resolving .., so /root/../root/.ai-kit/x is still inside /root. Undefined means the target
 * lies outside the repository and is not this rule's concern.
 */
export function repoRelative(root: string, target: string): string | undefined {
  if (!target.startsWith('/')) return normalizeRelative(target);
  const base = absoluteSegments(root);
  const resolved = absoluteSegments(target);
  if (resolved.length < base.length) return undefined;
  if (base.some((seg, i) => seg !== resolved[i])) return undefined;
  return resolved.slice(base.length).join('/');
}

/** The feature a plan or spec path belongs to, or undefined for any other path. */
export function featureOfPath(rel: string): string | undefined {
  const s = rel.split('/');
  if (s[0] === 'docs' && s[1] === 'plans' && s[2]) return s[2];
  if (s[0] === 'docs' && s[1] === 'specifications' && s[2] === 'features' && s[3]) return s[3];
  return undefined;
}

function governedReason(rel: string, featureLocked: boolean): string | undefined {
  if (rel === CONTROL_DIR || rel.startsWith(`${CONTROL_DIR}/`)) {
    return `write to kit-owned state ${rel}`;
  }
  if (rel.split('/').pop() === LOCK_FILE) {
    return `write to the criteria lock ${rel}`;
  }
  if (featureOfPath(rel) !== undefined && featureLocked) {
    return `write to ${rel} after its criteria lock`;
  }
  return undefined;
}

/**
 * The verdict for a governed control-plane write: ask when interactive, deny when headless. Shared by
 * the Edit/Write rule and the Bash rule (bash-control-plane.ts), so both fail the same way.
 */
export function governDecision(reason: string, paths: string[], context: PolicyContext): HookDecision {
  const action: ClassifiedAction = {
    category: 'control-plane.write',
    impact: 'local',
    scope: { paths },
  };
  const evaluation = evaluateAction(action, context);
  if (evaluation.verdict === 'deny') {
    return { kind: 'deny', reason: `sdlc-guard: ${reason} denied (non-interactive, fail-closed)` };
  }
  return { kind: 'ask', reason: `sdlc-guard: ${reason}` };
}

/** The verdict for one agent write to a repository-relative path. */
export function decideControlPlaneWrite(
  rel: string,
  context: PolicyContext,
  featureLocked: boolean,
): HookDecision {
  const reason = governedReason(rel, featureLocked);
  if (reason === undefined) return { kind: 'allow' };
  return governDecision(reason, [rel], context);
}
