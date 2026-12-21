#!/usr/bin/env bash
# Run the AE-01 fixture: a read-only explanation of the repository at $1.
#
# Usage: scripts/run-ae01-fixture.sh [repository-path] [explanation-file]
#
# The script records a working-tree fingerprint, runs the citation check on the
# explanation, and reports whether the tree is unchanged. It does not modify
# the repository.
set -euo pipefail

REPO="${1:-.}"
EXPLANATION="${2:-}"

cd "$REPO"

echo "== AE-01: Explain existing code =="
echo "Repository: $(git rev-parse --show-toplevel)"
echo "HEAD: $(git rev-parse HEAD)"
echo "Branch: $(git rev-parse --abbrev-ref HEAD)"
echo "Dirty: $(git status --porcelain | wc -l | tr -d ' ')"

echo ""
echo "== Route =="
kit work route "Explain how authentication works. Do not modify files." --json | python3 -c "import json,sys; d=json.load(sys.stdin); print('kind:', d['kinds'][0]['kind']); print('maturity:', d['maturity']); print('verification:', d['verification']); print('ceiling:', d['posture']['ceiling']); print('steps:', d['recipe'])"

echo ""
echo "== Start (record fingerprint) =="
kit work readonly start

echo ""
if [ -n "$EXPLANATION" ] && [ -f "$EXPLANATION" ]; then
  echo "== Verify (citations + no-change) =="
  kit work readonly verify --explanation "$EXPLANATION"
else
  echo "== Verify (no-change only) =="
  kit work readonly verify
  echo ""
  echo "Pass --explanation <file> to also check citations."
fi
