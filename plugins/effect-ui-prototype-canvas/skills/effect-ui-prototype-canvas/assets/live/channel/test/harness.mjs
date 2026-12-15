// Drives the channel server like Claude Code would (stdio JSON-RPC) while a
// fake person posts on the board. Checks: handshake, capability, batching,
// addressed flag, reply tool lands on the board.
import { spawn } from "node:child_process"
const board = "chan-test-" + Date.now()
const url = `ws://127.0.0.1:8787/api/board/${board}`
const child = spawn("node", [new URL("../dist/proto-notes-channel.mjs", import.meta.url).pathname], {
  env: { ...process.env, PROTO_NOTES_URL: url, PROTO_NOTES_BATCH_MS: "1000" }, stdio: ["pipe", "pipe", "inherit"]
})
const out = []
let buf = ""
child.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { out.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1) } })
const rpc = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n")
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "harness", version: "0" } })
await wait(300)
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n")
rpc(2, "tools/list", {})
await wait(800)
// A person on the board.
const person = new WebSocket(url)
const seen = []
person.onmessage = (e) => seen.push(JSON.parse(e.data))
await new Promise((r) => (person.onopen = r))
person.send(JSON.stringify({ t: "hello", name: "Sam" }))
const t = Date.now()
const comment = (id, text) => ({ id, kind: "comment", anchor: { kind: "screen", screenId: "tasks", x: 300, y: 40, target: { selector: "button.icon-button", label: "button \"Add task\"" } }, n: 0, resolved: false, thread: [{ author: "Sam", text, at: t }], author: "Sam", at: t, updatedAt: t })
person.send(JSON.stringify({ t: "op", op: { k: "upsert", note: comment("c-plain", "the spacing feels tight") } }))
person.send(JSON.stringify({ t: "op", op: { k: "upsert", note: comment("c-ask", "@Claude can this be a floating button?") } }))
await wait(1800)
const notes = out.filter((m) => m.method === "notifications/claude/channel")
rpc(3, "tools/call", { name: "reply", arguments: { note_id: "c-ask", text: "On it." } })
rpc(4, "tools/call", { name: "set_status", arguments: { note_id: "c-ask", state: "working", text: "Moving it to a FAB" } })
rpc(5, "tools/call", { name: "announce_build", arguments: {} })
await wait(1200)
const init = out.find((m) => m.id === 1)?.result
const checks = {
  channelCapability: !!init?.capabilities?.experimental?.["claude/channel"],
  hasInstructions: (init?.instructions ?? "").includes("[addressed to you]"),
  tools: (out.find((m) => m.id === 2)?.result?.tools ?? []).map((x) => x.name).join(","),
  oneEventForTheAsk: notes.length === 1 && notes[0].params.meta.events === "1",
  plainHeldAsContext: /^Context[^\n]*\n  new comment ◉\d+ \(note_id=c-plain\)/.test(notes[0]?.params.content ?? ""),
  addressedFlag: notes[0]?.params.meta.addressed === "yes",
  onlyAskMarked: /\[addressed to you\] new comment ◉\d+ \(note_id=c-ask\)/.test(notes[0]?.params.content ?? "") && !/\[addressed to you\][^\n]*c-plain/.test(notes[0]?.params.content ?? ""),
  replyTool: out.find((m) => m.id === 3)?.result?.content?.[0]?.text,
  replyOnBoard: seen.some((m) => m.t === "note" && m.note.id === "c-ask" && m.note.thread.some((e) => e.author === "Claude" && e.agent === true && e.text === "On it.")),
  statusOnBoard: seen.some((m) => m.t === "note" && m.note.id === "c-ask" && m.note.status?.state === "working" && m.note.status.by === "Claude"),
  buildAnnounced: seen.some((m) => m.t === "build" && /^\d{8}-\d{6}$/.test(m.build)),
  agentPeer: (seen.find((m) => m.t === "welcome")?.peers ?? []).some((p) => p.agent === true && p.name === "Claude"),
  ownReplyNotEchoed: out.filter((m) => m.method === "notifications/claude/channel").length === 1
}
console.log(notes[0]?.params.content)
console.log(JSON.stringify(checks, null, 1))
person.close(); child.kill()
process.exit(Object.values(checks).every(Boolean) ? 0 : 1)
