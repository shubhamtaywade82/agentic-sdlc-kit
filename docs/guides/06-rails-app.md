# Set up a Rails application or API

For Rails services and applications: project profile, database/migrations, background jobs, tests and deployment workflow.

## 1. Profile

```bash
kit inspect .
kit init .   # rails-app (application) or rails-api (service) profile
```

Profile concerns (plan D2): RSpec, RuboCop when configured, DB/schema/migration checks, security checks, service-level integration tests, deployment policy.

## 2. Verification contract (example)

```bash
bundle exec rspec
bin/rails db:validate       # schema consistency
bundle exec rubocop          # only if configured
bundle audit check --update
```

`kit init` derives the Rails commands from the repository, not from a fixed default:

- **Tests:** `bundle exec rspec` when the project has RSpec (`spec/` or `.rspec`). `bin/rails test` when it has Minitest (`test/test_helper.rb`). RSpec wins when both are present. With neither, no test command is written, so add one to `.ai-kit/project.yml` by hand.
- **Lint:** `bundle exec rubocop` only when `.rubocop.yml` exists.

The Kit never invents a linter your app does not use. `bin/rails db:validate` and `bundle audit` are not derived. Add them to `.ai-kit/project.yml` if your project runs them.

## 3. Deterministic CI

Adopt `engineering-workflows/ruby-ci.yml` pinned to a commit SHA (same caller pattern as the gem guide). Jobs/queue checks, security scans and deployment policy stay in your repository — reusable workflows supply common jobs, not repository policy.

## 4. Optional integrations

- CI Agent Action for advisory PR review (COMMENT-only).
- `agent-runtime`/`ollama-client` when your app embeds an agent runtime.
- Ruby skills via `kit skills`.

## Rollback

Revert workflow pins; the project profile diff is one file (`.ai-kit/project.yml`).

## Status

- **Verified:** reusable Ruby CI; `rails-app` fixture exists in the Kit (`fixtures/fixture-rails-api`).
- **Proposed:** `rails-app` / `rails-api` as catalog profiles (plan KIT-002).
