// Opening Move: play chess before a distracting app opens.
// Chess itself comes from open source libraries (see THIRD_PARTY.md). This file is the system around it.
import { Chess } from "./lib/chess.js"
import { Chessboard, COLOR, INPUT_EVENT_TYPE } from "./lib/cm-chessboard/src/Chessboard.js"
import { Markers, MARKER_TYPE } from "./lib/cm-chessboard/src/extensions/markers/Markers.js"
import { PromotionDialog, PROMOTION_DIALOG_RESULT_TYPE } from "./lib/cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js"
import engine from "./lib/js-chess-engine.js"
import { findMatch } from "./match.js"
import { native, DOOR } from "./native.js"
import { linked, guide, passLink } from "./link.js"

// ---- rules you may want to change ------------------------------------------
const ACCURACY_NAME = "Sharpshooter"
const PUZZLES = 3, LIVES = 3
const SHOTS = 7, SHOT_SECONDS = 25
const BULLET_MS = 60_000
const MERCY_MINUTES = 60, MERCY_EVERY_DAYS = 7
const MAX_TICKETS = 5
const RANGES = [
  { name: "Under 1000", about: "Short mates and hanging pieces", piece: "wp", bot: 1, wild: 60 },
  { name: "1000 to 1400", about: "Forks, pins and short mates", piece: "wn", bot: 2, wild: 40 },
  { name: "1400 to 1800", about: "Two and three move tactics", piece: "wb", bot: 2, wild: 0 },
  { name: "1800 to 2200", about: "Quiet moves start to matter", piece: "wr", bot: 3, wild: 0 },
  { name: "2200 and up", about: "Long lines, few hints", piece: "wq", bot: 3, wild: 0 },
]
const GAMES = {
  puzzles: { name: "Three puzzles", about: `Solve ${PUZZLES}, with ${LIVES} lives on each`, piece: "wn" },
  accuracy: { name: ACCURACY_NAME, about: "The more accurate your move, the more points", piece: "wb" },
  bullet: { name: "Bullet duel", about: "One minute each. The winner gets in", piece: "wr" },
}
const APPS = [
  ["instagram", "Instagram", "#c42d72", "https://www.instagram.com/"],
  ["youtube", "YouTube", "#d3180c", "https://www.youtube.com/"],
  ["tiktok", "TikTok", "#101014", "https://www.tiktok.com/"],
  ["x", "X", "#34343a", "https://x.com/"],
  ["snapchat", "Snapchat", "#8a7a00", "https://www.snapchat.com/"],
  ["reddit", "Reddit", "#c93a00", "https://www.reddit.com/"],
  ["facebook", "Facebook", "#1a5fc4", "https://www.facebook.com/"],
  ["twitch", "Twitch", "#6f3bc4", "https://www.twitch.tv/"],
].map(([id, name, color, url]) => ({ id, name, color, url }))

// ---- saved state -------------------------------------------------------------
const KEY = "opening-move-v1"
const fresh = () => ({
  ready: false, step: 0, picked: ["instagram", "youtube", "tiktok"], custom: [], range: 1, game: "ask",
  minutes: 15, target: 500, tickets: 1, mercyAt: 0, mercyUntil: 0, open: {}, seen: [],
  handed: false, played: 0, walked: 0, broken: 0, wired: false,   // wired: Shortcuts has opened the door at least once; handed: the iPhone holds the current pass
})
let S = fresh()
const load = () => { try { S = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || "{}") } } catch {} }
load()
// Shortcuts can open a new Safari tab at every knock. All tabs share one record, so an old tab must not write back stale tickets.
addEventListener("storage", e => { if (e.key === KEY) load() })
addEventListener("visibilitychange", () => { if (!document.hidden) { load(); if (S.ready && document.getElementById("settings")) home("none") } })
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)) } catch {} }

