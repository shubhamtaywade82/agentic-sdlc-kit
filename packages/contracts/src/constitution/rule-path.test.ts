import { describe as describeRule, expect as expectRule, it as itRule } from 'vitest';
import { RuleCheckSchema, isRepoRelativePath } from './rule.js';

describeRule('rule file paths are repository-relative', () => {
  itRule.each(['rules/no-eval.yml', 'a/b/c.yml'])('accepts %s', (p) => {
    expectRule(isRepoRelativePath(p)).toBe(true);
  });
  itRule.each(['/etc/rules.yml', '../outside.yml', 'C:/x.yml', 'a\\..\\x.yml', ''])('rejects %p', (p) => {
    expectRule(isRepoRelativePath(p)).toBe(false);
  });
  itRule('an ast-grep check with an unsafe ruleFile is rejected by the contract', () => {
    expectRule(RuleCheckSchema.safeParse({ kind: 'ast-grep', ruleFile: '../x.yml' }).success).toBe(false);
    expectRule(RuleCheckSchema.safeParse({ kind: 'ast-grep', ruleFile: 'rules/x.yml' }).success).toBe(true);
  });
});
