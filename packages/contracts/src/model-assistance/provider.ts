// Advisory model assistance contract (ADR-ECO-008 style).
// A ModelAssistanceProvider supplies analysis/suggestions only. It never
// executes code, mutates lifecycle state, manufactures verification evidence,
// or approves work. The kit owns policy and acceptance.

export interface ModelAssistanceHealth {
  readonly available: boolean;
  readonly message?: string;
}

export interface ModelAssistanceRequest {
  readonly task: string;
  readonly prompt: string;
  readonly maxInputTokens?: number;
  readonly maxOutputTokens?: number;
}

export interface ModelAssistanceResponse {
  readonly provider: string;
  readonly model: string;
  readonly content: string;
  readonly usage?: { readonly inputTokens?: number; readonly outputTokens?: number };
}

export interface ModelAssistanceProvider {
  readonly id: string;
  healthCheck(): Promise<ModelAssistanceHealth>;
  complete(request: ModelAssistanceRequest): Promise<ModelAssistanceResponse>;
}