// ---- small helpers -------------------------------------------------------------
const view = document.getElementById("view")
const $ = q => view.querySelector(q)
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const wait = ms => new Promise(r => setTimeout(r, ms))
const piece = (id, attrs = "") => `<svg viewBox="0 0 40 40" aria-hidden="true" ${attrs}><use href="#${id}"/></svg>`
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` }
const apps = () => [...APPS, ...S.custom]
// The app someone tapped, from the name Shortcuts passes along. An app that isn't on the list still gets through by name.
const named = name => apps().find(a => a.name.toLowerCase() === name.toLowerCase()) || { id: "n-" + name.toLowerCase(), name, color: "#4b4bb0", url: "" }
// Its icon under a checkered lid. The squares close it at the door and flip away on a win.
const tile = (a, state) => `<div class="tile ${state}"><b style="background:${esc(a.color)}">${esc(a.name[0].toUpperCase())}</b>${Array.from({ length: 16 }, (_, i) => `<i style="--n:${(i % 4) + (i >> 2)}"></i>`).join("")}</div>`
const CONFETTI = `<div class="confetti">${Array.from({ length: 22 }, (_, i) => `<i style="--x:${Math.round(Math.cos(i * 2.4) * (70 + i * 5))}px;--y:${Math.round(Math.sin(i * 2.4) * (60 + i * 4) - 50)}px;--r:${i * 67}deg;--n:${i % 5}"></i>`).join("")}</div>`
const inline = a => a.id === DOOR.id ? "your app" : a.name   // for the middle of a sentence
const blocked = () => apps().filter(a => S.picked.includes(a.id))
const openLeft = id => Math.max(S.open[id] || 0, S.mercyUntil) - Date.now()
const mercyReadyIn = () => S.mercyAt ? S.mercyAt + MERCY_EVERY_DAYS * 864e5 - Date.now() : 0
const icon = (a, cls = "", extra = "", note = "") =>
  `<button class="app ${cls}" data-app="${esc(a.id)}" ${extra}><b style="background:${esc(a.color)}">${esc(a.name[0].toUpperCase())}</b><span>${esc(a.name)}</span>${note}</button>`

let cleanups = [], turn = 0            // turn changes with every screen, so late timers can tell they are stale
const phone = document.getElementById("phone")
const calm = matchMedia("(prefers-reduced-motion:reduce)")
// How the old screen leaves and the new one arrives. "none" is for redrawing the same screen.
const MOVES = {
  fwd: ["translateX(-24%)", "translateX(56%)"],
  back: ["translateX(56%)", "translateX(-24%)"],
  up: ["scale(.93)", "translateY(34%)"],
  down: ["translateY(34%)", "scale(.93)"],
}
function show(html, cls = "", move = "fwd") {
  cleanups.splice(0).forEach(f => f())
  turn++
  phone.querySelectorAll(".ghost").forEach(g => g.remove())
  const go = !calm.matches && !document.hidden && view.childElementCount && MOVES[move]
  if (go) {                            // a lifeless copy of the old screen slides away behind the new one
    const ghost = view.cloneNode(true), top = view.scrollTop
    ghost.removeAttribute("id"); ghost.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"))
    ghost.classList.add("ghost"); ghost.inert = true; ghost.ariaHidden = "true"
    phone.append(ghost); ghost.scrollTop = top
    ghost.animate([{ transform: "none", opacity: 1 }, { transform: go[0], opacity: 0 }], { duration: 260, easing: "cubic-bezier(.4,0,.9,.6)", fill: "forwards" })
    setTimeout(() => ghost.remove(), 270)
  }
  view.className = `${cls} ${move === "none" ? "" : "enter"}`
  // Safari colours the area around its bars from the page, so the page follows the screen.
  const back = { shield: "#5b3519", lose: "#a62c1b" }[cls] || "#ead8b7"
  document.documentElement.style.setProperty("--back", back)
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", back)
  phone.dataset.tone = cls
  view.innerHTML = html
  view.scrollTop = 0
  if (go) view.animate([{ transform: go[1], opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.16,1,.3,1)" })
  return turn
}
const every = (ms, f) => { const t = setInterval(f, ms), stop = () => clearInterval(t); cleanups.push(stop); f(); return stop }
const on = (q, f) => view.querySelectorAll(q).forEach(el => el.addEventListener("click", () => f(el)))

// ---- data ------------------------------------------------------------------------
let puzzles = [], positions = []
const get = async (url, kind = "json") => { const r = await fetch(url); if (!r.ok) throw Error(url); return r[kind]() }

function deal(pool, count) {           // fresh ones first; start over once the range is used up
  const mine = pool.filter(p => p[1] === S.range)
  let left = mine.filter(p => !S.seen.includes(p[0]))
  if (left.length < count) { const ids = new Set(mine.map(p => p[0])); S.seen = S.seen.filter(id => !ids.has(id)); left = mine }
  const out = [...left].sort(() => Math.random() - .5).slice(0, count)
  S.seen.push(...out.map(p => p[0])); save()
  return out
}

// ---- board -------------------------------------------------------------------------
function makeBoard(fen, side) {
  const el = $(".field")
  const board = new Chessboard(el, {
    position: fen, orientation: side, assetsUrl: "./lib/cm-chessboard/assets/",
    style: { cssClass: "om", showCoordinates: true, animationDuration: 180 },
    extensions: [{ class: Markers, props: { autoMarkers: null } }, { class: PromotionDialog }],
  })
  cleanups.push(() => board.destroy())
  const squares = (type, uci) => { if (uci) [uci.slice(0, 2), uci.slice(2, 4)].forEach(s => board.addMarker(type, s)) }
  return {
    board, squares,
    clear: () => board.removeMarkers(),
    // Let the player move. onMove(uci) answers whether the move stands.
    ask(chess, onMove, autoQueen = false) {
      board.disableMoveInput()
      board.enableMoveInput(e => {
        if (e.type === INPUT_EVENT_TYPE.moveInputStarted) {
          const moves = chess.moves({ square: e.squareFrom, verbose: true })
          board.removeLegalMovesMarkers()
          board.addLegalMovesMarkers(moves)
          return moves.length > 0
        }
        if (e.type === INPUT_EVENT_TYPE.validateMoveInput) {
          const m = chess.moves({ square: e.squareFrom, verbose: true }).filter(m => m.to === e.squareTo)
          if (!m.length) return false
          board.removeLegalMovesMarkers()
          const play = uci => { if (!onMove(uci)) board.setPosition(chess.fen(), true) }
          if (m[0].promotion && !autoQueen) {
            board.showPromotionDialog(e.squareTo, chess.turn(), r => {
              if (r.type === PROMOTION_DIALOG_RESULT_TYPE.pieceSelected) play(e.squareFrom + e.squareTo + r.piece[1])
              else board.setPosition(chess.fen(), true)
            })
          } else setTimeout(play, 0, e.squareFrom + e.squareTo + (m[0].promotion ? "q" : ""))
          return true
        }
        if (e.type === INPUT_EVENT_TYPE.moveInputCanceled) board.removeLegalMovesMarkers()
      }, side)
    },
    stop: () => board.disableMoveInput(),
    async play(chess, uci) {           // make a move on the rules board and show it
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      board.removeMarkers()
      squares(MARKER_TYPE.square, uci)
      await board.setPosition(chess.fen(), true)
    },
  }
}

// ---- setup ---------------------------------------------------------------------------
const steps = [
  { title: "Which apps should cost you a game?", body: appPicker, ok: () => native ? native.status.count > 0 : S.picked.length > 0, next: "Next" },
  { title: "How strong are you?", body: () => `<p class="soft">Puzzles come from this range, by Lichess puzzle rating.</p>${rangePicker()}`, next: "Next" },
  { title: "What opens the door?", body: gamePicker, next: "Next" },
  { title: "Two ways out, for bad days", body: passIntro, next: "Start blocking" },
]
function setup(move) {
  const step = steps[S.step] || steps[0]
  show(`<div class="steps" aria-label="Step ${S.step + 1} of 4">${steps.map((_, i) => `<i class="${i <= S.step ? "on" : ""}"></i>`).join("")}</div>
    <h1>${step.title}</h1><div class="gap" id="form">${step.body()}</div>
    <div class="push stack" style="padding-top:18px"><button class="go" id="next">${step.next}</button>
    ${S.step ? `<button class="plain" id="back">Back</button>` : ""}</div>`, "setup", move)
  wirePickers(() => setup("none"))
  const next = $("#next")
  next.disabled = step.ok ? !step.ok() : false
  on("#next", () => {
    if (S.step === steps.length - 1) { S.ready = true; S.step = 0; save(); invited ? arrive() : linked ? connect() : home() }
    else { S.step++; save(); setup() }
  })
  on("#back", () => { S.step--; save(); setup("back") })
}
function appPicker() {
  if (native) {
    const n = native.status.count
    return `<p>Apple shows you the list and keeps your choices private, even from us.</p>
      <button class="gap" id="pick">${n ? `Change the list<small>${n} ${n === 1 ? "choice" : "choices"} blocked</small>` : "Choose apps to block"}</button><p class="fine gap" id="trouble" role="status"></p>`
  }
  return `<div class="apps">${apps().map(a => icon(a, "pick", `aria-pressed="${S.picked.includes(a.id)}"`)).join("")}</div>
    <form class="add"><input id="custom" maxlength="24" placeholder="Add another app" aria-label="Name of another app" autocomplete="off"><button>Add</button></form>`
}
const choice = (key, value, now, inner) => `<button data-set="${key}" data-value="${value}" aria-pressed="${String(value) === String(now)}">${inner}</button>`
function rangePicker() {
  return `<div class="opts gap">${RANGES.map((r, i) => choice("range", i, S.range, `${piece(r.piece)}<span>${r.name}<small>${r.about}</small></span>`)).join("")}</div>`
}
function gamePicker() {
  const all = { ...GAMES, ask: { name: "Let me choose each time", about: "Pick a game at the door", piece: "wk" } }
  return `<div class="opts">${Object.entries(all).map(([k, g]) => choice("game", k, S.game, `${piece(g.piece)}<span>${g.name}<small>${g.about}</small></span>`)).join("")}</div>
    <fieldset><legend>A win opens ${linked ? "your apps" : "the app"} for</legend><div class="row">${[5, 10, 15, 30].map(m => choice("minutes", m, S.minutes, `${m} min`)).join("")}</div></fieldset>
    <fieldset><legend>${ACCURACY_NAME} points to pass, out of ${SHOTS * 100}</legend><div class="row">${[400, 500, 600].map(m => choice("target", m, S.target, m)).join("")}</div></fieldset>`
}
function passIntro() {
  return `<div class="stack"><div class="pass" data-kind="mercy"><b class="big">Mercy pass</b>Opens everything for an hour. You get one every ${MERCY_EVERY_DAYS} days, and you hold the button to use it.</div>
    <div class="pass"><b class="big">Tickets</b>Each one opens ${linked ? "your apps" : "one app"} for ${S.minutes} minutes without a game. Earn one by winning cleanly: no lives lost, ${MAX_CLEAN} points, or a duel won. You can hold ${MAX_TICKETS}.</div>
    <p>You start with one ticket and one mercy pass.</p></div>`
}
const MAX_CLEAN = 600
function wirePickers(redraw) {
  on("[data-set]", el => {
    const { set, value } = el.dataset
    S[set] = isNaN(value) ? value : +value; save()
    view.querySelectorAll(`[data-set="${set}"]`).forEach(b => b.setAttribute("aria-pressed", b === el))
  })
  on(".pick", el => {
    const id = el.dataset.app, had = S.picked.includes(id)
    S.picked = had ? S.picked.filter(x => x !== id) : [...S.picked, id]; save()
    el.setAttribute("aria-pressed", !had)
    if ($("#next")) $("#next").disabled = !S.picked.length
  })
  on("#pick", async () => {
    try { await native.ask("pick"); redraw() }
    catch (e) { $("#trouble").textContent = `iOS said no: ${e.message}` }
  })
  $(".add")?.addEventListener("submit", e => {
    e.preventDefault()
    const name = $("#custom").value.trim()
    if (!name) return
    const have = apps().find(a => a.name.toLowerCase() === name.toLowerCase())
    const id = have?.id || "c" + Date.now()
    if (!have) S.custom.push({ id, name, color: ["#0b6e6e", "#7a3f12", "#4b4bb0", "#2f6b2f"][S.custom.length % 4], url: "" })
    if (!S.picked.includes(id)) S.picked.push(id)
    save(); redraw()
  })
}

// ---- the free link to the iPhone ---
function connect() {
  show(`<div class="bar"><h2>Connect your iPhone</h2><button id="done">Done</button></div>${guide()}`)
  on("#done", home)
  on("[data-copy]", async el => {
    const note = el.querySelector("small")
    try { await navigator.clipboard.writeText(el.dataset.copy); note.textContent = "Copied" }
    catch { note.textContent = "Press and hold to copy"; el.style.userSelect = el.style.webkitUserSelect = "text" }
  })
}

// ---- home -----------------------------------------------------------------------------
function home(move) {
  if (!MOVES[move] && move !== "none") move = "back"
  const mercyIn = mercyReadyIn()
  const link = `<button class="gap ${S.wired ? "" : "go"}" id="connect">${S.wired ? "iPhone setup steps" : "Connect your iPhone<small>so your real apps lead here</small>"}</button>`
  show(`<div class="bar"><h2>Opening Move</h2><button id="settings">Settings</button></div>
    <div class="scene gap" aria-hidden="true">${piece("bk", `style="left:4%;width:128px"`)}${piece("wn", `style="left:35%;width:150px;bottom:-6px"`)}${piece("wr", `style="right:-4%;width:136px"`)}</div>
    <h1 class="gap">${native ? "Your apps are guarded" : "Tap an app to try getting in"}</h1>
    ${native ? `<p class="gap" id="guard"></p>` : `<div class="apps gap" id="grid"></div>`}
    ${linked && !S.wired ? link : ""}
    <div class="passes gap"><div class="pass" data-kind="mercy"><b class="big">${mercyIn > 0 ? Math.ceil(mercyIn / 864e5) + "d" : "1"}</b>${mercyIn > 0 ? "until your next mercy pass" : "mercy pass ready"}</div>
      <div class="pass"><b class="big">${S.tickets}</b>${S.tickets === 1 ? "ticket" : "tickets"} of ${MAX_TICKETS}</div></div>
    <p class="tally gap"><span><b>${S.walked}</b> walked away</span><span><b>${S.played}</b> games won</span><span><b>${S.broken}</b> duels ignored</span></p>
    ${linked && S.wired ? link : ""}
    ${native || linked ? "" : `<p class="fine soft gap push">This is a preview. It plays the whole routine, but it does not block the real apps on your phone yet.</p>`}`, "", move)
  let last
  every(1000, () => {
    if (native) {
      const left = openLeft(DOOR.id), n = native.status.count
      $("#guard").textContent = left > 0 ? `Open for another ${mmss(left)}.` : n ? `${n} ${n === 1 ? "choice is" : "choices are"} blocked. Open one and tap "Play to open" to start a game.` : "Nothing is blocked. Choose apps in Settings."
      return
    }
    const html = blocked().map(a => {
      const left = openLeft(a.id)
      return icon(a, left > 0 ? "open" : "shut", "", `<em>${left > 0 ? mmss(left) + " left" : "blocked"}</em>`)
    }).join("")
    if (html === last) return
    last = html
    $("#grid").innerHTML = html || `<p style="grid-column:1/-1">No apps are blocked. Add some in Settings.</p>`
    on("#grid .app", el => { const a = apps().find(a => a.id === el.dataset.app); openLeft(a.id) > 0 ? opened(a, "still") : shield(a) })
  })
  on("#settings", settings)
  on("#connect", connect)
}

function settings(move) {
  show(`<div class="bar"><h2>Settings</h2><button id="done">Done</button></div>
    <fieldset><legend>Blocked apps</legend>${appPicker()}</fieldset>
    <fieldset><legend>Your Elo range</legend>${rangePicker()}</fieldset>
    <fieldset><legend>Your game</legend>${gamePicker()}</fieldset>
    <fieldset><legend>Start over</legend><div id="wipe"><button id="reset">Reset setup, tickets and history</button></div></fieldset>
    ${window.host ? `<div class="gap">${window.host.invite("Invite someone to play")}</div>` : ""}
    <p class="fine soft gap">Puzzles: Lichess open database (CC0). Rules: chess.js (BSD). Board: cm-chessboard (MIT). Bot: js-chess-engine (MIT). Live duels: MQTT.js (MIT). Pieces: Cburnett and Rfc1394, adapted by shaack, CC BY-SA 3.0.</p>`, "", move === "none" ? move : "fwd")
  wirePickers(() => settings("none"))
  on("#done", home)
  on("#reset", () => {
    $("#wipe").innerHTML = `<div class="row"><button class="go" id="yes">Yes, reset</button><button id="no">Keep it</button></div>`
    on("#yes", () => { S = fresh(); save(); setup() }); on("#no", () => settings("none"))
  })
}

// ---- the door ---------------------------------------------------------------------------
function shield(app) {
  const mercy = mercyReadyIn() <= 0
  show(`<div class="gate" aria-hidden="true">${piece("wr", `class="guard"`)}${tile(app, "closing")}</div>
    <h1>${esc(app.name)} is closed</h1><p class="soft" style="margin-top:8px">${S.game === "ask" ? "Pick a game to open it." : `${GAMES[S.game].about}.`} A win opens it for ${S.minutes} minutes.</p>
    <div class="stack gap">${S.game === "ask"
      ? Object.entries(GAMES).map(([k, g]) => `<button class="go" data-game="${k}">${g.name}</button>`).join("")
      : `<button class="go" data-game="${S.game}">Play ${GAMES[S.game].name.toLowerCase()}</button>`}
      <div class="row"><button id="ticket" ${S.tickets ? "" : "disabled"}>Use a ticket<small>${S.tickets} left</small></button>
      <button id="mercy" class="hold" ${mercy ? "" : "disabled"}><i></i><span>${mercy ? "Hold for mercy" : "Mercy used"}<small>${mercy ? "all apps, 1 hour" : `back in ${Math.ceil(mercyReadyIn() / 864e5)} days`}</small></span></button></div>
      <button class="plain" id="leave">Never mind, stay out</button></div>`, "shield", "up")
  on("[data-game]", el => start(el.dataset.game, app))
  on("#ticket", async () => { if (await grant(app)) { S.tickets--; save(); opened(app, "ticket") } })
  on("#leave", () => stayOut(app))
  const hold = $("#mercy"); let timer
  const release = () => { clearTimeout(timer); hold.classList.remove("on") }
  const press = e => {
    if (hold.disabled) return
    release(); hold.classList.add("on")
    timer = setTimeout(async () => { if (!await tell("mercy", MERCY_MINUTES)) return; S.mercyAt = Date.now(); S.mercyUntil = Date.now() + MERCY_MINUTES * 6e4; save(); if (e.type === "pointerdown") muteRelease(); opened(app, "mercy") }, 1500)
  }
  hold.addEventListener("pointerdown", press)
  ;["pointerup", "pointerleave", "pointercancel"].forEach(t => hold.addEventListener(t, release))
  hold.addEventListener("contextmenu", e => e.preventDefault())
  hold.addEventListener("keydown", e => { if (!e.repeat && (e.key === " " || e.key === "Enter")) press() })
  hold.addEventListener("keyup", release)
  cleanups.push(release)
}
// The finger is still down when mercy opens the next screen. Lifting it must not press whatever appeared underneath.
function muteRelease() {
  const mute = e => { e.preventDefault(); e.stopPropagation() }, done = () => removeEventListener("click", mute, true)
  addEventListener("click", mute, true)
  ;["pointerup", "pointercancel"].forEach(t => addEventListener(t, () => setTimeout(done, 400), { once: true }))
  setTimeout(done, 5000)
}
const start = (game, app) => ({ puzzles: playPuzzles, accuracy: playAccuracy, bullet: bulletLobby })[game](app)
function stayOut(app) { S.walked++; save(); native?.ask("forget").catch(() => {}); bye(app) }
// The good ending: they decided against it.
function bye(app) {
  show(`<div class="gate" aria-hidden="true">${piece("wk", `class="drop"`)}${tile(app, "closing")}</div><h1>Good move</h1>
    <p class="gap">${esc(app.id === DOOR.id ? "Your app" : app.name)} stays closed. You have walked away ${S.walked === 1 ? "once" : `${S.walked} times`} so far.</p>
    <div class="stack gap"><button class="go" id="home">Done</button></div>`, "win", "down")
  on("#home", home)
}
// Ask the iPhone app to do it. In the browser preview there is nothing to ask, so it always works.
async function tell(what, minutes) {
  if (!native) return true
  try { await native.ask(what, minutes); return true }
  catch (e) {
    show(`<h1>iOS didn't let us open it</h1><p class="gap">${esc(e.message)}</p><button class="gap" id="home">Back</button>`, "loading")
    on("#home", home)
    return false
  }
}
async function grant(app) {
  if (!await tell("open", S.minutes)) return false
  const until = Date.now() + S.minutes * 6e4
  // The iPhone keeps a single pass, so with the free link one win opens every blocked app.
  for (const id of linked ? [app.id, DOOR.id, ...S.picked] : [app.id]) S.open[id] = until
  S.handed = false; save()
  return true
}

