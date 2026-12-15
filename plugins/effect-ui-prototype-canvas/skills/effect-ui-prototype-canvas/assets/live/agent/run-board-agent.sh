#!/usr/bin/env bash
# Starts the board's Claude inside its sandbox (after agent/up.sh and
# agent/seed-box.sh). Only the board's MCP server loads: --strict-mcp-config,
# and the box's profile turns off claude.ai connectors.
#
#   agent/run-board-agent.sh          in this terminal
#   agent/run-board-agent.sh --lasso  as a lasso agent on the box's herdr-core
#                                     machine (needs lasso on this host and,
#                                     once per box, the machine:
#     hc machine add --via 'isb exec -i -u dev -l proto-agent -- sh -c' \
#       --name proto-agent --temp --install)
. "$(dirname "$0")/lib.sh"
PROMPT=$(cat agent/prompt.md)
if [ "${1:-}" = --lasso ]; then
  jq -n --arg p "$PROMPT" --arg cfg "$BOX_CLAUDE/mcp.json" --arg t "board Claude ($BOARD_ID)" '{
    machine: "proto-agent", cwd: "/home/dev/app", checkout: "none", model: "sonnet",
    title: $t, parent: null, autoTitle: false,
    channels: ["server:proto-notes"], mcpConfig: $cfg, extraArgs: "--strict-mcp-config",
    prompt: $p}' |
    curl -fsS -X POST -H 'content-type: application/json' --data @- "${LASSO_API:-http://127.0.0.1:8390}/api/agents"
  echo
  exit
fi
exec isb -f isb.agent.yaml --env-file live.env exec -t -l agent -- claude --model sonnet --strict-mcp-config \
  --mcp-config="$BOX_CLAUDE/mcp.json" --dangerously-load-development-channels=server:proto-notes "$PROMPT"
