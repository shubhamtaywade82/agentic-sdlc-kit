# Work packages

One record per bounded work package. A work package targets **one** of: a confirmed audit question, a critical containment issue, one roadmap work package, one acceptance scenario or assertion group, one provider or host adapter, one bounded migration, one rollback or recovery defect, or one support-regression correction.

## Records

| File | Stage | State |
|---|---|---|
| [WP-D1-CONTRACT-FOUNDATION](WP-D1-CONTRACT-FOUNDATION.md) | D1 | Proposed. Six proposed schemas were added to the branch and then removed again. The D1 exit evidence does not exist. |
| [WP-D2-READ-ONLY-EXPLANATION](WP-D2-READ-ONLY-EXPLANATION.md) | D2 | Proposed. Nothing implemented. |

## Rules

1. Create the record from [TEMPLATE.md](TEMPLATE.md) before modifying code. The template shape is defined in section 9 of the [architecture README](../../../architecture/universal-engineering-orchestration/README.md).
2. Do not invent repository paths, commands, or provider capabilities to fill a record. Unknown values remain unknown until inspected.
3. Record the current state (branch, commits, uncommitted changes, baseline checks, pre-existing failures) before changing anything, and preserve it.
4. For work that spans repositories, create **one central record here**. Local pull requests reference its ID instead of keeping separate copies of its status.
5. A record never grants authority to merge, publish, deploy, access credentials, or run destructive Git operations.
