#!/usr/bin/env bash
# Creates or refreshes the board Claude's sandbox (isb.agent.yaml): opens the
# npm registry just long enough to install Claude Code and pnpm, then starts
# it again with only Anthropic's API and the board reachable.
# Afterwards: agent/seed-box.sh (tokens), then agent/run-board-agent.sh.
. "$(dirname "$0")/lib.sh"
mkdir -p "$AGENT_CLAUDE_DIR"
isb -f isb.agent.yaml -f agent/setup.override.yaml --env-file live.env up -d
agent_isb exec -T agent -- bash -lc '
  set -e
  export PATH=$HOME/.local/share/mise/shims:$PATH
  command -v claude >/dev/null && command -v pnpm >/dev/null && { echo "tools: already there"; exit 0; }
  npm install -g --no-fund --no-audit @anthropic-ai/claude-code pnpm@10 >/dev/null
  mise reshim 2>/dev/null || true
  echo "tools: installed"'
agent_isb up -d
agent_isb exec -T agent -- bash -c 'curl -s -m 5 -o /dev/null https://registry.npmjs.org && echo "WARNING: registry still reachable" || echo "egress: closed to the registry"'
