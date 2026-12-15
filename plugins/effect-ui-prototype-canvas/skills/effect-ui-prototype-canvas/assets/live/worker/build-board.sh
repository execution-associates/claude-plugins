#!/usr/bin/env sh
# The board build (`pnpm build:notes`): the single-file prototype, told to
# join its board live, copied to where the Worker serves it, with a build id
# the deployer and open pages use to tell builds apart.
set -eu
cd "$(dirname "$0")/.."
BOARD_ID=$(sed -n 's/^BOARD_ID=//p' live.env 2>/dev/null)
B=$(date -u +%Y%m%d-%H%M%S)
VITE_BOARD_LIVE=1 VITE_BOARD_ID="${BOARD_ID:-prototype}" VITE_BUILD_ID="$B" vite build --mode prototype
cp dist/prototype/prototype.html worker/public/index.html
printf '{"build":"%s"}\n' "$B" > worker/public/build.json
echo "build $B"
