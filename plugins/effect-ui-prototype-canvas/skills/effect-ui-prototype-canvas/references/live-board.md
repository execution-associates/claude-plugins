# Live board: shared notes, and Claude on the board

Use the live board when several people need to see the same notes as they
work. It requires an authenticated Cloudflare CLI (`cf`) and isb. For individual
feedback, use **Send to Claude** in a lasso Page or **Copy for Claude** elsewhere
(`references/notes.md`).

Three levels, each built on the one before:

1. **Shared board.** The prototype is served by a Cloudflare Worker behind
   Cloudflare Access, and each board is a Durable Object: everyone on the page
   sees the same notes, cursors and names, live.
2. **Claude on the board.** A Claude Code session joins the board through a
   channel (an MCP server that pushes events into the session). It sees every
   note and acts only when addressed: `@Claude` in the text, or the **✦ Ask**
   toggle in a comment. It replies in threads, shows a status (looking,
   working, done, blocked), edits the prototype and announces the new build;
   open pages show a reload banner.
3. **Sandboxed board Claude.** That session runs in an isb sandbox that can
   change the prototype and nothing else, and a deployer on the host ships its
   builds.

The files are in `assets/live/`. Copy them into the app's root (next to
`package.json`), then:

```sh
cp live.env.example live.env          # fill it in (no secrets in it)
jq '.scripts["build:notes"]="sh worker/build-board.sh"' package.json > p && mv p package.json
```

`build:notes` builds the single file with `VITE_BOARD_LIVE=1`, which is what
makes a page join its board; every other build stays local and never opens
a socket. It copies the page to `worker/public/` with a build id.

## 1. Shared board

Develop in the dev sandbox (`isb.yaml`, app folder only). Install all three
packages there:

```sh
isb up -d
isb exec dev -- sh -c 'npm install -g pnpm@10 && mise reshim'     # once per sandbox
isb exec dev -- sh -c 'pnpm install && pnpm -C worker install && pnpm -C channel install && pnpm -C channel build'
```

**Locally, no account needed:**

```sh
isb exec dev -- pnpm build:notes
isb exec -w /home/dev/app/worker dev -- env CI=1 pnpm exec cf dev --port 8787 --host 0.0.0.0   # long-running
isb exec dev -- node worker/test/ws-smoke.mjs    # two clients: ops, pins, replies, presence
```

`--host 0.0.0.0` matters: without it the Worker listens on `localhost` only
and neither the tests nor the forwarded port reach it. `isb port get` shows
the host port. The page has no Vite client, so a rebuild never reloads it:
the board announces builds and pages offer a reload.

**Deployed.** Nothing in the files names an account or hostname; `live.env`
does (`CLOUDFLARE_ACCOUNT_ID`, `PROTO_WORKER_NAME`, `PROTO_DOMAIN`), because
several accounts may be configured. Ask the person which account and
hostname, and who may open it, before creating anything: this publishes
their prototype.

1. **Access first**, so the hostname is never open: a self-hosted Access
   application for `PROTO_DOMAIN` with an allow policy for the people
   (an email domain, a list of addresses), via
   `cf zero-trust access applications create --body …`
   (`cf zero-trust access applications create --help` lists the fields).
   For level 2 or 3 also create a service token
   (`cf zero-trust access service-tokens create`) and add a policy with the
   decision `non_identity` that includes it: that is how a session that cannot
   sign in reaches the board. Store the token's id and secret in the person's
   secret manager straight away; the secret is shown once.
2. **Build in the sandbox, deploy from the host** (where `cf` is signed in):

   ```sh
   set -a; . ./live.env; set +a
   isb exec -e CLOUDFLARE_ACCOUNT_ID -e PROTO_DOMAIN -e PROTO_WORKER_NAME dev -- \
     sh -c 'pnpm build:notes && cd worker && pnpm exec cf build'
   (cd worker && cf deploy --prebuilt --dry-run)   # then without --dry-run
   ```

The Worker has no workers.dev or preview address (`workersDev: false`,
`previewUrls: false`): the custom domain behind Access is the only way in.
It names each author from `Cf-Access-Authenticated-User-Email`, so names on a
deployed board can't be spoofed; locally, people type a name.

## 2. Claude on the board

The channel server is `channel/` (built to `channel/dist/proto-notes-channel.mjs`).
Start a Claude Code session in the app folder with it:

```sh
claude --mcp-config=channel/mcp.example.json \
  --dangerously-load-development-channels=server:proto-notes
```

