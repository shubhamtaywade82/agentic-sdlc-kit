// A failure is named by its true cause, so the ledger never blames the tool for a fault of the kit.
import { describe, expect, it } from 'vitest';
import { ProtocolError, SdkError, SdkErrorCode } from '@modelcontextprotocol/client';
import { classifyFailure } from './failure-classifier.js';

describe('classifyFailure', () => {
  it('names an SDK request timeout as a timeout', () => {
    expect(classifyFailure(new SdkError(SdkErrorCode.RequestTimeout, 'timed out'))).toEqual({
      status: 'timeout',
      reason: 'timeout',
    });
  });

  it('names a protocol failure reported by the SDK as the server or channel, not the tool', () => {
    expect(classifyFailure(new ProtocolError(-32600, 'invalid request'))).toEqual({
      status: 'failed',
      reason: 'protocol_error',
    });
    expect(classifyFailure(new SdkError(SdkErrorCode.ConnectionClosed, 'closed'))).toEqual({
      status: 'failed',
      reason: 'protocol_error',
    });
  });

  it('names anything else as a fault on the kit side', () => {
    expect(classifyFailure(new TypeError('a bug'))).toEqual({
      status: 'failed',
      reason: 'internal_error',
    });
  });
});
