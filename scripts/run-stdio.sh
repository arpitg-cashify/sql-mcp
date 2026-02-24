#!/usr/bin/env bash
# Run the SQL MCP server in stdio mode so the agent can start it automatically.
# Use this script as the "command" in your MCP config (see README).
# The script finds the repo root from its own path, so it works from any cwd.

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

if [[ ! -f build/main.js ]]; then
  echo "Run 'npm run build' in $REPO_ROOT first." >&2
  exit 1
fi

exec node build/main.js --stdio
