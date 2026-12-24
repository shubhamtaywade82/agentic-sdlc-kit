# Gate decisions

One record per roadmap gate decision. No roadmap stage exit gate has been met; the decisions below advance or repeat a stage with restrictions.

| Record                                            | Stage | Decision                          |
| ------------------------------------------------- | ----- | --------------------------------- |
| [D0-2026-12-21](D0-2026-12-21.md)                 | D0    | Repeat the stage after correction |
| [D0-2026-12-21-revised](D0-2026-12-21-revised.md) | D0    | Repeat the stage after correction |
| [D0-2026-12-22](D0-2026-12-22.md)                 | D0    | Repeat the stage after correction |
| [D0-2026-12-23](D0-2026-12-23.md)                 | D0    | Proceed with preview restrictions |
| [D3-2026-12-23](D3-2026-12-23.md)                 | D3    | Proceed with preview restrictions |
| [D4-2026-12-24](D4-2026-12-24.md)                 | D4    | Proceed with preview restrictions |
| [D5-2026-12-24](D5-2026-12-24.md) | D5 | Proceed with preview restrictions |

`D0-2026-12-23` is the governing D0 record. `D0-2026-12-21` is kept as history. `D0-2026-12-21-revised` and `D0-2026-12-22` are kept as history too; each carries a dated note that lists the points `D0-2026-12-23` supersedes, and neither its decision nor its evidence is rewritten.

## Record

Name a record `<stage>-<decision-id>.md`. A record answers four things, following the gate decision section of the [architecture README](../../../architecture/universal-engineering-orchestration/README.md):

```yaml
stage: 'D0'
decisionId: 'unknown until the decision is made'
decision: 'unknown'
evidenceReferences: []
supportDeclarationChange: 'none'
remainingBlockers: []
recommendedNextWorkPackage: 'unknown'
rationale: 'unknown'
```

`decision` takes exactly one of these values:

- Proceed to the next bounded stage.
- Proceed with preview restrictions.
- Remain in shadow mode.
- Remain read-only.
- Restrict a provider, host, recipe, or route.
- Repeat the stage after correction.
- Roll back the affected capability.
- Abandon the approach and preserve useful findings.

## Rules

1. A decision must cite the acceptance-run evidence and the unresolved limitations behind it.
2. Determine the stage from current acceptance evidence, not from document completion or the presence of implementations.
3. The author of an implementation is not the sole acceptance authority for governance or completion behavior.
4. A decision never grants authority to merge, publish, deploy, access production credentials, or run destructive Git operations.
