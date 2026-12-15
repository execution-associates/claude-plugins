#!/usr/bin/env python3
"""Ships the sandboxed board agent's builds.

The agent can build but not deploy: it writes worker/public/{index.html,build.json}
and stops. This runs on the host, where `cf` is signed in. When build.json names
a new build it builds the Worker in the app's dev sandbox (isb.yaml), deploys
it, waits until the live site serves that build, then tells the board so open
pages offer a reload.

The Worker imports the notes code under src/, which the agent can edit, so a
build could change the server, not only the page. A build ships on its own
only when the Worker bundle is one a person approved; otherwise it is held
until someone runs this with --approve after reading the change, and a
sticky note on the board says so.

    deployer.py            watch and ship
    deployer.py --now      ship the build that is there already, then watch
    deployer.py --approve  accept the current Worker bundle, ship, then watch

Needs PROTO_NOTES_ACCESS_ID and PROTO_NOTES_ACCESS_SECRET (the board's Access
service token) in its environment, and live.env at the app's root.
"""
import hashlib, json, os, re, subprocess, sys, time, urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
BUILD_FILE = APP / "worker/public/build.json"
OUTPUT = APP / "worker/.cloudflare/output/v1/workers/default"
# The agent writes build.json, so its id is untrusted: only our own format passes.
BUILD_ID = re.compile(r"^\d{8}-\d{6}$")


def settings():
    env = {}
    for line in (APP / "live.env").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip()
    for k in ("BOARD_ID", "PROTO_DOMAIN", "PROTO_WORKER_NAME", "CLOUDFLARE_ACCOUNT_ID"):
        if not env.get(k):
            sys.exit(f"live.env: {k} is empty")
    return env


CFG = settings()
# Outside the app folder, so nothing in the sandbox can approve its own Worker.
STATE = Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local/state")) / "proto-board-deployer"
APPROVED = STATE / f"{CFG['PROTO_WORKER_NAME']}.sha256"


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def current():
    try:
        b = json.loads(BUILD_FILE.read_text()).get("build", "")
        return b if BUILD_ID.match(b) else None
    except (OSError, ValueError):
        return None


def run(argv, **kw):
    r = subprocess.run(argv, stdin=subprocess.DEVNULL, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        raise RuntimeError(f"{argv[0]} failed: {(r.stderr or r.stdout)[-400:]}")
    return r.stdout


def in_dev(script, **env):
    """Runs a shell line in the dev sandbox, passing env by name only."""
    names = [a for k in env for a in ("-e", k)]
    return run(["isb", "exec", *names, "dev", "--", "bash", "-lc",
                f"export PATH=$HOME/.local/share/mise/shims:$PATH; {script}"],
               cwd=APP, env=dict(os.environ, **env))


def access_headers():
    return {"CF-Access-Client-Id": os.environ["PROTO_NOTES_ACCESS_ID"],
            "CF-Access-Client-Secret": os.environ["PROTO_NOTES_ACCESS_SECRET"]}


def live_build():
    req = urllib.request.Request(f"https://{CFG['PROTO_DOMAIN']}/build.json", headers={
        **access_headers(), "Cache-Control": "no-cache",
        # Cloudflare's bot rules refuse Python's default user agent with a 403.
        "User-Agent": "proto-board-deployer/1"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r).get("build")


def tell_board(*messages):
    """Joins the board as "deployer" and sends these messages."""
    script = ("const ws=new WebSocket(process.env.U,{headers:{'CF-Access-Client-Id':process.env.I,'CF-Access-Client-Secret':process.env.S}});"
              "ws.onopen=()=>{ws.send(JSON.stringify({t:'hello',name:'deployer'}));for(const m of JSON.parse(process.env.M))ws.send(JSON.stringify(m));setTimeout(()=>process.exit(0),800)};"
              "ws.onerror=()=>process.exit(1)")
    in_dev('node -e "$N"', N=script, M=json.dumps(messages),
           U=f"wss://{CFG['PROTO_DOMAIN']}/api/board/{CFG['BOARD_ID']}",
           I=os.environ["PROTO_NOTES_ACCESS_ID"], S=os.environ["PROTO_NOTES_ACCESS_SECRET"])


# One sticky, always the same id, so a newer hold replaces it and a ship removes it.
HELD_NOTE = "deployer-held"


def held_sticky(build):
    now = int(time.time() * 1000)
    return {"t": "op", "op": {"k": "upsert", "note": {
        "id": HELD_NOTE, "kind": "sticky", "author": "deployer", "at": now, "updatedAt": now,
        "anchor": {"kind": "canvas", "x": 40, "y": 40}, "w": 300, "h": 130, "color": "#ffc2d1",
        "text": f"Build {build} is held: it changes the Worker's code, not only the page. "
                "A person reads the change and runs deployer.py --approve to ship it."}}}


def worker_digest():
    h = hashlib.sha256()
    for name in ("bundle/index.js", "worker.config.json"):
        h.update((OUTPUT / name).read_bytes())
    return h.hexdigest()


def deploy(build, approve=False):
    log("building", build)
    in_dev("cd worker && pnpm exec cf build", CLOUDFLARE_ACCOUNT_ID=CFG["CLOUDFLARE_ACCOUNT_ID"],
           PROTO_DOMAIN=CFG["PROTO_DOMAIN"], PROTO_WORKER_NAME=CFG["PROTO_WORKER_NAME"])
    digest = worker_digest()
    if approve:
        STATE.mkdir(parents=True, exist_ok=True)
        APPROVED.write_text(digest)
        log("approved Worker bundle", digest[:12])
    if not APPROVED.exists() or APPROVED.read_text().strip() != digest:
        tell_board(held_sticky(build))
        raise RuntimeError("the Worker bundle changed (src/prototype/notes or worker/): "
                           "read the change, then run deployer.py --approve")
    run(["cf", "deploy", "--prebuilt", "--message", f"board build {build}"], cwd=APP / "worker",
        env=dict(os.environ, CLOUDFLARE_ACCOUNT_ID=CFG["CLOUDFLARE_ACCOUNT_ID"]))
    for _ in range(30):
        if live_build() == build:
            break
        time.sleep(2)
    else:
        raise RuntimeError("deployed, but the site never served the new build")
    tell_board({"t": "build", "build": build}, {"t": "op", "op": {"k": "delete", "id": HELD_NOTE}})
    log("live and announced:", build)


def main():
    approve = "--approve" in sys.argv
    last = None if (approve or "--now" in sys.argv) else current()
    log("watching", BUILD_FILE, "| current:", current(), "| shipping it now" if last is None else "")
    while True:
        b = current()
        if b and b != last:
            time.sleep(2)  # let the build finish writing index.html
            try:
                deploy(b, approve)
            except Exception as e:
                log("HELD:" if "bundle changed" in str(e) else "FAILED:", e)
            last = b  # don't retry the same build in a loop
            approve = False
        time.sleep(3)


if __name__ == "__main__":
    sys.exit(main())
