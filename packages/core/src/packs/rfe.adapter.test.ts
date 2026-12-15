import { spawn } from 'node:child_process';
import { TaskImpactReportSchema } from '@agentic-sdlc-kit/contracts';
import { describe, expect, it } from 'vitest';

function hasRfeMcp(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { execSync } = require('node:child_process');
    execSync('which rfe-mcp', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function introspectTools(): Promise<Array<{ name: string }>> {
  return new Promise((resolve, reject) => {
    const child = spawn('rfe-mcp', [], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '';
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg?.id === 2) {
            resolve(msg?.result?.tools ?? []);
            child.kill();
            return;
          }
        } catch {
          // ignore non-JSON
        }
      }
    });
    child.on('error', reject);
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'kit-test', version: '1' },
        },
      }) + '\n',
    );
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
    setTimeout(() => {
      child.kill();
      reject(new Error('timeout'));
    }, 10000);
  });
}

describe('rfe.adapter (XT-R2)', () => {
  it('introspects rfe_* tools at runtime (no hardcoded names)', async () => {
    if (!hasRfeMcp()) return;
    const tools = await introspectTools();
    expect(Array.isArray(tools)).toBe(true);
    expect(tools.length).toBeGreaterThan(0);
    const names = tools.map((t) => t.name);
    expect(names).toContain('rfe_health');
    expect(names.every((n) => n.startsWith('rfe_'))).toBe(true);
  });

  it('session token is null when server unavailable', async () => {
    // No RFE server required; fetch should fail gracefully.
    let token: string | null = null;
    try {
      const res = await fetch('http://127.0.0.1:1/api/session');
      if (res.ok) token = ((await res.json()) as { token?: string }).token ?? null;
    } catch {
      token = null;
    }
    expect(token).toBeNull();
  });

  it('validates TaskImpactReport shape from RFE discovery mapping (fixture)', () => {
    const fixture = {
      schemaVersion: 1,
      taskId: 'NEM-001',
      stack: 'agentic-rails',
      impact_paths: ['app/models/user.rb', 'app/controllers/users_controller.rb'],
      risk: 'R2',
      risk_hints: ['discovery-grade: RFE FeatureGraph'],
      provenance: [{ kind: 'rails_metadata', confidence: 'inferred', source: 'rfe' }],
    };
    const parsed = TaskImpactReportSchema.safeParse(fixture);
    expect(parsed.success).toBe(true);
  });
});