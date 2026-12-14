# Ruby & Rails First-Class Code Review Guide

`agentic-sdlc-kit` treats Ruby and Rails code review as a deterministic-first, provenance-backed loop composed with [`rails-flow-explorer`](https://github.com/shubhamtaywade82/rails-flow-explorer) (`rfe-mcp`) and [`ruby-agent-skills`](https://github.com/shubhamtaywade82/agentic-rails-pack).

## 1. Workflow Loop

```bash
kit review REV-001 start --base main
kit next REV-001 --json               # -> review.collect
kit review REV-001 collect --json      # deterministic scanners + structural checks + RFE provenance
kit review REV-001 analyze --findings findings.json --standards "..." --spec-assessment "..."
kit review REV-001 resolve F-001 --fixed   # or: --waive --reason "..."
kit review REV-001 verify
kit journal REV-001 --verify
```

To require a passing review before `kit feature <id> verify` completes, opt in via `.ai-kit/project.yml`:

```yaml
review:
  required: true
  blockOn: ['P0', 'P1']
  scanners: ['rubocop', 'brakeman', 'bundler-audit', 'reek']
```

## 2. Ruby & Rails Tool and Gem Catalog

### Deterministic Core (Static, Security, Dependencies, Loader)

- **RuboCop (`rubocop`):** `--force-exclusion --format json`
  - **Official plugins:** `rubocop-performance`, `rubocop-rails`, `rubocop-rspec`, `rubocop-minitest`, `rubocop-rake`, `rubocop-sequel`, `rubocop-thread_safety`, `rubocop-capybara`, `rubocop-factory_bot`, `rubocop-rspec_rails`, `rubocop-i18n`
  - **Third-party plugins:** `rubocop-require_tools`, `cookstyle`, `rubocop-packaging`, `rubocop-sorbet`, `rubocop-graphql`, `rubocop-changed`, `rubocop-sketchup`
- **Security & Dependencies:** `brakeman` (`--format json` / SARIF), `bundler-audit` (`check --format json`), `scryer` (optional unified severity report)
- **Autoloading:** `bundle exec rails zeitwerk:check` and `Rails.application.eager_load!`

### Database, Schema & Migration Health

- `strong_migrations` (unsafe DDL guard), `active_record_doctor` (missing/unused indexes, orphaned FKs), `database_consistency`
- `transaction_guard` (detects mail/job/HTTP calls inside open transactions), `db_validator`
- `annotate`, `rails-erd`, `rails-mermaid_erd`, `pghero`, `activerecord-explain-analyze`

### Performance & N+1 Detection

- `bullet`, `prosopite`, `marginalia`
- Profilers & benchmarks (measurement-led): `rack-mini-profiler`, `stackprof`, `ruby-prof`, `memory_profiler`, `derailed_benchmarks`, `benchmark-ips`, `test-prof`

### Smells, Complexity, Boundaries & Static Typing

- `reek` (`--format json`), `flog` (ABC complexity), `flay` (structural duplication), `rubycritic`
- `debride` (unused methods), `traceroute` (unused routes), `fasterer`, `rails_best_practices`
- `rubrowser`, `packwerk`, `sorbet` / `sorbet-rails` / `tapioca` / `rbs` / `steep`

### Testing & Coverage

- `rspec-rails`, `factory_bot_rails`, `simplecov`, `undercover`, `mutant` / `mutant-rspec`, `vcr`, `webmock`

## 3. MCP Ecosystem

### Built-in `kit mcp install` Catalog (Read-Only / Isolated)

| Server | Command | Capability | Purpose |
| --- | --- | --- | --- |
| `rails-flow-explorer` | `rfe-mcp` | `repository.read` | `rails-ai-context` + Prism + YARD `FeatureGraph` with `schemaVersion`, `revision`, `evidence[]`, `confidence`, `unverifiedNotes[]` |
| `ruby-agent-skills` | `ruby-agent-skills-mcp` | `repository.read` | Skill routing (`list_skills`, `get_skill`, `route_prompt`, `list_companions`, `route_cross_pack`) |
| `rails-mcp-server` | `rails-mcp-server --single-project` | `repository.read` | Schema, routes, models, controllers, project structure |
| `coatepec` | `coatepec` | `process.test` | Isolated warm RSpec runner sidecar |

### Companion Ecosystem (Opt-In, Explicitly Configured per Trust Boundary)

Follow `ruby-agent-skills/mcp/permissions.yml` and `ADR-0020` before enabling execution or database MCPs:

- **Context & Introspection:** `rails-ai-context`, `rails-ai-bridge`, `rails-ai-agents`
- **Test & Harness Feedback:** `ask-rails-harness-mcp`, `ask-ruby-harness-mcp` (disposable dev/test DB only)
- **Database Administration (opt-in, non-prod):** `postgres-mcp-pro`, `devdb`, `ruby-postgres-mcp-server`
- **Runtime / Debugging (opt-in, isolated local only):** `ruby-console-mcp`, `debug-mcp`
- **Cross-Stack / CI / Browser (opt-in, approval-gated):** `github`, `sentry`, `playwright`, `context7`, `web-dev-mcp-gateway`

## 4. Constitution Seed Rules (`templates/constitution/ruby-rails/`)

Copy or adapt `templates/constitution/ruby-rails/*.yml` into `.ai-kit/constitution/rules/`:

- `RAILS-SEC-001` (`PermitAttributes`): disallow `params.permit!`
- `RAILS-SEC-002` (`CrossSiteScripting`): disallow unsanitized `html_safe` / `raw` / `<%==`
- `RAILS-SEC-003` (`SQL`): disallow SQL string interpolation
- `RAILS-SEC-004` (`UnsafeReflection`): disallow dynamic `constantize` / `send` from params
- `RAILS-SEC-005` (`ForgerySetting`): preserve CSRF protection
- `RAILS-AUTHZ-001`: scope record lookups to `current_user` / `current_tenant`
- `RAILS-DB-001`: zero-downtime migration & schema sync checks
- `RAILS-AR-001`: flag `update_all` / `delete_all` validation and callback bypasses
