import { describe, expect, it } from 'vitest';
import { createMemoryPort } from './memory-port.js';

describe('createMemoryPort', () => {
  it('returns null when no project marker exists', async () => {
    await expect(createMemoryPort('/tmp/definitely-no-memory-project')).resolves.toBeNull();
  });
});