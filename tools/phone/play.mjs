// Plays the whole web app in a real browser through WebDriver: Safari on a simulated iPhone, or Chrome.
// usage: node play.mjs PAGE_URL phone=DRIVER_URL [chrome=DRIVER_URL] [udid=SIMULATOR] [out=DIR] [only=name,name]
// With both a phone and Chrome it also plays live duels between them over the real public servers.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { Chess } from "../../web/lib/chess.js"

const [page, ...rest] = process.argv.slice(2), opt = Object.fromEntries(rest.map(a => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]))
const out = opt.out || "/tmp/phone"; mkdirSync(out, { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))
const data = f => JSON.parse(readFileSync(new URL(`../../web/data/${f}.json`, import.meta.url)))
const puzzles = data("puzzles"), positions = data("positions"), KEY = "opening-move-v1", EL = "element-6066-11e4-a52e-4f735466cecf"
const problems = []
const check = (ok, what) => { console.log(ok ? "  ok  " : "  BAD ", what); if (!ok) problems.push(what) }

async function open(driver, caps, name) {
  const call = async (method, path, body) => {
    const r = await fetch(driver + path, { method, body: body && JSON.stringify(body), headers: { "content-type": "application/json" } }), { value } = await r.json()
    if (!r.ok) throw Error(`${name} ${path}: ${value?.error} ${value?.message}`.slice(0, 400))
    return value
  }
  // the simulator's Safari can be slow to answer the first time
  const start = tries => call("POST", "/session", { capabilities: { alwaysMatch: caps } }).catch(e => { if (!tries) throw e; console.log(e.message.slice(0, 120), "- trying again"); return wait(5000).then(() => start(tries - 1)) })
  const s = await start(3), at = `/session/${s.sessionId}`
  console.log(name, JSON.stringify(s.capabilities).slice(0, 300))
  const js = (script, ...args) => call("POST", `${at}/execute/sync`, { script, args })
  const until = async (script, ms = 15000, ...args) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const v = await js("return " + script, ...args).catch(() => null); if (v) return v } throw Error(`${name} waited for ${script}; it shows: ${await js("return document.body.innerText.slice(0,200)")}`) }
  const el = async css => { await until(`document.querySelector(${JSON.stringify(css)})`); return (await call("POST", `${at}/element`, { using: "css selector", value: css }))[EL] }
  const touch = async (...steps) => {
    await call("POST", `${at}/actions`, { actions: [{ type: "pointer", id: "finger", parameters: { pointerType: "touch" }, actions: steps }] })
    await call("DELETE", `${at}/actions`).catch(() => {})
  }
  const to = (x, y) => ({ type: "pointerMove", duration: 0, x: Math.round(x), y: Math.round(y), origin: "viewport" })
  const b = {
    name, js, until, call, at,
    go: async (hash = "") => { await call("POST", `${at}/url`, { url: "about:blank" }); await call("POST", `${at}/url`, { url: page + hash }) },
// a real finger tap, not WebDriver's own click, which Safari on the iPhone simulator does not pass on to the page
    tap: async css => {
      await until(`document.querySelector(${JSON.stringify(css)})&&!document.getElementById('view').getAnimations().length`)   // screens slide in
      const [x, y] = await js("const e=document.querySelector(arguments[0]);let r=e.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight){e.scrollIntoView({block:'center'});r=e.getBoundingClientRect()}return [r.x+r.width/2,r.y+r.height/2]", css)
      await touch(to(x, y), { type: "pointerDown", button: 0 }, { type: "pause", duration: 50 }, { type: "pointerUp", button: 0 }); await wait(120)
    },
    text: css => js("return document.querySelector(arguments[0])?.textContent", css),
    type: async (css, text) => call("POST", `${at}/element/${await el(css)}/value`, { text }),
    state: () => js(`return JSON.parse(localStorage["${KEY}"])`),
    touch, to,
    shot: async n => { writeFileSync(`${out}/${name}-${n}.png`, Buffer.from(await call("GET", `${at}/screenshot`), "base64")) },
    square: async (sq, side) => {
      await until("!document.getElementById('view').getAnimations().length")
      const [x, y, w] = await js("const r=document.querySelector('.field').getBoundingClientRect();return [r.x,r.y,r.width]"), f = "abcdefgh".indexOf(sq[0]), r = sq[1] - 1, z = w / 8
      await touch(to(x + (side === "w" ? f + .5 : 7.5 - f) * z, y + (side === "w" ? 7.5 - r : r + .5) * z), { type: "pointerDown", button: 0 }, { type: "pause", duration: 30 }, { type: "pointerUp", button: 0 })
    },
    quit: () => call("DELETE", at).catch(() => {}),
  }
  b.move = async (m, side) => {
    await b.square(m.slice(0, 2), side); await b.square(m.slice(2, 4), side)
    if (m[4]) { await until("document.querySelector('.promotion-dialog-button')"); await js("document.querySelector(`.promotion-dialog-button[data-piece$=${arguments[0]}]`).dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))", m[4]) }
  }
  // Nothing may stick out sideways or be too small to tap, and the main thing on each screen must be on it.
  b.fits = async n => {
    await until("document.getElementById('view').getAnimations({ subtree: true }).every(a => a.playState !== 'running')", 5000)
    const r = await js(`const v=document.getElementById("view"),W=innerWidth;return {w:innerWidth,h:innerHeight,wide:v.scrollWidth-v.clientWidth,page:document.documentElement.scrollHeight-innerHeight,more:v.scrollHeight-v.clientHeight,
      small:[...v.querySelectorAll("button,a")].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().height<44).map(e=>e.textContent.trim().slice(0,20)),
      cut:[...v.querySelectorAll("button,a,h1,h2,.clock,.field")].filter(e=>{const q=e.getBoundingClientRect();return q.width&&(q.left<-1||q.right>W+1)}).map(e=>e.className+e.textContent.trim().slice(0,20))}`)
    check(r.wide <= 0 && !r.small.length && !r.cut.length && r.page <= 0, `${n} fits ${r.w}x${r.h}` + (r.more > 0 ? `, scrolls ${r.more}` : "") + (r.small.length || r.cut.length ? JSON.stringify(r) : ""))
    await b.shot(n)
  }
  return b
}

