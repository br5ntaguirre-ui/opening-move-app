// Pair two waiting players and carry their game, using only live presence:
// each page keeps publishing its own whole state, so late or dropped updates heal by themselves.
// State: { s: "seek"|"play", with, mv, ms, end }. Everything received is untrusted and is checked by the game.
const EMPTY = { bullet: null }

export function findMatch(room, onMatch) {
  let me = null, partner = null, since = 0, locked = false, stopped = false
  const read = p => (p.presence && typeof p.presence.bullet === "object" && p.presence.bullet) || null
  const say = () => room.presence({ bullet: { s: locked ? "play" : "seek", with: partner } }).catch(() => {})

  const look = () => {
    if (stopped) return
    const peers = room.peers()
    me = peers.find(p => p.sameTab)?.peer
    if (!me) return
    const free = peers.filter(p => p.kind === "viewer" && !p.sameTab && read(p) && !read(p).end)
    const wantsMe = free.find(p => read(p).with === me)
    if (locked) {
      const p = free.find(p => p.peer === partner)
      if (p && read(p).with === me && read(p).s === "play") return begin()
      if (Date.now() - since < 4000) return
      locked = false; partner = null                     // they paired with someone else
    }
    if (wantsMe) {
      if (partner !== wantsMe.peer || !locked) { partner = wantsMe.peer; locked = true; since = Date.now(); say() }
      if (read(wantsMe).s === "play") begin()
      return
    }
    const waiting = free.filter(p => read(p).s === "seek" && !read(p).with).map(p => p.peer).sort()
    const stale = Date.now() - since > 3000 || !waiting.includes(partner)
    if (waiting.length && stale) { partner = waiting[0]; since = Date.now(); say() }
    else if (!waiting.length && partner && Date.now() - since > 3000) { partner = null; say() }
  }
  const begin = () => {
    if (stopped) return
    halt()
    const mix = [...(me + partner)].reduce((n, c) => n + c.charCodeAt(0), 0) % 2
    onMatch(liveRival(room, me, partner, (me < partner) === !!mix ? "w" : "b"))
  }
  const halt = () => { stopped = true; off(); clearInterval(tick) }
  say()
  const off = room.onPeers(look, halt), tick = setInterval(look, 500)
  return () => { if (!stopped) { halt(); room.presence(EMPTY).catch(() => {}) } }
}

function liveRival(room, me, partner, side) {
  let h, state = { s: "play", with: partner, mv: "", ms: 60000 }, missing = 0, closed = false
  const say = () => room.presence({ bullet: state }).catch(() => {})
  const look = () => {
    if (closed || !h) return
    const p = room.peers().find(p => p.peer === partner), b = p?.presence?.bullet
    if (!b || typeof b !== "object" || b.with !== me) {
      missing ||= Date.now()
      if (Date.now() - missing > 6000) h.gone()
      return
    }
    missing = 0
    if (typeof b.mv === "string" && b.mv) h.move(b.mv.split(" "), b.ms)
    if (b.end === "resign") h.resign()
    else if (b.end === "flag") h.flag()
  }
  say()
  const off = room.onPeers(look, () => {}), tick = setInterval(look, 500)
  return {
    side, bot: false,
    ready(x) { h = x; look() },
    send(moves, ms) { state = { ...state, mv: moves.join(" "), ms: Math.round(ms) }; say() },
    end({ winner, why }) {
      if (winner !== side && /^You resigned/.test(why)) state = { ...state, end: "resign" }
      else state = { ...state, end: /^Your time|no way to mate/.test(why) ? "flag" : "done" }
      say()
    },
    close() {
      if (closed) return
      closed = true; off(); clearInterval(tick)
      room.presence(EMPTY).catch(() => {})
    },
  }
}
