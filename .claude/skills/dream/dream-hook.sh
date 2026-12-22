#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="${1:-}"

if bash "$SCRIPT_DIR/should-dream.sh" "$REPO_ROOT" >/dev/null 2>&1; then
    echo "dream-hook: pending marker created"
fi

# Always succeed to avoid blocking session-end flow.
exit 0
