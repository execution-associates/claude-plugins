#!/usr/bin/env bash
# Gives the board Claude's sandbox what it needs to start, so any launcher
# (lasso on the herdr-core machine, or a plain terminal) needs nothing else:
#   - in AGENT_CLAUDE_DIR (its Claude Code folder, mounted in the box):
#     settings, onboarding and folder trust, and mcp.json for the board
#   - inside the box: the two tokens in a mode-600 file, and a login-profile
#     block that puts claude on PATH and points it at that folder.
#
# Needs in its environment: CLAUDE_CODE_OAUTH_TOKEN (`claude setup-token`),
# PROTO_NOTES_ACCESS_ID and PROTO_NOTES_ACCESS_SECRET (the board's Access
# service token). With 1Password, for example:
#   op run --env-file agent/secrets.env -- agent/seed-box.sh
# They enter over isb exec -e, so never argv, the isb spec or incus config.
# Run again after `isb down` (the box's home goes with it) or to rotate.
. "$(dirname "$0")/lib.sh"
for v in CLAUDE_CODE_OAUTH_TOKEN PROTO_NOTES_ACCESS_ID PROTO_NOTES_ACCESS_SECRET; do
  [ -n "${!v:-}" ] || { echo "$v is not set" >&2; exit 1; }
done

# The Claude Code folder: written fresh except what Claude keeps itself.
mkdir -p "$AGENT_CLAUDE_DIR"
cp agent/claude/settings.json "$AGENT_CLAUDE_DIR/settings.json"
[ -e "$AGENT_CLAUDE_DIR/.claude.json" ] || cp agent/claude/claude.json "$AGENT_CLAUDE_DIR/.claude.json"
jq -n --arg url "$BOARD_URL" '{mcpServers: {"proto-notes": {
  command: "node", args: ["/home/dev/app/channel/dist/proto-notes-channel.mjs"],
  env: {
    PROTO_NOTES_URL: $url,
    PROTO_NOTES_BUILD_CMD: "pnpm check && pnpm build:notes (from /home/dev/app)",
    PROTO_NOTES_BUILD_FILE: "/home/dev/app/worker/public/build.json"
  }}}}' > "$AGENT_CLAUDE_DIR/mcp.json"

agent_isb exec -T -u dev \
  -e CLAUDE_CODE_OAUTH_TOKEN -e PROTO_NOTES_ACCESS_ID -e PROTO_NOTES_ACCESS_SECRET \
  -e BOX_CLAUDE="$BOX_CLAUDE" agent -- bash -c '
set -eu
umask 077
mkdir -p ~/.config/board-agent
{
  printf "export CLAUDE_CODE_OAUTH_TOKEN=%q\n" "$CLAUDE_CODE_OAUTH_TOKEN"
  printf "export PROTO_NOTES_ACCESS_ID=%q\n" "$PROTO_NOTES_ACCESS_ID"
  printf "export PROTO_NOTES_ACCESS_SECRET=%q\n" "$PROTO_NOTES_ACCESS_SECRET"
} > ~/.config/board-agent/env
umask 022
sed -i "/^# >>> board-agent/,/^# <<< board-agent/d" ~/.profile
cat >> ~/.profile <<PROFILE
# >>> board-agent
PATH="\$HOME/.local/share/mise/shims:\$PATH"
export CLAUDE_CONFIG_DIR=$BOX_CLAUDE
export ENABLE_CLAUDEAI_MCP_SERVERS=false
[ -r "\$HOME/.config/board-agent/env" ] && . "\$HOME/.config/board-agent/env"
# <<< board-agent
PROFILE
echo seeded'