// The door opened. Two choices: carry on to the app they came for, or leave it closed after all.
function opened(app, how, line = "") {
  if (linked && app.id === DOOR.id) return which(a => opened(a, how, line))
  const key = linked ? DOOR.id : app.id, until = Date.now() + openLeft(key), name = esc(inline(app))
  const title = { mercy: "Everything is open", still: `${esc(app.name)} is still open` }[how] || `Still want ${name}?`
  // With the free link, this one tap hands the pass to the iPhone and opens the app.
  const go = linked ? `<a class="link go" id="on" href="${esc(passLink(until, app.url))}">Continue to ${name}</a>`
    : app.url ? `<a class="link go" id="on" href="${esc(app.url)}" target="_blank" rel="noopener">Continue to ${name}</a>` : `<button class="go" id="home">Done</button>`
  const shut = `Close ${name}`
  show(`<div class="gate" aria-hidden="true">${piece("wq", `class="drop"`)}${tile(app, "opening")}${how === "still" ? "" : CONFETTI}</div><h1>${title}</h1>
    ${line ? `<p class="gap">${line}</p>` : ""}<p class="big gap" id="left"></p>
    <div class="stack gap">${go}
    ${linked && S.handed ? `<a class="link" id="shut" href="${passLink(Date.UTC(2020, 0, 2))}">${shut}</a>` : `<button id="shut">${shut}</button>`}</div>
    ${linked && !app.url ? `<p class="fine soft gap">Then open ${name} again.</p>` : ""}`, "win", "up")
  every(500, () => { const left = openLeft(key); if (left <= 0) return shield(app); $("#left").textContent = mmss(left) + " left" })
  on("#on", () => { S.handed = true; save() })
  on("#home", home)
  on("#shut", () => {
    if (native) native.ask("close").catch(() => {})
    if (native || linked) S.open = {}; else S.open[app.id] = 0
    S.mercyUntil = 0; S.handed = false; S.walked++; save(); bye(app)
  })
}
// Only when Shortcuts didn't say which app it was: steps made before the page asked for a name, or an iPhone older than iOS 18.2.
function which(then) {
  const list = blocked()
  if (list.length < 2) return then(list[0] || { ...DOOR, id: "n-app" })
  show(`<h1>Which app were you opening?</h1><div class="apps gap" id="grid">${list.map(a => icon(a)).join("")}</div>
    <button class="gap" id="connect">Stop asking me this<small>one more step in Shortcuts</small></button>`, "", "up")
  on("#grid .app", el => then(apps().find(a => a.id === el.dataset.app)))
  on("#connect", connect)
}
async function win(app, clean, line) {
  if (!await grant(app)) return
  const earned = clean && S.tickets < MAX_TICKETS
  if (earned) S.tickets++
  S.played++; save()
  opened(app, "won", line + (earned ? " You earned a ticket." : ""))
}
function lost(app, game, title, line, extra = "") {
  show(`<div class="gate" aria-hidden="true">${piece("bk", `class="topple"`)}</div>
    <h1>${esc(title)}</h1><p style="margin-top:8px">${line}</p>
    <div class="stack gap"><button id="again">Try again</button><button id="leave">Stay out of ${esc(inline(app))}</button>${extra}</div>`, "lose", "up")
  on("#again", () => start(game, app))
  on("#leave", () => stayOut(app))
}

