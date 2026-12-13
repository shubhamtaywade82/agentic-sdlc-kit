import { loadDevelopSkills } from '../develop-skills-loader.js';
import type { WorkflowStage } from './stages.js';

/**
 * Stage -> stack id -> skills to load from that stack's pack. Every skill
 * name was verified to exist in its pack on 2026-11-23. Skills are loaded
 * on demand; the kit never bundles pack content.
 */
export const WORKFLOW_SKILLS: Readonly<
  Record<WorkflowStage, Readonly<Record<string, readonly string[]>>>
> = {
  requirements: {
    'ruby-rails': ['planning-interview', 'planning-wayfinder'],
    ruby: ['planning-interview', 'planning-wayfinder'],
    'node-typescript': ['node-task-decomposition'],
    'react-typescript': ['frontend-risk-classification'],
  },
  spec: {
    'ruby-rails': ['planning-spec'],
    ruby: ['planning-spec'],
    'node-typescript': ['node-implementation-planning'],
    'react-typescript': ['agent-workflow'],
  },
  plan: {
    'ruby-rails': ['planning-tickets'],
    ruby: ['planning-tickets'],
    'node-typescript': ['node-change-impact-analysis', 'node-module-boundaries'],
    'react-typescript': ['frontend-architecture', 'frontend-monorepo'],
  },
  develop: loadDevelopSkills(),
  tdd: {
    'ruby-rails': ['ruby-tdd-refactoring', 'rails-test-engineering'],
    ruby: ['ruby-tdd-refactoring'],
    'node-typescript': ['node-testing', 'node-test-isolation-engineering'],
    'react-typescript': ['react-testing-engineering', 'testing-library'],
  },
  verify: {
    'ruby-rails': ['rails-test-engineering', 'rubocop'],
    ruby: ['rubocop'],
    'node-typescript': ['node-native-test-runner', 'node-integration-testing'],
    'react-typescript': ['frontend-test-reliability', 'vitest'],
  },
  review: {
    'ruby-rails': ['ai-code-review', 'change-review', 'stack-minimality-review', 'rubocop'],
    ruby: ['change-review', 'stack-minimality-review', 'rubocop'],
    'node-typescript': ['node-code-review', 'node-review-feedback'],
    'react-typescript': ['react-review', 'react-architecture'],
  },
  fix: {
    'ruby-rails': ['ruby-debugging'],
    ruby: ['ruby-debugging'],
    'node-typescript': ['node-debugging', 'node-repository-forensics'],
    'react-typescript': ['frontend-debugging'],
  },
  refactor: {
    'ruby-rails': ['ruby-clean-code', 'ruby-service-objects'],
    ruby: ['ruby-clean-code'],
    'node-typescript': ['node-refactoring', 'node-legacy-modernization'],
    'react-typescript': ['frontend-codemod-migration', 'react-compiler'],
  },
  release: {
    'ruby-rails': ['rails-release-engineering'],
    ruby: ['rails-release-engineering'],
    'node-typescript': ['node-release-engineering', 'node-npm-publishing'],
    'react-typescript': ['frontend-production', 'github-pages'],
  },
};
