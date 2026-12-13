import { describe, expect, it } from 'vitest';
import {
  JournalEventKindSchema,
  NextRequiredActionSchema,
  ProjectProfileSchema,
  REVIEW_SCHEMA_VERSION,
  REVIEW_TOOL_NAMES,
  ReviewFindingSchema,
  ReviewReportSchema,
  ReviewRunStateSchema,
  ReviewSettingsSectionSchema,
  WorkflowModeSchema,
} from '../index.js';

const VALID_FINDING = {
  id: 'F-001',
  severity: 'P1',
  axis: 'standards',
  classification: 'authorization',
  adjudication: 'confirmed',
  disposition: 'open',
  tool: 'agent',
  location: { path: 'app/controllers/orders_controller.rb', line: 18 },
  title: 'Order lookup is not scoped to current tenant',
  scenario: 'Authenticated user supplies an order id owned by another tenant.',
  impact: 'Cross-tenant record disclosure.',
  violatedContract: 'rails-authorization tenant scoping',
  evidence: 'Order.find(params[:id]) at app/controllers/orders_controller.rb:18',
  evidenceRefs: ['app/controllers/orders_controller.rb:18'],
  action: 'Scope lookup through current_tenant.orders.find(params[:id]).',
};

describe('review contracts', () => {
  it('a pending fix must record the fingerprint it was made against', () => {
    expect(
      ReviewFindingSchema.safeParse({ ...VALID_FINDING, disposition: 'fixed-pending-verify' }).success,
    ).toBe(false);
    expect(
      ReviewFindingSchema.safeParse({
        ...VALID_FINDING,
        disposition: 'fixed-pending-verify',
        fixedAtFingerprint: 'fp-reviewed',
      }).success,
    ).toBe(true);
  });

  it('validates a confirmed finding and rejects waived findings without reason or human actor', () => {
    expect(ReviewFindingSchema.safeParse(VALID_FINDING).success).toBe(true);
    expect(
      ReviewFindingSchema.safeParse({ ...VALID_FINDING, disposition: 'waived' }).success,
    ).toBe(false);
    expect(
      ReviewFindingSchema.safeParse({
        ...VALID_FINDING,
        disposition: 'waived',
        waiverReason: 'no',
        waivedBy: 'human',
      }).success,
    ).toBe(false);
    expect(
      ReviewFindingSchema.safeParse({
        ...VALID_FINDING,
        disposition: 'waived',
        waiverReason: 'Accepted risk behind internal VPN gateway.',
        waivedBy: 'human',
      }).success,
    ).toBe(true);
  });

  it('rejects path traversal and unknown keys on ReviewFindingSchema', () => {
    expect(
      ReviewFindingSchema.safeParse({
        ...VALID_FINDING,
        location: { path: '../secrets.yml', line: 1 },
      }).success,
    ).toBe(false);
    expect(
      ReviewFindingSchema.safeParse({
        ...VALID_FINDING,
        location: { path: '/etc/passwd', line: 1 },
      }).success,
    ).toBe(false);
    expect(
      ReviewFindingSchema.safeParse({ ...VALID_FINDING, extraField: true }).success,
    ).toBe(false);
  });

  it('validates ReviewRunStateSchema and ReviewReportSchema with RFE provenance', () => {
    const runState = {
      schemaVersion: REVIEW_SCHEMA_VERSION,
      runId: 'REV-001',
      stage: 'analyze',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'abc1234',
      files: ['app/controllers/orders_controller.rb'],
      scannerRuns: [
        { scannerId: 'rubocop', status: 'passed', findingCount: 0, durationMs: 120 },
      ],
      codeIntelProvenance: {
        providerId: 'rails-flow-explorer',
        schemaVersion: '1.0',
        revision: 'abc1234',
        truncated: false,
        unverifiedNotes: ['Dynamic send in OrdersController not traced'],
      },
      findings: [VALID_FINDING],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };
    expect(ReviewRunStateSchema.safeParse(runState).success).toBe(true);
    const report = {
      schemaVersion: REVIEW_SCHEMA_VERSION,
      runId: 'REV-001',
      baseRef: 'main',
      headRef: 'HEAD',
      revision: 'abc1234',
      scope: ['app/controllers/orders_controller.rb'],
      standardsAssessment: '1 P1 authorization finding.',
      specificationAssessment: 'Matches SPEC-001.',
      scannerRuns: runState.scannerRuns,
      codeIntelProvenance: runState.codeIntelProvenance,
      findings: [VALID_FINDING],
      summary: { confirmedOpen: 1, blockingOpen: 1, waived: 0, fixed: 0, hypotheses: 0 },
      status: 'failed',
      generatedAt: '2026-12-10T00:00:00.000Z',
    };
    expect(ReviewReportSchema.safeParse(report).success).toBe(true);
  });

  it('defaults review.required to false and blockOn to P0/P1 in ProjectProfileSchema', () => {
    const settings = ReviewSettingsSectionSchema.parse({});
    expect(settings).toEqual({ required: false, blockOn: ['P0', 'P1'] });

    const profile = ProjectProfileSchema.safeParse({
      schemaVersion: 1,
      name: 'app',
      stack: ['ruby-rails'],
      commands: { test: [['bundle', 'exec', 'rspec']] },
      review: { required: true, blockOn: ['P0', 'P1'], scanners: ['rubocop', 'brakeman'] },
    });
    expect(profile.success).toBe(true);
  });

  it('extends WorkflowModeSchema, NextRequiredActionSchema, JournalEventKindSchema, and REVIEW_TOOL_NAMES', () => {
    expect(WorkflowModeSchema.safeParse('review').success).toBe(true);
    for (const action of [
      'review.start',
      'review.collect',
      'review.analyze',
      'review.resolve',
      'review.verify',
    ]) {
      expect(NextRequiredActionSchema.safeParse(action).success).toBe(true);
    }
    for (const kind of [
      'review.started',
      'review.collected',
      'review.analyzed',
      'review.resolved',
      'review.finalized',
    ]) {
      expect(JournalEventKindSchema.safeParse(kind).success).toBe(true);
    }
    expect(REVIEW_TOOL_NAMES).toEqual([
      'kit_review_status',
      'kit_review_collect',
      'kit_review_findings',
      'kit_review_resolve',
    ]);
  });
});
