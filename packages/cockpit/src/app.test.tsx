import { describe, expect, it } from 'vitest';
import { renderToString } from '@nemesis-oss/termina-core';
import type { DashboardSnapshot } from '@agentic-sdlc-kit/contracts';
import { Cockpit, CockpitView } from './app.js';

const snapshot: DashboardSnapshot = {
  schemaVersion: 2,
  generatedAt: '2026-12-21T00:00:00.000Z',
  repository: { status: 'ok', root: '/repo', branch: 'main', headSha: 'abcdef1234567' },
  runs: { status: 'ok', items: [] },
  reviews: { status: 'ok', items: [] },
};

describe('Cockpit', () => {
  it('should show loading before the first snapshot arrives', () => {
    const output = renderToString(<Cockpit load={() => new Promise(() => undefined)} />);
    expect(output).toContain('loading');
  });

  it('should list the key hints', () => {
    const output = renderToString(<CockpitView snapshot={snapshot} loadError={null} />);
    expect(output).toContain('q quit');
  });

  it('should show both tab labels and the first tab content', () => {
    const output = renderToString(<CockpitView snapshot={snapshot} loadError={null} />);
    expect(output).toContain('Runs (0)');
    expect(output).toContain('Reviews (0)');
    expect(output).toContain('runs: none');
  });

  it('should show the refresh error', () => {
    const output = renderToString(<CockpitView snapshot={snapshot} loadError="boom" />);
    expect(output).toContain('refresh failed: boom');
  });
});