const setUp = (b, extra = {}) => b.js(`localStorage["${KEY}"]=JSON.stringify(Object.assign({ready:true},arguments[0]))`, extra)
const board = async (b, title) => b.until(`document.querySelector(".bar h2")?.textContent.startsWith(arguments[0])`, 15000, title)

const tests = {
  async setup(b) {
    await b.go("#door=YouTube"); await b.js("localStorage.clear()"); await b.go("#door=YouTube"); await b.until("document.querySelector('#next')")
    check(await b.js("return document.fonts.ready.then(()=>document.fonts.check('700 20px \"Zilla Slab\"'))"), "headings font loaded")
    await b.fits("setup1"); await b.tap("#custom"); await b.type("#custom", "Pinterest"); console.log("      typed:", await b.js("return document.querySelector('#custom').value")); await b.tap(".add button"); await wait(300)
    check(/Pinterest/.test(await b.text("#view")), "own app added"); await b.tap("#next")
    await b.fits("setup2"); await b.tap('[data-set=range][data-value="0"]'); await b.tap("#next"); await b.fits("setup3"); await b.tap("#next"); await b.fits("setup4"); await b.tap("#next")
    await b.fits("guide"); check((await b.state()).range === 0, "Elo range kept")
    await b.tap("[data-copy]"); await wait(400); console.log("      copy button says:", await b.text("[data-copy] small"))
    await b.tap("#done"); await b.fits("home"); await b.tap("#settings"); await b.fits("settings"); await b.tap("#done")
  },
  async puzzles(b, wrong = 0) {
    await b.go(); await setUp(b, { range: wrong ? 1 : 0 }); await b.go("#door=YouTube"); await b.until("document.querySelector('.shield')"); if (!wrong) await b.fits("door")
    await b.tap("[data-game=puzzles]"); await board(b, "Puzzle 1")
    const ids = (await b.state()).seen.slice(-3)
    for (let n = 0; n < 3; n++) {
      const [, , , fen, line] = puzzles.find(p => p[0] === ids[n]), m = line.split(" "), c = new Chess(fen), side = c.turn() === "w" ? "b" : "w"
      await board(b, `Puzzle ${n + 1}`); await b.until("/to play/.test(document.querySelector('.say')?.textContent)")
      c.move({ from: m[0].slice(0, 2), to: m[0].slice(2, 4), promotion: m[0][4] })
      if (!n && !wrong) await b.fits("puzzle")
      for (let i = 0; i < wrong; i++) { const bad = c.moves({ verbose: true }).find(x => x.lan !== m[1] && !x.promotion && !x.san.includes("#")); await wait(400); await b.move(bad.lan, side); if (!i) { await b.until("document.querySelectorAll('.lives .gone').length===1"); await b.shot("wrong"); check(!(await b.js("return String(getSelection())")), "tapping the board selects no text") } }
      if (wrong) { await b.until("/Out of lives/.test(document.querySelector('h1')?.textContent)", 25000); await b.fits("lost"); return check(true, "3 wrong moves end the run") }
      for (let i = 1; i < m.length; i += 2) { await wait(500); await b.move(m[i], side); await wait(1000) }
    }
    await b.until("document.querySelector('#left')"); await b.fits("won")
    const s = await b.state(), href = await b.js("return document.querySelector('a.go').href")
    check(s.tickets === 2 && s.played === 1, "3 clean puzzles open the apps and earn a ticket")
    check(/^shortcuts:\/\/run-shortcut\?name=Chess%20pass&input=text&text=\d{12}%20https/.test(href), "pass link " + href)
    await b.go("#door=YouTube"); await b.until("document.querySelector('#left')"); check(/still open/.test(await b.text("h1")), "coming back while open says so")
  },
  lives: b => tests.puzzles(b, 3),
  async sharpshooter(b) {
    await b.go(); await setUp(b); await b.go("#door=YouTube"); await b.tap("[data-game=accuracy]"); await board(b, "Sharpshooter")
    const dealt = (await b.state()).seen.slice(-7)
    for (let n = 0; n < 7; n++) {
      await b.until("document.querySelector('#left')||document.querySelector('.bar h2')?.textContent.includes(arguments[0])", 15000, `${n + 1} of`)
      if (await b.js("return !!document.querySelector('#left')")) break
      const [, , , fen, t] = positions.find(p => p[0] === dealt[n])
      await wait(300); if (n === 1) await b.fits("sharpshooter")
      await b.move(t.split(" ")[n === 1 ? 3 : 0].split(":")[0], new Chess(fen).turn()); await b.until("/\\+\\d/.test(document.querySelector('.say')?.textContent)"); if (n === 1) await b.shot("scored")
    }
    await b.until("document.querySelector('#left')"); check(true, "Sharpshooter: " + (await b.text("#view")).match(/\d+ points[^.]*\./)[0])
  },
  async passes(b) {
    await b.go(); await setUp(b); await b.go("#door=YouTube"); await b.tap("#ticket"); await b.until("document.querySelector('#left')"); check((await b.state()).tickets === 0, "ticket opens and is spent")
    await b.go(); await setUp(b); await b.go("#door=YouTube"); await b.until("document.querySelector('#mercy')"); await wait(800)   // let the screen settle
    const [x, y] = await b.js("const r=document.querySelector('#mercy').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]")
    const hold = ms => b.touch(b.to(x, y), { type: "pointerDown", button: 0 }, { type: "pause", duration: ms }, { type: "pointerUp", button: 0 })
    // The simulator can stall with the finger down, so go by how long the page itself felt each press.
    await b.js("window.held=[];let t;addEventListener('pointerdown',()=>t=performance.now(),true);['pointerup','pointercancel'].forEach(n=>addEventListener(n,()=>held.push(Math.round(performance.now()-t)),true))")
    for (let i = 0; i < 3 && !(await b.state()).mercyUntil; i++) { await hold(300); await wait(300) }
    const held = await b.js("return held"), used = !!(await b.state()).mercyUntil
    check(used === held.some(ms => ms >= 1500), `a short tap does not use the mercy pass; presses lasted ${held.join(", ")} ms, used: ${used}`)
    if (used) return
    await hold(1900); await b.until("document.querySelector('#left')"); check(/^(60:00|59:5\d)/.test(await b.text("#left")), "holding uses mercy: " + await b.text("#left")); await b.shot("mercy")
  },
  async bot(b) {
    await b.go(); await setUp(b, { range: 0 }); await b.go("#door=YouTube"); await b.tap("[data-game=bullet]"); await wait(300); await b.fits("lobby"); await b.tap("#bot"); await b.until("document.querySelector('.clock')")
    const side = await b.js("return [...document.querySelectorAll('.clock')].at(-1).dataset.side"), clock = () => b.js("return [...document.querySelectorAll('.clock')].map(c=>c.querySelector('b').textContent).join(' ')")
    await b.until("[...document.querySelectorAll('.clock')].at(-1).classList.contains('run')", 8000); await b.move(side === "w" ? "e2e4" : "e7e5", side)
    await b.until("![...document.querySelectorAll('.clock')].at(-1).classList.contains('run')", 4000).catch(() => {}); await b.until("[...document.querySelectorAll('.clock')].at(-1).classList.contains('run')", 8000); await b.fits("bot")
    check(true, "bot answers, clocks " + await clock())
    await b.tap("#quit"); await b.until("document.querySelector('#cheat')"); await b.fits("duel-lost"); await b.tap("#cheat"); await b.until("document.querySelector('#left')"); check((await b.state()).broken === 1, "breaking the deal is counted")
  },
  async live(a, c) {
    if (!c) return console.log("  skipped, needs a second player")
    const lobby = async b => { await b.go(); await setUp(b); await b.go("#duel") }
    const side = b => b.js("return [...document.querySelectorAll('.clock')].at(-1).dataset.side"), mine = b => b.until("[...document.querySelectorAll('.clock')].at(-1).classList.contains('run')", 10000)
    await lobby(a); const t0 = Date.now(); await wait(1500); await lobby(c)
    const reach = async when => { for (const b of [a, c]) console.log(`      ${b.name} ${when} reaches`, await b.js("return import('./room.js').then(m=>m.room.servers().join(', ')+' and sees '+(m.room.peers().length-1))").catch(e => e.message)) }
    try { await Promise.all([a, c].map(b => b.until("document.querySelector('.clock')", 40000))); await wait(700) } catch (e) { await reach("(not matched)"); throw e }
    await reach("(matched)"); check(/Live duel/.test(await a.text(".bar h2")), `matched over the public servers in ${Date.now() - t0} ms`)
    const w = await side(a) === "w" ? a : c, k = w === a ? c : a; check(await side(k) === "b", "one White, one Black")
    const lag = []
    for (const [b, m, s] of [[w, "f2f3", "w"], [k, "e7e5", "b"], [w, "g2g4", "w"], [k, "d8h4", "b"]]) { await mine(b); await wait(200); await b.move(m, s); const t = Date.now(); if (m !== "d8h4") { await mine(b === w ? k : w); lag.push(Date.now() - t) } }
    // a duel link doesn't say which app it is for, so the winner is asked
    const enter = async b => { await b.tap("#grid [data-app=youtube]"); await b.until("document.querySelector('#left')") }
    await a.shot("live"); await enter(k); await w.until("document.querySelector('#cheat')")
    check(true, `${k.name} mates, ${w.name} loses; a move takes about ${lag.join(", ")} ms to show on the other side`); await w.shot("live-lost")
    await w.tap("#again"); await lobby(k); await Promise.all([a, c].map(b => b.until("document.querySelector('.clock')", 40000))); await c.tap("#quit"); await enter(a); check(true, "rematch, and a resignation gives the other player the win")
  },
}

const phone = await open(opt.phone, opt.udid ? { platformName: "iOS", browserName: "Safari", "safari:useSimulator": true, "safari:deviceUDID": opt.udid } : { browserName: "chrome", "goog:chromeOptions": { args: ["--headless=new", "--no-sandbox"], mobileEmulation: { deviceMetrics: { width: 390, height: 664, pixelRatio: 2, touch: true } } } }, "phone")
const other = opt.chrome && await open(opt.chrome, { browserName: "chrome", "goog:chromeOptions": { args: ["--headless=new", "--no-sandbox"], mobileEmulation: { deviceMetrics: { width: 390, height: 664, pixelRatio: 2, touch: true } } } }, "other")
for (const [name, test] of Object.entries(tests)) {
  if (opt.only && !opt.only.split(",").includes(name)) continue
  console.log(name)
  try { await test(phone, name === "live" ? other : undefined) } catch (e) { check(false, `${name}: ${e.message}`); await phone.shot(`fail-${name}`).catch(() => {}) }
}
await phone.quit(); await other?.quit?.()
console.log(problems.length ? `${problems.length} problems` : "ALL GOOD"); process.exit(problems.length ? 1 : 0)
