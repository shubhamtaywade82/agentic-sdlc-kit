# Changelog

## [0.10.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v0.9.1...v0.10.0) (2026-11-29)


### Features

* **bench:** agent regression benchmark harness (T6, [#46](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/46)) ([ccf3474](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ccf34749d88556d693dcf851e8563dd2209926a7))
* **cli:** kit verify --strength and kit feature strength &lt;task-id&gt; ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([a530ff5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a530ff5ab16436ed4f7a0f2f9ad872b032c3698d))
* **cli:** serve the agent tool surface over MCP with kit mcp ([6f6107c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6f6107c0163f7bf58938a16e18743bf264e5d203))
* **constitution:** M1 enforcement pipeline and M2 read-only MCP tools (ADR-0023/0024) ([b5f0f78](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b5f0f78488543735669599b90a29dbbe82683c5b))
* **constitution:** rule adapter boundary with ast-grep and linter adapters (T4) ([d6d688f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d6d688f014c9874dde0f1032267dd4b25552d155))
* **context:** task-scoped project context and read-only MCP tools (T3, Kit side) ([cbe8bbc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cbe8bbcc6b68320de85568382a50264d7b04f0a2))
* **contracts:** EngineeringRule/Baseline contract + ADR-0023, ADR-0024 ([09ea2fe](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/09ea2fedfd85b6c7dbcc9712ea485cfaef8723b3))
* decision trace of offers and evidence ids in the journal ([bf3cce6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bf3cce6a144ff8901aaef7509961b9d198b0e54c))
* **execution:** per-run isolation profile, fail-closed doctor check (T8, [#49](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/49)) ([f35729d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f35729d21b37fdf68713e457b069874451b79268))
* feed rejected TDD attempts back with a bounded recovery hint ([ffe60e3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ffe60e32c92e5b0ad454cd3f6a433a3c31091998))
* feed rejected TDD attempts back with a bounded recovery hint ([36024e9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/36024e9c3e6d8c167c3059b6ddfc1125dd738345))
* **knowledge:** opt-in, dry-run, secret-scanned rule export design (T9, ADR-0027) ([4720808](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4720808dddc53b8579c5d869d503e863df19f6f7))
* **learning:** privacy-safe learning events, memory candidates with expiry (T5, ADR-0026) ([04b0f3f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/04b0f3fc1052e18c1e653183927c47aa516f550d))
* **onboard:** declaration conflicts and tools named but not installed (T2) ([f0c70c9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f0c70c9e0817c02014a67325e840ab4f161dfd17))
* **onboard:** kit onboard --dry-run reports declared standards (ADR-0023 §7) ([4f88fa9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4f88fa94fca105b8de4bd8be357c52062bf0ab9f))
* **onboard:** kit onboard writes proposed rules and the baseline (ADR-0023 §7) ([bbb62ca](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bbb62ca50803bfc40829206f90cc2784c7569719))
* **routing:** measured routing table beside the M12 policy (T7, [#48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/48)) ([d11fdc3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d11fdc3e2f1d511ed98b9fa6cd73131df987820f))
* **rules:** kit rules explain and diff-based baseline accept (T1) ([0a369d9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0a369d930b697b945710ade55504573692953889))
* test-strength evidence — mutation testing in the TDD evidence chain ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([14ed7b8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/14ed7b8fd25238b1692421a18d980a260629fdd6))
* typed agent tool dispatcher and strict tool schemas ([9e5f8d5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9e5f8d5eddc5de25321bdef10bc19e7799f00941))


### Bug Fixes

* **onboard,rules:** pilot-driven fixes from ollama-sdk (T9b) ([5dc521f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5dc521f6fae71407c2ff34a4557620752b72cbda))
* **rule-adapters,doctor:** CI tests use resolved paths and a fast runtime probe ([e46c8d4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e46c8d406069b5b62311bdfbc5cc9f0740652d61))
* **rule-adapters:** linter findings through a symlinked project root were silently dropped (CI) ([bbbfb7a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bbbfb7af7eb2ed8f0d3b1e27e4956d997d5904d6))
