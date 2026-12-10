import { describe, expect, it } from 'vitest';
import { LinterToolSchema } from '@agentic-sdlc-kit/contracts';
import { TOOLS } from '../rule-adapters/linter.js';
import { parseScannerJson } from './scanner-parsers.js';

const ROOT = '/tmp/repo';

describe('review scanner parsers and linter tools', () => {
  it('registers brakeman, bundler-audit, and reek in LinterToolSchema and TOOLS', () => {
    for (const tool of ['brakeman', 'bundler-audit', 'reek']) {
      expect(LinterToolSchema.safeParse(tool).success).toBe(true);
      expect(TOOLS[tool]).toBeDefined();
    }
  });

  it('parses brakeman JSON into confirmed security ReviewFindings and blocks path traversal', () => {
    const json = JSON.stringify({
      warnings: [
        {
          warning_type: 'SQL Injection',
          check_name: 'SQL',
          message: 'Possible SQL injection',
          file: 'app/models/order.rb',
          line: 14,
          confidence: 'High',
        },
      ],
    });
    const parsed = parseScannerJson('brakeman', json, ROOT, 1);
    expect(parsed).not.toBeNull();
    expect(parsed?.findings).toHaveLength(1);
    expect(parsed?.findings[0]).toMatchObject({
      id: 'F-001',
      severity: 'P0',
      classification: 'security',
      adjudication: 'confirmed',
      disposition: 'open',
      tool: 'brakeman',
      ruleId: 'SQL',
      location: { path: 'app/models/order.rb', line: 14 },
    });

    const escapeJson = JSON.stringify({
      warnings: [
        {
          warning_type: 'SQL Injection',
          check_name: 'SQL',
          message: 'Bad path',
          file: '../secrets.rb',
          line: 1,
          confidence: 'High',
        },
      ],
    });
    expect(parseScannerJson('brakeman', escapeJson, ROOT, 1)).toBeNull();
  });

  it('parses rubocop, bundler-audit, reek, eslint, and verify-change outputs', () => {
    const rubocopJson = JSON.stringify({
      files: [
        {
          path: `${ROOT}/app/controllers/orders_controller.rb`,
          offenses: [
            {
              severity: 'warning',
              message: 'Skips validations.',
              cop_name: 'Rails/SkipsModelValidations',
              location: { line: 9 },
            },
          ],
        },
      ],
    });
    const rc = parseScannerJson('rubocop', rubocopJson, ROOT, 10);
    expect(rc?.findings[0]).toMatchObject({
      id: 'F-010',
      severity: 'P2',
      tool: 'rubocop',
      ruleId: 'Rails/SkipsModelValidations',
      location: { path: 'app/controllers/orders_controller.rb', line: 9 },
    });

    const auditJson = JSON.stringify({
      results: [
        {
          type: 'unpatched_gem',
          gem: { name: 'rack', version: '2.2.0' },
          advisory: { id: 'CVE-2024-0001', criticality: 'high', title: 'Header smuggling' },
        },
      ],
    });
    const ba = parseScannerJson('bundler-audit', auditJson, ROOT, 1);
    expect(ba?.findings[0]).toMatchObject({
      severity: 'P1',
      classification: 'dependency',
      location: { path: 'Gemfile.lock' },
    });

    const reekJson = JSON.stringify([
      {
        context: 'OrderService#call',
        lines: [12],
        message: 'refers to order more than self',
        smell_type: 'FeatureEnvy',
        source: 'app/services/order_service.rb',
      },
    ]);
    const rk = parseScannerJson('reek', reekJson, ROOT, 1);
    expect(rk?.findings[0]).toMatchObject({
      severity: 'P2',
      adjudication: 'hypothesis',
      classification: 'architecture',
      ruleId: 'FeatureEnvy',
    });

    const vcJson = JSON.stringify({
      schema_version: 1,
      checks: {
        zeitwerk: { id: 'zeitwerk', status: 'fail', reason: 'constant mismatch' },
        tests: { id: 'tests', status: 'pass', duration_seconds: 1.2 },
      },
    });
    const vc = parseScannerJson('verify-change', vcJson, ROOT, 1);
    expect(vc?.extraRuns?.some((r) => r.scannerId === 'zeitwerk' && r.status === 'failed')).toBe(true);
    expect(vc?.findings[0]).toMatchObject({ classification: 'zeitwerk', severity: 'P1' });
  });

  it('returns null on malformed JSON', () => {
    expect(parseScannerJson('brakeman', '{bad', ROOT, 1)).toBeNull();
    expect(parseScannerJson('bundler-audit', '[]', ROOT, 1)).toBeNull();
  });

  it('normalizes non-numeric line numbers to 1 across brakeman, rubocop, reek, and eslint', () => {
    const bm = parseScannerJson(
      'brakeman',
      JSON.stringify({ warnings: [{ message: 'x', file: 'app/a.rb', line: 'bad', confidence: 'High' }] }),
      ROOT,
      1,
    );
    const rc = parseScannerJson(
      'rubocop',
      JSON.stringify({ files: [{ path: `${ROOT}/app/a.rb`, offenses: [{ cop_name: 'C', message: 'm', location: { line: 'bad' } }] }] }),
      ROOT,
      1,
    );
    const rk = parseScannerJson(
      'reek',
      JSON.stringify([{ source: 'app/a.rb', smell_type: 'S', lines: ['bad'] }]),
      ROOT,
      1,
    );
    const es = parseScannerJson(
      'eslint',
      JSON.stringify([{ filePath: `${ROOT}/src/a.ts`, messages: [{ ruleId: 'R', message: 'm', line: 'bad' }] }]),
      ROOT,
      1,
    );
    expect(bm?.findings[0]?.location.line).toBe(1);
    expect(rc?.findings[0]?.location.line).toBe(1);
    expect(rk?.findings[0]?.location.line).toBe(1);
    expect(es?.findings[0]?.location.line).toBe(1);
  });
});
