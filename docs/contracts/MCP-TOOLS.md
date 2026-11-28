# MCP tools (agentic-sdlc-kit)

Served by `kit mcp` over stdio. Each tool validates its input with a strict
zod schema: an unknown key is an error, so no call can carry a command, a
shell fragment or an arbitrary path. Tools return results, never exceptions.

Mods (agentic-mods) have no MCP client. They use the same operations through
`kit context --json` and `kit rules … --json`, which share these contracts.

## Tools

| Tool | Input | Output (contract) | Writes state |
|---|---|---|---|
| `kit_next` | `{ featureId }` | `NextAction` | Records the offer in the journal |
| `kit_phase` | `{ featureId, taskId, phase }` | phase result | Yes: TDD evidence |
| `kit_status` | `{ featureId }` | task phases and attempts | No |
| `kit_rules_resolve` | `{ files[], stacks? }` | applicable rules and matched files | No |
| `kit_rules_evaluate` | `{ files?, stacks? }` | `ConstitutionEvaluation` | No |
| `kit_project_context` | `{ files?, stacks? }` | `ProjectContext` (`contracts/context`) | No |
| `kit_rules_explain` | `{ ruleId }` | `RuleExplanation` (`contracts/constitution/cli-output`) | No |
| `kit_adr_search` | `{ query? }` | decision titles, at most 25 | No |
| `kit_patterns_search` | `{ query? }` | pattern summaries, at most 25 | No |
| `kit_verification_status` | `{}` | last recorded `VerificationReport`, or `null` | No |

Only `kit_next` and `kit_phase` write, and both are the existing TDD
workflow. All context tools are read-only.

## Guarantees

- Input schemas are strict. Rule ids must match the rule id pattern. Paths
  must be repository-relative, without traversal.
- Results never include source code or prompt content. Context returns rule
  statements, decision titles and pattern summaries.
- `kit_project_context` returns `constitution.gate: null` when it was not
  evaluated (no files given, or no constitution). `null` is never a pass.
- `constitution.required` (project.yml) tells a host that a failed or
  unavailable constitution must block, not pass.

## Host behaviour

- Pre-write enforcement exists only in hosts that provide a hook (Claude Code
  `PreToolUse`). Other hosts rely on `kit verify` and CI.
- The last verification report is recorded at `.ai-kit/state/last-verify.json`,
  which is gitignored. It is evidence of the last run, not a policy.