// ---- three puzzles, three lives each --------------------------------------------------------
const HEART = `<path d="M14 24.5C5 17.8 2.5 13.6 2.5 9.6 2.5 6 5.2 3.5 8.4 3.5c2.300 0 4.300 1.200 5.600 3.300 1.300-2.100 3.300-3.300 5.600-3.300 3.200 0 5.900 2.500 5.900 6.100 0 4-2.500 8.200-11.500 14.900z"/>`
async function playPuzzles(app) {
  const set = deal(puzzles, PUZZLES)
  let mistakes = 0
  for (let n = 0; n < set.length; n++) {
    const [, , rating, fen, line] = set[n]
    const moves = line.split(" "), chess = new Chess(fen), side = chess.turn() === "w" ? COLOR.black : COLOR.white
    const me = side === "w" ? "White" : "Black"
    const now = show(`<div class="bar"><h2>Puzzle ${n + 1} of ${set.length}</h2><button id="quit">Give up</button></div>
      <div class="hud"><div class="dots">${set.map((_, i) => `<i class="${i < n ? "done" : i === n ? "now" : ""}"></i>`).join("")}</div><div class="lives" role="img"></div></div>
      <div class="field"></div><div class="say" aria-live="polite"></div>`, "play")
    const say = (a, b = "") => { $(".say").innerHTML = `<b>${a}</b>${b}` }
    let lives = LIVES
    const hearts = hit => { const el = $(".lives"); el.ariaLabel = `${lives} lives left`; el.innerHTML = [0, 1, 2].map(i => `<svg viewBox="0 0 28 28" class="${i < lives ? "" : "gone"} ${hit && i === lives ? "hit" : ""}">${HEART}</svg>`).join("") }
    hearts(); say("Watch their move")
    const b = makeBoard(fen, side)
    on("#quit", () => lost(app, "puzzles", "You gave up", "No harm done. The app stays closed."))
    await wait(700); if (turn !== now) return
    await b.play(chess, moves[0]); if (turn !== now) return
    say(`${me} to play`, `Find the best move. Rated ${rating}.`)

    const solved = await new Promise(done => {
      let at = 1
      const ask = () => b.ask(chess, uci => {
        const test = new Chess(chess.fen())
        test.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
        if (uci === moves[at] || test.isCheckmate()) {     // like Lichess, any checkmate counts
          b.stop(); at++
          b.play(chess, uci).then(async () => {
            if (at >= moves.length || chess.isGameOver()) return done(true)
            say("Good. Keep going")
            await wait(300); if (turn !== now) return
            await b.play(chess, moves[at++]); if (turn === now) ask()
          })
          return true
        }
        lives--; mistakes++; hearts(true)
        b.clear(); b.board.addMarker(MARKER_TYPE.frameDanger, uci.slice(2, 4))
        if (!lives) { b.stop(); b.board.setPosition(chess.fen(), true); done(false) }
        else say("Not that one", lives === 1 ? "One life left on this puzzle." : `${lives} lives left on this puzzle.`)
        return false
      })
      ask()
      b.answer = async () => { while (at < moves.length) { await b.play(chess, moves[at++]); await wait(750); if (turn !== now) return } }
    })
    if (turn !== now) return
    if (!solved) {
      say("Out of lives", "Here is the answer.")
      await wait(900); if (turn !== now) return
      await b.answer(); if (turn !== now) return
      return lost(app, "puzzles", "Out of lives", `You solved ${n} of ${set.length}. ${esc(app.name)} stays closed. A new try deals new puzzles.`)
    }
    say("Solved"); await wait(700); if (turn !== now) return
  }
  win(app, mistakes === 0, mistakes ? `Three solved, ${mistakes} ${mistakes === 1 ? "life" : "lives"} lost.` : "Three solved without losing a life.")
}

