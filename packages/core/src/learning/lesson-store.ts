// packages/core/src/learning/lesson-store.ts
//
// Protected lesson lifecycle storage (PORT-6, ADR-0038). One markdown
// file per lesson under .ai-kit/learning/lessons/L-<date>-<n>.md with
// zod-validated front matter, plus an append-only decisions.jsonl
// trail in the same directory.
//
// The trail is the trust boundary: `transitionLesson` appends the
// human's decision to decisions.jsonl BEFORE rewriting the lesson
// file, and every consumer (injection, index) cross-checks the file's
// status against the trail. A lesson whose file says 'active' with no
// matching 'active' decision in the trail is FORGED — an agent edit —
// and is ignored with a warning, never injected. The order matters:
// if the file rewrite fails after the trail append, the lesson stays
// unactivated in its file and the stray trail line is harmless (the
// file is the claim, the trail is the proof, and the CHECK always
// requires both to agree).
//
// Agents may: new, recur, list, candidates, index, and supply lesson
// CONTENT for the human to review. Only `transitionLesson` changes
// status, and it is reached only through the human-only CLI commands
// (ADR-0021 declared actor; the CLI refuses agent hosts, exit 3).
//
// Failure honesty: a lessons directory that cannot be read is an
// error (the human must know), except ENOENT (no lessons yet — the
// ordinary empty state). A single malformed lesson file is skipped
// with a warning line, never silently dropped: `list` reports it,
// `index` names it, injection ignores it.
//
// This file is the public barrel. The implementation lives in ./lesson-store/:
//   paths (locations), front-matter (parse/serialize), correction (the
//   injected line), trail (decisions.jsonl and the trust predicate), load
//   (directory reading), active (injection and forged detection), create,
//   recurrence, transition (the human-only status change).

export { LESSON_JOURNAL_CHAIN, transitionLesson, type TransitionInput } from './lesson-store/transition.js';
export { createLesson, type NewLessonInput } from './lesson-store/create.js';
export { recordRecurrence } from './lesson-store/recurrence.js';
export { activeProtectedLessons, forgedActiveLessons } from './lesson-store/active.js';
export { loadLessons, type LoadedLessons } from './lesson-store/load.js';
export { correctionLine } from './lesson-store/correction.js';
export { serializeFrontMatter } from './lesson-store/front-matter.js';
export { lessonIndexPath, lessonsDir } from './lesson-store/paths.js';
