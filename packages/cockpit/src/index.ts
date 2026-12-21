/**
 * @agentic-sdlc-kit/cockpit — terminal cockpit that renders the read-only kit DashboardSnapshot.
 *
 * Optional package: `kit cockpit` lazy-imports it so the core CLI carries no React/Yoga dependency.
 */
import { createElement } from 'react';
import type { DashboardSnapshot } from '@agentic-sdlc-kit/contracts';
import { render } from '@nemesis-oss/termina-core';
import { Cockpit } from './app.js';

export const packageId = "@agentic-sdlc-kit/cockpit";

export interface CockpitRow {
  section: "Task" | "Contract" | "Impact" | "Evidence" | "Review" | "Safety" | "Release";
  label: string;
  state: "PASS" | "FAIL" | "UNKNOWN" | "BLOCKED" | "ATTENTION" | "CLEAR" | "NOT READY";
  detail?: string;
}

export { Cockpit };

/** Mounts the cockpit and resolves when the user quits. Caller must ensure a TTY. */
export async function runCockpit(load: () => Promise<DashboardSnapshot>): Promise<void> {
  const app = render(createElement(Cockpit, { load }));
  await app.waitUntilExit();
}

export { askAnswer } from './prompt.js';