// ---- accuracy mode ------------------------------------------------------------------------------
const verdict = p => p === 100 ? "Bullseye" : p >= 90 ? "Excellent" : p >= 70 ? "Good" : p >= 40 ? "Shaky" : p > 0 ? "Way off" : "Miss"
async function playAccuracy(app) {
  const set = deal(positions, SHOTS), target = S.target
  let score = 0
  for (let n = 0; n < set.length; n++) {
    const [, , , fen, table] = set[n]
    const points = Object.fromEntries(table.split(" ").map(x => x.split(":")).map(([m, p]) => [m, +p]))
    const best = table.split(":")[0], chess = new Chess(fen), side = chess.turn()
    const now = show(`<div class="bar"><h2>${ACCURACY_NAME}, ${n + 1} of ${set.length}</h2><button id="quit">Give up</button></div>
      <div class="hud" style="display:block"><div style="display:flex;justify-content:space-between;align-items:baseline"><b class="big score">${score}</b><span>${target} to pass</span></div><div class="meter"><i style="width:${Math.min(100, score / target * 100)}%"></i></div></div>
      <div class="fuse"><i></i></div><div class="field"></div><div class="say" aria-live="polite"><b>${side === "w" ? "White" : "Black"} to play</b>Up to 100 points for the best move.</div>`, "play")
    const b = makeBoard(fen, side), ends = Date.now() + SHOT_SECONDS * 1000
    on("#quit", () => lost(app, "accuracy", "You gave up", "No harm done. The app stays closed."))
    let stopClock
    const uci = await new Promise(done => {
      b.ask(chess, u => { done(u); return true })
      stopClock = every(100, () => { const left = (ends - Date.now()) / (SHOT_SECONDS * 1000); $(".fuse i").style.transform = `scaleX(${Math.max(0, left)})`; if (left <= 0) done(null) })
      cleanups.push(() => done(null))
    })
    if (turn !== now) return
    stopClock(); b.stop()
    const got = uci ? points[uci] ?? 0 : 0, san = m => new Chess(fen).move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }).san
    if (uci) await b.play(chess, uci)
    if (turn !== now) return
    if (got < 100) b.squares(MARKER_TYPE.framePrimary, best)
    score += got
    $(".score").textContent = score; $(".meter i").style.width = Math.min(100, score / target * 100) + "%"
    $(".say").innerHTML = `<b>${uci ? `${verdict(got)}, +${got}` : "Out of time, +0"}</b>${got < 100 ? `Best was ${esc(san(best))}.` : `${esc(san(best))} was the best move.`}`
    const room = (set.length - n - 1) * 100
    await wait(got === 100 ? 1300 : 2300); if (turn !== now) return
    if (score + room < target) return lost(app, "accuracy", `${score} points`, `You can no longer reach ${target}. ${esc(app.name)} stays closed.`)
    // Keep shooting past the target only while a ticket is still in reach.
    if (score >= target && (score >= MAX_CLEAN || score + room < MAX_CLEAN || S.tickets >= MAX_TICKETS)) break
  }
  score >= target ? win(app, score >= MAX_CLEAN, `${score} points. You needed ${target}.`) : lost(app, "accuracy", `${score} points`, `You needed ${target}. ${esc(app.name)} stays closed.`)
}