- Write both flags with `=`. The spaced form of the channels flag takes
  every following argument, the prompt included.
- Claude Code shows a warning for development channels that needs Enter.
- `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` turns channels off.
- A session on the deployed board needs `PROTO_NOTES_ACCESS_ID` and
  `PROTO_NOTES_ACCESS_SECRET` in the server's environment.

Settings (the server's env): `PROTO_NOTES_URL` (the board's ws/wss URL), `PROTO_NOTES_NAME` (default `Claude`: what `@` addresses),
`PROTO_NOTES_BATCH_MS` (3000: edits within this window arrive as one event),
`PROTO_NOTES_BUILD_CMD` (what Claude runs after a change),
`PROTO_NOTES_UNADDRESSED` (`hold`, the default, keeps unaddressed notes as
context for the next addressed event; `send` wakes the session for every
change), `PROTO_NOTES_BUILD_FILE` (sandbox mode: announcing a build hands it
to the deployer instead of telling the board).

Tools: `list_notes`, `reply`, `comment`, `sticky`, `set_status`,
`announce_build`, `resolve`. The server's own instructions tell Claude the
routing rule and the change loop (status working → edit `src/` → build →
announce → reply with what changed → status done).

`channel/test/harness.mjs` drives the server as Claude Code would against
a local Worker (13 checks).

## 3. Sandboxed board Claude

What it can and cannot do:

- `isb.agent.yaml` mounts the app folder; read-only inside it are `worker/`
  (except `worker/public/`, where builds land), `channel/`, `agent/`,
  `live.env` and both specs. So it edits `src/` and builds, and cannot change
  the Worker's config, the channel, the deployer, or its own sandbox.
- Egress: Anthropic's API and `PROTO_DOMAIN`, nothing else. Dependencies
  come from `node_modules`, installed by the dev sandbox.
- Secrets: a Claude Code token (`claude setup-token`, valid a year) and the
  board's Access service token, in a mode-600 file inside the box. No
  Cloudflare credentials, no `op`, `gh`, `ssh` or host sockets.
- The login token brings the account's claude.ai connectors with it:
  `--strict-mcp-config` and `ENABLE_CLAUDEAI_MCP_SERVERS=false` (set by the
  box's profile) keep them out, and egress blocks them anyway.

Setup, on the host, from the app folder:

```sh
export AGENT_CLAUDE_DIR=…   # as in live.env; isb reads it for the mount
agent/up.sh       # creates the box; opens the npm registry only to install
                  # Claude Code and pnpm, then closes it
op run --env-file agent/secrets.env -- agent/seed-box.sh   # or any way of
                  # setting CLAUDE_CODE_OAUTH_TOKEN, PROTO_NOTES_ACCESS_ID/SECRET
```

`seed-box.sh` writes the Claude Code folder (`AGENT_CLAUDE_DIR`, mounted at
`/home/dev/.board-claude`: settings, folder trust, `mcp.json` for the board)
and, inside the box, the tokens plus a login-profile block. Secrets enter
over `isb exec -e`, never argv, the isb spec or incus config.

**Deployer**, on the host (it holds the Cloudflare login):

```sh
PROTO_NOTES_ACCESS_ID=… PROTO_NOTES_ACCESS_SECRET=… agent/deployer.py --approve
```

It watches `worker/public/build.json`, builds the Worker in the dev sandbox,
deploys with `cf deploy --prebuilt`, waits until the site serves the build,
then announces it on the board. The Worker imports the notes code under
`src/`, which the agent can edit, so a build could change the server too: the
deployer ships on its own only while the Worker bundle matches the one a
person approved (`--approve`, kept outside the app folder). Otherwise it
holds the build and pins a sticky on the board saying so; a person reads the
change and runs `--approve`.

**Start the board Claude:**

```sh
agent/run-board-agent.sh            # in this terminal
agent/run-board-agent.sh --lasso    # as a lasso agent, if lasso runs here
```

The lasso path treats the box as a herdr-core machine; lasso adds nothing
of its own to an agent on another machine (no browsers, gateway or plugins),
and answers the channel warning itself. Once per box:

```sh
hc machine add --via 'isb exec -i -u dev -l proto-agent -- sh -c' \
  --name proto-agent --temp --install
```

After `isb down` (or anything that recreates the box): run `up.sh` and
`seed-box.sh` again, and `hc machine rm proto-agent` then add it again (the
new box has a new herdr-core identity).

Measured: a comment to a live, deployed change takes about 30 s.
