#!/bin/sh
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
bin="./node_modules/.bin/agentlintel";
[ -x "$bin" ] || bin=$(command -v agentlintel 2>/dev/null)
[ -n "$bin" ] || { echo "agentlintel: CLI not found" >&2; exit 2; }
out=$("$bin" check 2>&1); code=$?
[ "$code" -eq 0 ] || { echo "$out" >&2; exit 2; }