// ---- bullet duel ------------------------------------------------------------------------------------
// Public servers pair players (room.js). A site that embeds the game can set window.host to pair them itself. The iPhone app has neither yet.
let roomFound
const roomReady = () => roomFound ||= (async () => { try { return window.host ? await window.host.room() : native ? null : (await import("./room.js")).room } catch { roomFound = null; return null } })()
if (window.host) roomReady()
const duelUrl = () => location.origin + location.pathname + "#duel"
function bulletLobby(app) {
  const now = show(`<div class="gate" aria-hidden="true">${piece("wn", `style="height:96%;margin-right:26%"`)}${piece("bn", `style="height:96%;position:absolute;right:-4%;top:12%;transform:scaleX(-1)"`)}</div>
    <h1 id="title">Looking for an opponent</h1><p id="note" class="soft" style="margin-top:8px">Anyone else who wants into a blocked app right now can be matched with you. One minute each, and the winner gets in.</p>
    <div class="stack gap"><button class="go" id="bot">Play the bot instead</button>${linked ? `<button id="invite">Invite someone to play</button>` : window.host ? window.host.invite("Invite someone to play") : ""}<button class="plain" id="leave">Never mind, stay out</button></div>`, "shield")
  on("#bot", () => bullet(app, botRival()))
  on("#leave", stayOut)
  on("#invite", async el => {
    try { await (navigator.share ? navigator.share({ text: "One-minute chess duel. The winner gets their apps.", url: duelUrl() }) : navigator.clipboard.writeText(duelUrl()).then(() => { el.textContent = "Link copied" })) } catch {}
  })
  let stop
  cleanups.push(() => stop?.())
  roomReady().then(room => {
    if (turn !== now) return
    if (!room) { $("#title").textContent = "Live duels are off here"; $("#note").textContent = "This copy can't reach other players, so the bot will stand in. It gets stronger as your Elo range goes up."; return }
    stop = findMatch(room, rival => { stop = null; turn === now ? bullet(app, rival) : rival.close() })
    const began = Date.now()
    if (room.online) every(1000, () => {
      const waited = Date.now() - began, off = waited > 9000 && !room.online()
      $("#title").textContent = off ? "Can't reach other players" : "Looking for an opponent"
      if (off) $("#note").textContent = "Still trying. You can play the bot in the meantime."
      else if (waited > 20_000) $("#note").textContent = "Nobody else is at the door right now. Invite someone and keep this page open, or play the bot."
    })
  })
}

