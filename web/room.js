// Live duels: who is waiting, and what each player's game looks like, carried by free public MQTT servers.
// No account and no cost. The servers are shared test servers that anyone can read, so only a random id and chess moves go out.
// Every page repeats its whole state each second on every server it can reach, so a lost message or a dead server heals itself.
// match.js uses the few calls at the end of this file.
import mqtt from "./lib/mqtt.js"

// Two players meet if they share either one. On 2026-12-29 EMQX answered 10 of 10 tries and HiveMQ 4 of 10.
// test.mosquitto.org answered none, so it is not used. tools/phone/servers.mjs measures them again.
const SERVERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"]
const TOPIC = "opening-move/duel/1/"       // change the number if the messages ever change shape
const BEAT = 1000, QUIET = 5000, LINGER = 5000

const listeners = new Set(), fire = () => listeners.forEach(f => f())
const tabs = typeof BroadcastChannel === "function" ? new BroadcastChannel("opening-move-duel") : null
const sameDevice = new Set()               // other tabs in this browser: you can't duel yourself
let now = null                             // the current stay in the lobby or a game; each one gets a new random id
if (tabs) tabs.onmessage = e => { if (typeof e.data === "string" && !sameDevice.has(e.data)) { sameDevice.add(e.data); if (now) tabs.postMessage(now.id) } }

function enter() {
  const id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("")
  const others = new Map(), stay = { id, others, state: null, count: 0 }
  const topic = TOPIC + id
  const clients = SERVERS.map(url => {
    const c = mqtt.connect(url, { clientId: "om" + id, keepalive: 20, connectTimeout: 15000, reconnectPeriod: 2000, queueQoSZero: false, will: { topic, payload: "", qos: 0, retain: false } })
    c.on("connect", () => { c.subscribe(TOPIC + "+"); beat() })
    c.on("error", () => {})                // it keeps retrying by itself
    c.on("message", (t, payload) => {
      const from = t.slice(TOPIC.length)
      if (from === id || !/^[0-9a-f]{16}$/.test(from) || payload.length > 4000) return
      if (!payload.length) return          // left, or lost one server: the silence below decides
      let m; try { m = JSON.parse(payload.toString()) } catch { return }
      const old = others.get(from)
      if (!m || !Number.isSafeInteger(m.n) || (old && m.n <= old.n) || (!old && others.size >= 500)) return
      others.set(from, { n: m.n, bullet: m.bullet && typeof m.bullet === "object" ? m.bullet : null, at: Date.now() })
      fire()
    })
    return c
  })
  const beat = () => {
    if (!stay.state) return
    const text = JSON.stringify({ n: ++stay.count, bullet: stay.state })
    clients.forEach(c => c.connected && c.publish(topic, text))
  }
  const timer = setInterval(() => {
    beat()
    for (const [k, p] of others) if (Date.now() - p.at > QUIET) { others.delete(k); fire() }
  }, BEAT)
  tabs?.postMessage(id)
  return Object.assign(stay, {
    beat, online: () => clients.some(c => c.connected), servers: () => SERVERS.filter((_, i) => clients[i].connected).map(u => u.split(/[/:]+/)[1]),
    leave() {                              // after a finished game, keep telling the result for a moment, in case it got lost
      const close = () => { clearInterval(timer); clients.forEach(c => c.end(true)) }
      if (stay.state?.end) return setTimeout(close, LINGER)
      stay.state = { s: "gone", with: null, end: "left" }; beat()
      clearInterval(timer); setTimeout(close, 300)
    },
  })
}

export const room = {
  online: () => !!now?.online(),
  servers: () => now?.servers() || [],       // for tests: which servers this page is connected to
  peers: () => now ? [{ peer: now.id, presence: { bullet: now.state }, kind: "viewer", sameTab: true },
    ...[...now.others].filter(([k]) => !sameDevice.has(k)).map(([peer, p]) => ({ peer, presence: { bullet: p.bullet }, kind: "viewer", sameTab: false }))] : [],
  async presence({ bullet }) {
    if (!bullet) { const old = now; now = null; old?.leave(); return }
    now ||= enter()
    now.state = bullet; now.beat()
  },
  onPeers(f) { listeners.add(f); queueMicrotask(f); return () => listeners.delete(f) },
}
