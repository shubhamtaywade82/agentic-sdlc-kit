#!/bin/sh
# scripts/acceptance/sdlc-dashboard/kit-shim.sh
#
# A `kit` for the live acceptance run: the repository's CLI, except that
# `dashboard snapshot` fails in the ways the pane must survive. The mode is read
# from KIT_SHIM_MODE_FILE on every call, so one running Claude Code session can
# be switched between modes without a restart.
#   good     the real CLI (default)
#   exit     exits 3 with a message on stderr
#   badjson  prints output that is not JSON
#   badsnap  prints JSON that is not a v2 snapshot
set -eu
# Resolve through symlinks: the shim is linked onto PATH as `kit`.
HERE=$(dirname "$(readlink -f "$0")")
MODE=good
if [ -n "${KIT_SHIM_MODE_FILE:-}" ] && [ -f "$KIT_SHIM_MODE_FILE" ]; then
  MODE=$(cat "$KIT_SHIM_MODE_FILE")
fi
if [ "${1:-}" = "dashboard" ] && [ "${2:-}" = "snapshot" ]; then
  case "$MODE" in
    exit) echo "kit: simulated failure (shim mode exit)" >&2; exit 3 ;;
    badjson) echo "<html>proxy error</html>"; exit 0 ;;
    badsnap) echo '{"schemaVersion":2,"generatedAt":"2026-01-01T00:00:00.000Z"}'; exit 0 ;;
  esac
fi
exec node "$HERE/../../../packages/cli/dist/index.js" "$@"
