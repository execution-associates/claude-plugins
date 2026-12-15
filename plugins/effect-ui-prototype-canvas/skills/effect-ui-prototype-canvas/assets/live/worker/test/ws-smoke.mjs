// Two clients on one board: ops, pin numbers, replies, presence, leave.
const url = process.argv[2] ?? "ws://127.0.0.1:8787/api/board/smoke-" + Date.now()
const open = (name) => new Promise((resolve) => {
  const ws = new WebSocket(url)
  const inbox = []
  ws.onmessage = (e) => inbox.push(JSON.parse(e.data))
  ws.onopen = () => { ws.send(JSON.stringify({ t: "hello", name })); resolve({ ws, inbox }) }
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const a = await open("Ada"), b = await open("Bo")
await wait(200)
const now = Date.now()
const comment = (id) => ({ id, kind: "comment", anchor: { kind: "screen", screenId: "inbox", x: 10, y: 20 }, n: 0, resolved: false, thread: [{ author: "Ada", text: "hi", at: now }], author: "Ada", at: now, updatedAt: now })
a.ws.send(JSON.stringify({ t: "op", op: { k: "upsert", note: comment("c1") } }))
b.ws.send(JSON.stringify({ t: "op", op: { k: "upsert", note: { ...comment("c2"), author: "Bo" } } }))
await wait(200)
a.ws.send(JSON.stringify({ t: "op", op: { k: "reply", id: "c1", entry: { author: "Ada", text: "r1", at: now } } }))
b.ws.send(JSON.stringify({ t: "op", op: { k: "reply", id: "c1", entry: { author: "Bo", text: "r2", at: now } } }))
b.ws.send(JSON.stringify({ t: "presence", x: 100, y: 200 }))
await wait(300)
const notesSeenByA = a.inbox.filter((m) => m.t === "note").map((m) => m.note)
const last = (id) => notesSeenByA.filter((n) => n.id === id).at(-1)
const checks = {
  welcome: a.inbox[0]?.t === "welcome" && b.inbox[0]?.t === "welcome",
  bSeesAdaAsPeer: b.inbox[0]?.peers?.length === 1,
  pinsDistinct: last("c1")?.n !== last("c2")?.n && last("c1")?.n > 0 && last("c2")?.n > 0,
  bothRepliesLanded: last("c1")?.thread.length === 3,
  presenceRelayed: a.inbox.some((m) => m.t === "peer" && m.peer.name === "Bo" && m.peer.x === 100),
}
b.ws.close()
await wait(300)
checks.leftSent = a.inbox.some((m) => m.t === "left")
// Reconnect: the board kept the notes.
const c = await open("Cy"); await wait(200)
checks.persisted = c.inbox[0]?.notes?.length === 2
a.ws.close(); c.ws.close()
console.log(JSON.stringify(checks, null, 1))
process.exit(Object.values(checks).every(Boolean) ? 0 : 1)