// A rival is { side, bot, ready(handlers), send(moves, ms), end(result), close() }. The bot and a live player look the same to the game.
function botRival() {
  const side = Math.random() < .5 ? "w" : "b", { bot, wild } = RANGES[S.range]
  let h, ms = BULLET_MS, timer
  const go = moves => {
    const chess = new Chess(); moves.forEach(m => chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }))
    if (chess.isGameOver() || chess.turn() === side) return
    const think = Math.min(ms, 350 + Math.random() * (moves.length < 12 ? 700 : 1500))
    timer = setTimeout(() => {
      ms -= think
      if (ms <= 0) return h.flag()
      const [from, to] = Object.entries(engine.ai(chess.fen(), { level: bot, play: false, randomness: wild }).move)[0]
      const queen = chess.moves({ verbose: true }).find(m => m.from === from.toLowerCase() && m.to === to.toLowerCase())?.promotion
      h.move([...moves, from.toLowerCase() + to.toLowerCase() + (queen ? "q" : "")], ms)
    }, think)
  }
  return { side, bot: true, ready(x) { h = x; go([]) }, send: go, end() {}, close: () => clearTimeout(timer) }
}

function bullet(app, rival) {
  const { side } = rival, them = side === "w" ? "b" : "w", chess = new Chess()
  let moves = [], left = { w: BULLET_MS, b: BULLET_MS }, since = Date.now(), over = false
  const now = show(`<div class="bar"><h2>${rival.bot ? "Duel with the bot" : "Live duel"}</h2><button id="quit">Resign</button></div>
    <div class="clock" data-side="${them}"><span>${rival.bot ? "The bot" : "Your opponent"}</span><b></b></div>
    <div class="field"></div>
    <div class="clock" data-side="${side}"><span>You</span><b></b></div>
    <div class="say" aria-live="polite"><b>You have ${side === "w" ? "White. Go!" : "Black"}</b></div>`, "play")
  cleanups.push(() => rival.close())
  const b = makeBoard(chess.fen(), side)
  const clock = s => left[s] - (chess.turn() === s && !over ? Date.now() - since : 0)
  const finish = (winner, why) => {
    if (over) return
    left[chess.turn()] = Math.max(0, clock(chess.turn())); over = true
    b.stop(); rival.end({ winner, why })
    $(".say").innerHTML = `<b>${winner === side ? "You win" : winner ? "You lose" : "Draw"}</b>${why}`
    setTimeout(() => { if (turn === now) result(winner, why) }, 1500)
  }
  const result = (winner, why) => {
    if (winner === side) return win(app, true, `You won the duel. ${why}`)
    if (!winner) return lost(app, "bullet", "A draw", `${why} Nobody gets in on a draw, so play it off.`)
    lost(app, "bullet", "You lost the duel", `${why} The deal was that the loser stays out of ${esc(inline(app))}.`, `<button class="plain" id="cheat">Break the deal and open it</button>`)
    on("#cheat", async () => { if (!await grant(app)) return; S.broken++; save(); opened(app, "broke", "You went back on the deal. It goes on your record.") })
  }
  const loneKing = s => !chess.board().flat().some(p => p && p.color === s && p.type !== "k")
  const flag = s => loneKing(s === "w" ? "b" : "w") ? finish(null, "Time ran out, but there was no way to mate.") : finish(s === "w" ? "b" : "w", s === side ? "Your time ran out." : "Their time ran out.")
  const check = () => {
    if (chess.isCheckmate()) finish(chess.turn() === "w" ? "b" : "w", "Checkmate.")
    else if (chess.isStalemate()) finish(null, "Stalemate.")
    else if (chess.isDraw()) finish(null, "Drawn position.")
  }
  const pass = () => { since = Date.now() }
  const mine = () => b.ask(chess, uci => {
    if (over || clock(side) <= 0) return false
    left[side] = clock(side); b.stop()
    b.play(chess, uci); pass()
    moves = [...moves, uci]; rival.send(moves, left[side]); check()
    $(".say").innerHTML = ""
    return true
  }, true)
  rival.ready({
    move(list, ms) {                   // whole move list each time, so a dropped message heals itself
      if (over || turn !== now || chess.turn() !== them || list.length !== moves.length + 1 || moves.some((m, i) => m !== list[i])) return
      const uci = list.at(-1)
      if (!chess.moves({ verbose: true }).some(m => m.from + m.to + (m.promotion || "") === uci)) return
      left[them] = Math.max(0, Math.min(left[them], Number(ms) || 0))
      b.play(chess, uci); pass(); moves = list
      check(); if (!over) { mine(); $(".say").innerHTML = chess.inCheck() ? "<b>Check</b>" : "" }
    },
    flag: () => turn === now && flag(them),
    resign: () => turn === now && finish(side, "They resigned."),
    gone: () => turn === now && finish(side, "They left the game."),
  })
  every(100, () => {
    view.querySelectorAll(".clock").forEach(el => {
      const s = el.dataset.side, ms = clock(s)
      el.lastElementChild.textContent = ms < 10_000 ? (Math.max(0, ms) / 1000).toFixed(1) : mmss(ms)
      el.classList.toggle("run", !over && chess.turn() === s); el.classList.toggle("low", ms < 10_000)
    })
    if (over) return
    if (clock(side) <= 0) flag(side)
    else if (!rival.bot && clock(them) < -2500) flag(them)   // a live rival calls their own flag; this covers a lost connection
  })
  on("#quit", () => finish(them, "You resigned."))
  if (side === "w") mine()
}

