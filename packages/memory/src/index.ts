/**
 * The project agent memory plane (ADR-0031). This package holds the persisted memory and its SQLite driver.
 *
 * The driver is `better-sqlite3` pinned exactly in package.json, the candidate that passed the SMP-004 DR-1 matrix.
 * The package imports only `@agentic-sdlc-kit/contracts`, as the architecture checker enforces. No store, schema or
 * public API exists yet. Those arrive with the later milestones, so this entry point exports nothing.
 */
export {};
