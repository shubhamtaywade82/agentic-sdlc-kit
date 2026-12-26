# Coverage declarations

One versioned coverage record per lifecycle activity, named `<activity-id>.yaml`. **Two records exist: `lifecycle-single-writer.yaml` and `cross-repository-coordination.yaml`. No activity is advertised as supported.**

A record follows the coverage record in section 15 of `docs/architecture/universal-engineering-orchestration/COMPLETE_DEVELOPER_LIFECYCLE_COVERAGE.md`. Its starting values are the honest ones:

```yaml
activityId: "<activity-id>"
taxonomyVersion: "unknown"
recipeReferences: []
ownership:
  contractOwner: "agentic-sdlc-kit"
  implementationOwners: []
  reviewers: []
currentState:
  auditStatus: "unassessed"
  designStatus: "designed"
  implementationStatus: "unknown"
  verificationStatus: "unverified"
  supportDeclaration: "not_advertised"
declaredScope:
  repositoryShapes: []
  hosts: []
  executionPaths: []
  maturityTargets: []
  providers: []
requiredOutcomes: []
requiredClaims: []
acceptanceEvidence:
  fixtures: []
  testRuns: []
  componentRevisions: []
knownLimitations: []
unsupportedConditions: []
migrationDependencies: []
lastAssessedAt: null
```

## Rules

1. Leave an unsupported dimension empty or explicit. Never fill it by assumption.
2. `designStatus: "designed"` does not imply implementation.
3. `implementationStatus: "implemented"` does not imply verification.
4. `verificationStatus: "verified"` requires current acceptance-run references.
5. `supportDeclaration: "supported"` requires current acceptance, ownership, compatibility, rollback, and support evidence that names the repository shapes, hosts, execution paths, and maturity targets it covers.
6. Reevaluate a record after a material contract, provider, or workflow change, and whenever a regression appears.
