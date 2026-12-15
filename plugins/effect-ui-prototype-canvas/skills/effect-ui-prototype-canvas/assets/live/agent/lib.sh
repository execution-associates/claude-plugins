# Shared by the scripts in agent/: run from anywhere, work in the app's root,
# read live.env. Sourced, not run.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -r live.env ] || { echo "no live.env: copy live.env.example and fill it in" >&2; exit 1; }
set -a
. ./live.env
set +a
for v in BOARD_ID PROTO_DOMAIN PROTO_WORKER_NAME CLOUDFLARE_ACCOUNT_ID AGENT_CLAUDE_DIR; do
  [ -n "${!v:-}" ] || { echo "live.env: $v is empty" >&2; exit 1; }
done
BOARD_URL="wss://$PROTO_DOMAIN/api/board/$BOARD_ID"
# Where the board Claude's Claude Code folder is mounted inside its sandbox.
BOX_CLAUDE=/home/dev/.board-claude
agent_isb() { isb -f isb.agent.yaml --env-file live.env "$@"; }
