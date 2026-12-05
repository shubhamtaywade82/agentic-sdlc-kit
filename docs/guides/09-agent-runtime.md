# Set up an agent runtime

For runtime integrations: Ollama client install, tool/policy boundaries, MCP integration, runtime budgets and observability.

## Choose the runtime

| Runtime | Language | Depends on |
|---|---|---|
| `agentic-runtime` | TypeScript | `ollama-sdk` |
| `agent-runtime` | Ruby | `ollama-client` |
| `nexum` | harness | Kit protocol (pinned) |

The TypeScript and Ruby stacks are separate products; they share protocol documentation, not implementations.

## Boundaries that hold everywhere (ADR-ECO-008)

- Model routing stays deterministic; policy decisions never come from model output.
- Tool execution only through the registered tool/policy path; the executor never calls the LLM directly.
- Timeouts, abort, budget exhaustion and approval-provider failure are tested paths.
- MCP integrations enter as tools, not as ambient authority.

## Setup

```bash
npm install agentic-runtime   # or: gem install agent-runtime
```

Follow the runtime's README for its public API, then record the dependency in your project profile's integrations. Verify the packed-tarball consumer example from the runtime's documentation (plan F2).

## Status

- **Verified:** both runtimes exist with published APIs (see their READMEs).
- **Proposed:** `agent-runtime-ts` / `agent-runtime-ruby` Kit profiles (plan KIT-002) and complete packed-consumer matrices (plan RT-001/RT-002).
