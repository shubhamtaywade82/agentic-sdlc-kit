# Repository Intelligence Interface

Status: proposed contract (2026-12-17).

The Kit must consume repository intelligence through a generic, evidence-bearing interface rather
than depending on a single analysis engine. Specialized providers (Rails Flow Explorer, TypeScript
LSP-based analyzers, language-specific graph tools) implement this interface.

## Common evidence contract

Every provider returns:

- File/symbol references with locations.
- Dependency edges with evidence (source location, kind).
- Changed-impact sets for a given change.
- Confidence and limitations (e.g. static analysis vs runtime trace).

## Provider boundaries

- Rails Flow Explorer: Rails-specific static feature graph. Dynamic dispatch and runtime-only
  behavior are not fully resolved; its graph is static analysis, not a runtime execution trace.
- Providers remain stack-specific; the Kit stays language-agnostic.

## Rules

- The Kit must not import provider internals; it depends only on the common contract.
- Provider limitations must be surfaced in evidence output, not hidden.
- A provider's static-analysis results must never be presented as runtime truth.
