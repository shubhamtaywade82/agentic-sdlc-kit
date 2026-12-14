// packages/contracts/src/control-plane/ports.test.ts
//
// Control-plane CT-05: every port is named and accepts a structurally
// compatible implementation. The assignments are the contract: once the
// real interfaces exist, tsc rejects an implementation that drifts.

import { describe, expect, it } from 'vitest';
import {
  PORT_NAMES,
  type CiPort,
  type ClockPort,
  type MemoryPort,
  type ModelPort,
  type OrchestrationPort,
  type ProcessPort,
  type ProfilePack,
  type RepositoryIntelligencePort,
} from './ports.js';
import type { RunResult, TaskImpactReport } from './schemas.js';

const EXPECTED_PORTS = [
  'process',
  'clock',
  'memory',
  'model',
  'ci',
  'intel',
  'orchestration',
  'profile',
] as const;

const runResult: RunResult = {
  schemaVersion: 1,
  check_id: 'tests',
  exit_code: 0,
  head_sha: 'UNBORN',
  file_hashes: [{ path: 'src/a.ts', hash: 'deadbeef' }],
  started_at: '2026-12-12T10:00:00Z',
  completed_at: '2026-12-12T10:01:00Z',
  output_ref: 'runs/NEM-001/logs/tests.log',
};

const impact: TaskImpactReport = {
  schemaVersion: 1,
  taskId: 'NEM-001',
  stack: 'ruby-rails',
  impact_paths: ['app/models/user.rb'],
  risk: 'R2',
  risk_hints: [],
  provenance: [],
};

describe('control-plane CT-05 ports', () => {
  it('names every port', () => {
    expect(PORT_NAMES).toHaveLength(EXPECTED_PORTS.length);
    for (const name of EXPECTED_PORTS) {
      expect(PORT_NAMES).toContain(name);
    }
  });

  it('accepts structural implementations', () => {
    const process: ProcessPort = {
      run: async () => runResult,
    };
    expect(typeof process.run).toBe('function');

    const clock: ClockPort = {
      now: () => '2026-12-12T10:00:00Z',
      after: () => ({ cancel: () => undefined }),
    };
    expect(typeof clock.now).toBe('function');

    const memory: MemoryPort = {
      recall: async () => [],
      commit: async () => undefined,
    };
    expect(typeof memory.recall).toBe('function');

    const model: ModelPort = {
      complete: async () => ({ text: 'ok', usage: { input_tokens: 1, output_tokens: 1 } }),
    };
    expect(typeof model.complete).toBe('function');

    const ci: CiPort = {
      execute: async () => [runResult],
      prStatus: async () => ({ ref: 'main', state: 'open' }),
    };
    expect(typeof ci.execute).toBe('function');

    const intel: RepositoryIntelligencePort = {
      impact: async () => impact,
    };
    expect(typeof intel.impact).toBe('function');

    const orchestration: OrchestrationPort = {
      delegate: async () => ({ taskId: 'NEM-001', status: 'completed', summary: '' }),
      resume: async () => undefined,
    };
    expect(typeof orchestration.delegate).toBe('function');

    const profile: ProfilePack = {
      id: 'general',
      stack: 'node-typescript',
      impactRules: [],
      commands: {},
      significance: {},
      conventions: [],
    };
    expect(profile.id).toBe('general');
  });
});