// The board's wood grain, used as a fill in style.css
const grain = (id, base, line) => `<pattern id="${id}" width="173" height="61" patternUnits="userSpaceOnUse"><rect width="173" height="61" fill="${base}"/><g fill="none" stroke="${line}">
  <path d="M0 7c40-5 60 6 100 1s50-4 73-1" stroke-width="1.6" opacity=".45"/><path d="M0 18c30 5 70-4 105 1s45 3 68-1" stroke-width=".8" opacity=".6"/><path d="M0 29c50-6 55 9 95 3s55-6 78-3" stroke-width="2.2" opacity=".28"/>
  <path d="M0 40c35 4 65-5 110 0s40 2 63 0" stroke-width=".9" opacity=".55"/><path d="M0 52c45-4 70 5 100 1s50-5 73-1" stroke-width="1.5" opacity=".4"/></g></pattern>`
const WOOD = `<svg width="0" height="0"><defs>${grain("maple", "#ecd3a8", "#cfa870")}${grain("walnut", "#a8713f", "#7f4f27")}</defs></svg>`

const known = text => { try { return decodeURIComponent(text).trim() } catch { return text.trim() } }
let arrive, invited = false              // invited: came through a duel link
// ---- go ----------------------------------------------------------------------------------------------
try {
  const [sprite, a, b] = await Promise.all([get("lib/cm-chessboard/assets/pieces/standard.svg", "text"), get("data/puzzles.json"), get("data/positions.json")])
  puzzles = a; positions = b
  // cm-chessboard looks for its piece sprite in this element, so our own pictures can share it
  const box = document.createElement("div")
  box.id = "cm-chessboard-sprite"; box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden"; box.ariaHidden = "true"
  box.innerHTML = sprite.slice(sprite.indexOf("<svg")).replaceAll("#FFFFFF", "#fff6e3").replaceAll("#000000", "#26150c").replace('<g id="bk"', '<g id="bk" style="fill:#26150c"') + WOOD; document.body.append(box)
  if (native) await native.ask("status").catch(() => {})
  // The automation opens this page at #door=YouTube when someone taps a blocked app.
  arrive = () => {
    const at = location.hash, door = at.match(/^#door(?:=(.*))?$/)
    if (at) history.replaceState(null, "", location.pathname)   // clear it, so the next knock counts as a change
    if (linked && at === "#duel") invited = true
    if (!S.ready) return setup()
    if (!linked || !(door || invited)) return home()
    if (door && !S.wired) { S.wired = true; save() }
    if (invited) { invited = false; return bulletLobby(DOOR) }
    const name = door[1] && known(door[1]), go = a => openLeft(DOOR.id) > 0 ? opened(a, "still") : shield(a)
    name ? go(named(name)) : which(go)
  }
  arrive()
  addEventListener("hashchange", () => { if (/^#(door(=.*)?|duel)$/.test(location.hash) && !view.classList.contains("play")) arrive() })
  // The iPhone app says when it comes to the front. If someone just tapped "Play to open", go to the door.
  if (native) {
    window.gateChanged = status => {
      native.status = status
      if (!S.ready || !status.knock || view.classList.contains("play")) return
      shield(DOOR)
    }
    window.gateChanged(native.status)
  }
} catch (e) {
  console.error(e)
  show(`<h1>The puzzles didn't load</h1><p class="gap">Check your connection, then try again.</p><button class="go gap" id="retry">Try again</button>`, "loading")
  on("#retry", () => location.reload())
}
