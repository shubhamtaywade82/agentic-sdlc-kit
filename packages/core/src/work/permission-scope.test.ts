import { describe, expect, it } from 'vitest';

import { bindApproval, checkPermissionIsolation, validatePermissionSet } from './permission-scope.js';

describe('checkPermissionIsolation', () => {
  it('passes for isolated permissions', () => {
    const set = {
      schemaVersion: 1 as const,
      entries: [
        { componentId: 'kit', repositoryId: 'kit', allowedPaths: ['src/'], credentialClass: 'write' as const, approvalRequired: true, limitations: [] },
        { componentId: 'mods', repositoryId: 'mods', allowedPaths: ['packages/'], credentialClass: 'read' as const, approvalRequired: true, limitations: [] },
      ],
      limitations: [],
    };
    const r = checkPermissionIsolation(set);
    expect(r.ok).toBe(true);
    expect(r.violations).toEqual([]);
  });

  it('detects shared approval binding', () => {
    const set = {
      schemaVersion: 1 as const,
      entries: [
        { componentId: 'a', repositoryId: 'a', allowedPaths: ['x'], credentialClass: 'write' as const, approvalRequired: true, approvalBinding: 'shared', limitations: [] },
        { componentId: 'b', repositoryId: 'b', allowedPaths: ['y'], credentialClass: 'write' as const, approvalRequired: true, approvalBinding: 'shared', limitations: [] },
      ],
      limitations: [],
    };
    const r = checkPermissionIsolation(set);
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => v.includes('shared'))).toBe(true);
  });

  it('detects path leakage', () => {
    const set = {
      schemaVersion: 1 as const,
      entries: [
        { componentId: 'a', repositoryId: 'a', allowedPaths: ['shared/'], credentialClass: 'write' as const, approvalRequired: true, limitations: [] },
        { componentId: 'b', repositoryId: 'b', allowedPaths: ['shared/'], credentialClass: 'read' as const, approvalRequired: true, limitations: [] },
      ],
      limitations: [],
    };
    const r = checkPermissionIsolation(set);
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => v.includes('path'))).toBe(true);
  });

  it('detects multiple admins', () => {
    const set = {
      schemaVersion: 1 as const,
      entries: [
        { componentId: 'a', repositoryId: 'a', allowedPaths: ['a/'], credentialClass: 'admin' as const, approvalRequired: true, limitations: [] },
        { componentId: 'b', repositoryId: 'b', allowedPaths: ['b/'], credentialClass: 'admin' as const, approvalRequired: true, limitations: [] },
      ],
      limitations: [],
    };
    const r = checkPermissionIsolation(set);
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => v.includes('admin'))).toBe(true);
  });
});

describe('validatePermissionSet', () => {
  it('validates an isolated set', () => {
    const set = {
      schemaVersion: 1 as const,
      entries: [
        { componentId: 'a', repositoryId: 'a', allowedPaths: ['a/'], credentialClass: 'write' as const, approvalRequired: true, limitations: [] },
      ],
      limitations: [],
    };
    const r = validatePermissionSet(set);
    expect(r.ok).toBe(true);
  });

  it('rejects an isolated-violating set', () => {
    const set = {
      schemaVersion: 1 as const,
      entries: [
        { componentId: 'a', repositoryId: 'a', allowedPaths: ['x/'], credentialClass: 'admin' as const, approvalRequired: true, limitations: [] },
        { componentId: 'b', repositoryId: 'b', allowedPaths: ['x/'], credentialClass: 'admin' as const, approvalRequired: true, limitations: [] },
      ],
      limitations: [],
    };
    const r = validatePermissionSet(set);
    expect(r.ok).toBe(false);
  });
});

describe('bindApproval', () => {
  it('produces a unique token per component/action', () => {
    expect(bindApproval('a', 'write')).toBe('approval:a:write');
    expect(bindApproval('a', 'write')).not.toBe(bindApproval('b', 'write'));
  });
});
