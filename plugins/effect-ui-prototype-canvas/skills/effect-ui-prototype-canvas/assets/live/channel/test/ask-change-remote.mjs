// ask-change.mjs against a board behind Cloudflare Access (service token in I/S).
const [text, screen = "tasks", waitS = "480"] = process.argv.slice(2)
const ws = new WebSocket(process.env.U, { headers: { "CF-Access-Client-Id": process.env.I, "CF-Access-Client-Secret": process.env.S } })
const id = "probe-" + Date.now()
const t0 = Date.now()
const at = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`
let entries = 1, lastState = "", done = false, built = false
ws.onopen = () => {
  ws.send(JSON.stringify({ t: "hello", name: "Sam (test)" }))
  ws.send(JSON.stringify({ t: "op", op: { k: "upsert", note: { id, kind: "comment", anchor: { kind: "screen", screenId: screen, x: 40, y: 80 }, n: 0, resolved: false, thread: [{ author: "Sam (test)", text, at: t0 }], author: "Sam (test)", at: t0, updatedAt: t0 } } }))
  console.log(at(), "asked:", text)
}
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.t === "build") { built = true; console.log(at(), "BUILD live + announced:", m.build) }
  if (m.t === "note" && m.note.id === id) {
    for (const entry of m.note.thread.slice(entries)) console.log(at(), `reply ${entry.agent ? "✦" : ""}${entry.author}:`, entry.text)
    entries = m.note.thread.length
    const s = m.note.status
    const key = s ? `${s.state}|${s.text ?? ""}|${s.build ?? ""}` : ""
    if (key !== lastState) { lastState = key; if (s) console.log(at(), `status: ${s.state}${s.text ? " — " + s.text : ""}${s.build ? " (build " + s.build + ")" : ""}`) }
    if (s?.state === "done") done = true
  }
  if (done && built) setTimeout(() => process.exit(0), 1000)
}
ws.onerror = (e) => { console.log("socket error", e.message ?? ""); process.exit(1) }
setTimeout(() => { console.log(at(), "timed out", { done, built }); process.exit(1) }, Number(waitS) * 1000)
