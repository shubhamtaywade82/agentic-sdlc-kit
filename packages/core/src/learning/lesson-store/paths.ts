// packages/core/src/learning/lesson-store/paths.ts
//
// Where the lesson files and the decisions trail live. Every path derives
// from the kit state root, so a relocated state dir moves the whole lifecycle.

import path from 'node:path';
import { kitStateRoot } from '../../workflows/state-root.js';

export function lessonsDir(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(kitStateRoot(projectRoot, env), 'state', 'learning', 'lessons');
}

export function decisionsPath(projectRoot: string, env: NodeJS.ProcessEnv): string {
  return path.join(lessonsDir(projectRoot, env), 'decisions.jsonl');
}

export function lessonIndexPath(projectRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  return path.join(lessonsDir(projectRoot, env), 'INDEX.md');
}
