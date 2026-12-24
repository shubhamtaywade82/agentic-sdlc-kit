export const PROVIDER_ID = 'opencode' as const;
export const DEFAULT_CLI = 'opencode';
export const DEFAULT_HEALTH_TIMEOUT_MS = 5_000;
export const DEFAULT_MAX_OUTPUT_BYTES = 10 * 1024 * 1024;
export const DEFAULT_KILL_GRACE_MS = 2_000;

export interface OpenCodeProviderOptions {
  readonly projectRoot: string;
  readonly cliPath?: string;
  readonly healthTimeoutMs?: number;
  readonly maxOutputBytes?: number;
  readonly killGraceMs?: number;
  readonly env?: Readonly<Record<string, string>>;
}
