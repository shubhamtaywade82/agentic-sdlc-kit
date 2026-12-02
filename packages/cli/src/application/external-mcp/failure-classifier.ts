// packages/cli/src/application/external-mcp/failure-classifier.ts
//
// Names a failure that happened while the server was being contacted, so the ledger records
// the true cause. A timeout is a timeout. A protocol failure reported by the SDK is the
// server's behaviour or a broken channel. Anything else is a fault on the kit's side, and it
// is reported as one rather than blamed on the tool. A tool-level error (a result that
// carries isError) is not classified here: it is read from the result.

import { ProtocolError, SdkError, SdkErrorCode } from '@modelcontextprotocol/client';
import type { ExternalExecutionReason, ExternalExecutionStatus } from '@agentic-sdlc-kit/contracts';

export interface ClassifiedFailure {
  readonly status: ExternalExecutionStatus;
  readonly reason: ExternalExecutionReason;
}

export function classifyFailure(err: unknown): ClassifiedFailure {
  if (err instanceof SdkError && err.code === SdkErrorCode.RequestTimeout) {
    return { status: 'timeout', reason: 'timeout' };
  }
  if (err instanceof SdkError || err instanceof ProtocolError) {
    return { status: 'failed', reason: 'protocol_error' };
  }
  return { status: 'failed', reason: 'internal_error' };
}
