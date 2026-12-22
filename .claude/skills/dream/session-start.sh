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
PENDING_FILE="$REPO_ROOT/docs/dreams/.dream-pending"

if [[ -f "$PENDING_FILE" ]]; then
    echo "dream-start: pending marker found. run /dream now"
    exit 0
fi

exit 1