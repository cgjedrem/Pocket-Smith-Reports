#!/usr/bin/env bash

set -euo pipefail

resolve_repo_root() {
    if [[ $# -ge 1 && -n "${1:-}" ]]; then
        printf "%s\n" "$1"
        return
    fi

    if command -v git >/dev/null 2>&1; then
        git rev-parse --show-toplevel 2>/dev/null && return
    fi

    pwd
}

REPO_ROOT="$(resolve_repo_root "${1:-}")"
STATE_DIR="$REPO_ROOT/docs/dreams"
LAST_DREAM_FILE="$STATE_DIR/.last-dream-epoch"
PENDING_FILE="$STATE_DIR/.dream-pending"

mkdir -p "$STATE_DIR"

if [[ ! -f "$LAST_DREAM_FILE" ]]; then
    touch "$PENDING_FILE"
    echo "Dream due: first run (no timestamp)."
    exit 0
fi

LAST_DREAM_RAW="$(cat "$LAST_DREAM_FILE" 2>/dev/null || true)"
if [[ ! "$LAST_DREAM_RAW" =~ ^[0-9]+$ ]]; then
    touch "$PENDING_FILE"
    echo "Dream due: invalid timestamp, forcing reset."
    exit 0
fi

NOW_EPOCH="$(date +%s)"
ELAPSED="$(( NOW_EPOCH - LAST_DREAM_RAW ))"

if (( ELAPSED >= 86400 )); then
    touch "$PENDING_FILE"
    HOURS="$(( ELAPSED / 3600 ))"
    echo "Dream due: ${HOURS}h since last run."
    exit 0
fi

exit 1
