// packages/contracts/src/control-plane/ports.ts
//
// Control-plane CT-05 — the port interfaces hosts implement and the kit
// consumes (PROGRAM §4). Types only: ports carry no behavior; every
// implementation is supplied by a composition root (mods interactive,
// nexum durable, ci-agent for CI). The kit depends on these shapes and
// never on the concrete runtimes behind them.

import type { RiskBand, RunResult, TaskImpactReport, VerificationPlan } from './schemas.js';

/** The eight ports, named once so wiring and validation share one list. */
export const PORT_NAMES = [
  'process',
  'clock',
  'memory',
  'model',
  'ci',
  'intel',
  'orchestration',
  'profile',
] as const;

/** DEP-07: the kit never spawns processes directly. */
export interface ProcessPort {
  run(argv: string[], opts: { cwd: string; timeout_ms: number }): Promise<RunResult>;
}

/** Time is injected, never ambient, so runs stay resumable and testable. */
export interface ClockPort {
  now(): string;
  after(ms: number, fn: () => void): { cancel(): void };
}

export interface MemoryQuery {
  readonly query: string;
  readonly namespace?: string;
}

export interface MemoryRecord {
  readonly id: string;
  readonly summary: string;
  readonly created_at: string;
  readonly review_status: 'pending' | 'accepted' | 'rejected';
}

/** Only the kit decides promotion; memory persists what the kit verified. */
export interface VerifiedMemoryRecord extends MemoryRecord {
  readonly confidence: 'verified';
}

export interface MemoryPort {
  recall(q: MemoryQuery): Promise<MemoryRecord[]>;
  commit(r: VerifiedMemoryRecord): Promise<void>;
}

/** DEP-08: adapters carry zero routing decisions. */
export interface ModelRequest {
  readonly prompt: string;
  readonly model?: string;
}

export interface ModelResponse {
  readonly text: string;
  readonly usage: { input_tokens: number; output_tokens: number };
}

export interface ModelPort {
  complete(req: ModelRequest): Promise<ModelResponse>;
}

export interface CiContext {
  readonly projectRoot: string;
  readonly headRef: string;
}

export interface PrStatus {
  readonly ref: string;
  readonly state: 'open' | 'closed' | 'merged';
}

export interface CiPort {
  execute(plan: VerificationPlan, ctx: CiContext): Promise<RunResult[]>;
  prStatus(ref: string): Promise<PrStatus>;
}

export interface ImpactRequest {
  readonly taskId: string;
  readonly relevantPaths: readonly string[];
}

export interface RepositoryIntelligencePort {
  impact(req: ImpactRequest): Promise<TaskImpactReport>;
}

export interface DelegatedTask {
  readonly taskId: string;
  readonly prompt: string;
}

export interface StructuredResult {
  readonly taskId: string;
  readonly status: 'completed' | 'failed';
  readonly summary: string;
}

export interface OrchestrationPort {
  delegate(task: DelegatedTask): Promise<StructuredResult>;
  resume(checkpoint_ref: string): Promise<void>;
}

export interface ImpactRule {
  readonly pattern: string;
  readonly risk: RiskBand;
}

export type CommandTemplates = Record<string, string[]>;

export interface Thresholds {
  readonly maxRuntimeMs?: number;
  readonly maxOutputBytes?: number;
}

export interface ProfilePack {
  readonly id: string;
  readonly stack: string;
  readonly impactRules: ImpactRule[];
  readonly commands: CommandTemplates;
  readonly significance: Thresholds;
  readonly conventions: string[];
}
