# Build and publish a Ruby gem

For `agent-runtime`- and `ollama-client`-style repositories: the `ruby-gem` profile, RSpec/RuboCop, gem build and local install/require smoke, and the Ruby release workflow.

## 1. Profile

```bash
kit inspect .
kit init .   # propose/confirm the ruby-gem profile
```

Profile concerns (plan D2): RSpec/Minitest, RuboCop when configured, bundle-audit, `gem build`, clean local install/require smoke, RubyGems release.

## 2. Verification contract

```bash
bundle exec rspec          # tests
bundle exec rubocop        # only if configured
bundle audit check --update
gem build *.gemspec
gem install ./*.gem -v <version> && ruby -e "require '<gem_name>'; puts 'ok'"
```

## 3. Deterministic CI

Adopt the reusable Ruby CI from `engineering-workflows` pinned to a commit SHA:

```yaml
jobs:
  ci:
    uses: shubhamtaywade82/engineering-workflows/.github/workflows/ruby-ci.yml@27970bd5c1529ae41b57de86337ed4b0aacb96e0
    with:
      ruby-version: '3.3'
      lint-command: bundle exec rubocop
      test-command: bundle exec rspec
```

## 4. Release contract

Ruby gem release goes through the reusable Ruby release contract on `engineering-workflows` (plan B4) when the first gem consumer is ready: gem build, metadata validation, local install/require smoke, changelog/version verification, protected publication from GitHub Actions. Use a trusted publishing mechanism where supported and verified; otherwise the credential-handling exception is documented explicitly in the workflow.

Until that contract is in place, publish manually from a verified build; do not improvise a second automated publish path.

## 5. Compatibility

If your gem depends on `ollama-client`, run your test matrix against the published gem artifact, not only a local path dependency (plan F1).

## Rollback

Revert the workflow pin; a bad gem release is documented via `gem yank` where still permitted, plus a patch release.

## Status

- **Verified:** reusable Ruby CI exists on `engineering-workflows` and the Kit `ruby-gem` profile is `supported` (`ollama-client`, `agent-runtime`).
- **Proposed:** the reusable gem release contract (plan B4, GEM-001).
