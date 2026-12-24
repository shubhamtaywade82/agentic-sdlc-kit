// packages/cli/src/application/work/memory-port.ts
//
// Composition point for the durable-memory port (MemoryPort). The Kit core
// consumes a MemoryPort and degrades gracefully when none is supplied; this
// module is the one place that decides whether a port exists for a project.
//
// The adapter uses agent-memory-kit when it is installed and the project has
// a committed `.amk-project.json` marker. Any failure (missing marker, missing
// package, unreadable database) falls back to null so memory never blocks work.

import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import type { MemoryPort } from '@agentic-sdlc-kit/contracts';

const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function readProjectId(projectRoot: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(path.join(projectRoot, '.amk-project.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    return typeof parsed.projectId === 'string' && PROJECT_ID.test(parsed.projectId)
      ? parsed.projectId
      : null;
  } catch {
    return null;
  }
}

/**
 * Returns a memory port for a project, or null when durable memory is
 * unavailable.
 */
export async function createMemoryPort(projectRoot: string): Promise<MemoryPort | null> {
  const projectId = await readProjectId(projectRoot);
  if (projectId === null) return null;

  try {
    const memoryKit = await import('@shubhamtaywade82/agent-memory-kit');
    const { AgentMemoryPort, MemoryStore } = memoryKit as {
      AgentMemoryPort: new (opts: { repository: unknown; projectId: string }) => MemoryPort;
      MemoryStore: new (databasePath: string) => { close(): void };
    };
    const databasePath = path.join(
      os.homedir(),
      '.local',
      'share',
      'agent-memory-kit',
      'projects',
      `${projectId}.db`,
    );
    const repository = new MemoryStore(databasePath);
    return new AgentMemoryPort({ repository, projectId });
  } catch {
    return null;
  }
}