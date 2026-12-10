# Install and configure CI Agent

Advisory AI for CI: policy-gated PR review, failed-CI diagnosis with bounded draft fixes, scheduled improvement scans. Manifest: `.nemesis/ci-agent.yml`. Action: **vendored at `.github/actions/ci-agent/`** (verbatim copy of `shubhamtaywade82/ci-agent/action@4d626daa8be72cce92aa0ddb952a4a32119dc5d3`; integrity re-verified against `MANIFEST.json` by `scripts/workflow-permissions.test.ts`).

## 1. Generate and validate the manifest

```bash
ci-agent init .      # detects toolchain, writes conservative .nemesis/ci-agent.yml
ci-agent validate .  # parses and validates the manifest
ci-agent doctor     # pre-flight: manifest, model tag, token class, CI coupling
```

`init` is idempotent, never overwrites an edited manifest without `--force`, and never touches branch protection or repository secrets.

## 2. Add the Action to a workflow

```yaml
- uses: shubhamtaywade82/ci-agent/action@4d626daa8be72cce92aa0ddb952a4a32119dc5d3
  with:
    mode: review
    ollama-api-key: ${{ secrets.OLLAMA_API_KEY }}
    model-review: ${{ vars.OLLAMA_MODEL_REVIEW }}
```

Pin to a full commit SHA (or a reviewed release tag). Modes: `auto | review | fix | scan | doctor | validate`.

## 3. Required permissions and secrets

| Need | Grant |
|---|---|
| Reading PR diffs | `contents: read`, `pull-requests: read/write` for comments |
| Review gate reading checks | `checks: read`, `statuses: read` |
| Filing must-fix issues | `issues: write` |
| Autofix draft PR | GitHub **App installation token** (personal tokens are refused) |

Secrets/variables: `OLLAMA_API_KEY` (secret), `OLLAMA_MODEL_REVIEW/FIX/SCAN` (variables). Without the key, review skips explicitly — never a failure.

## 4. Security model (invariants)

COMMENT-only review; never approves or merges. Autofix: same-repository target, unchanged expected head SHA, explicit opt-in label, bounded attempts/files/paths, draft PR only. No execution of untrusted PR code: the agent runs from default-branch tooling and treats PR diffs as data. Source sharing to the cloud model is opt-in and off by default for private repositories. Deterministic CI is completely independent of the agent.

## 5. Data policy

`.nemesis/ci-agent.yml` declares `dataPolicy.classification` and `sendSourceToCloud`; redaction paths cover env/secret/credential files by default. Audit records (JSONL) include evidence hashes and exclude secrets.

## Rollback

Remove the workflow step and the manifest; nothing else changed. Review comments remain as history.

## Status

- **Verified:** Action (`ci-agent/action@e6892ef`), manifest (`.nemesis/ci-agent.yml`), and CLI (`init`, `validate`, `run`, `doctor`) in the standalone repository; adopted in `agentic-sdlc-kit`, `local-workbench`, and `rails-flow-explorer`.
