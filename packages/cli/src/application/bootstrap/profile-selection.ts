// packages/cli/src/application/bootstrap/profile-selection.ts

import type { HostId } from './host-detection.js';

export function selectProfile(host: HostId, repoProfile: string, explicit?: string): string {
  if (explicit) return explicit;
  if (host !== 'claude-code') return 'essential';
  return repoProfile;
}