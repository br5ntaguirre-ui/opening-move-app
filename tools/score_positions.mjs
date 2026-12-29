// Score every legal move in a set of positions with Stockfish, for the accuracy mode.
// Stockfish (GPL-3.0) runs only here, on the developer's machine. The app ships the numbers, not the engine.
// usage: node score_positions.mjs ../web/data/puzzles.json ../web/data/positions.json [perRange] [depth] [range]
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { Chess } from "chess.js"

const [src, out, perRange = 40, depth = 12, only] = process.argv.slice(2)
const path = createRequire(import.meta.url).resolve("stockfish/package.json").replace("package.json", "bin/stockfish-19-lite-single.js")
const sf = spawn("node", [path])
const lines = createInterface({ input: sf.stdout })
const say = s => sf.stdin.write(s + "\n")
let onLine = () => {}
lines.on("line", l => onLine(l))
const until = (cmd, end) => new Promise(done => {
  const got = []
  onLine = l => { got.push(l); if (l.startsWith(end)) done(got) }
  cmd.forEach(say)
})

// Lichess's published formulas: centipawns -> win chance -> move accuracy.
// https://lichess.org/page/accuracy
const win = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1)
const accuracy = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))

await until(["uci"], "uciok")
await until(["setoption name MultiPV value 250", "isready"], "readyok")

const kept = [[], [], [], [], []]
for (const [id, range, rating, fen] of JSON.parse(readFileSync(src))) {
  if (kept[range].length >= perRange || (only && range !== +only)) continue
  // The puzzle's FEN is the position just before a player went wrong: a real game, with a real choice to make.
  const legal = new Chess(fen).moves({ verbose: true })
  if (legal.length < 12) continue
  const best = {}
  for (const l of await until(["ucinewgame", `position fen ${fen}`, `go depth ${depth}`], "bestmove")) {
    const m = l.match(/ depth (\d+) .* score (cp|mate) (-?\d+) .* pv (\S+)/)
    if (m) best[m[4]] = m[2] === "cp" ? +m[3] : +m[3] > 0 ? 1000 : -1000
  }
  if (Object.keys(best).length !== legal.length) { console.log("skipped", id, legal.length, Object.keys(best).length); continue }
  const top = Math.max(...Object.values(best))
  if (Math.abs(top) > 350) continue                      // already won or lost: every move looks alike
  const pts = Object.fromEntries(Object.entries(best).map(([m, cp]) => [m, Math.round(accuracy(win(top) - win(cp)))]))
  const all = Object.values(pts).sort((a, b) => b - a)
  if (all[2] < 55 || all[all.length >> 1] > 72) continue // want several fair answers and many poor ones
  kept[range].push([id, range, rating, fen, Object.entries(pts).sort((a, b) => b[1] - a[1]).map(([m, p]) => m + ":" + p).join(" ")])
}
say("quit")
const rows = kept.flat()
writeFileSync(out, "[\n" + rows.map(r => JSON.stringify(r)).join(",\n") + "\n]\n")
const mid = rows.map(r => r[4].split(" ").map(x => +x.split(":")[1])).map(a => a.reduce((x, y) => x + y, 0) / a.length)
console.log("kept per range", kept.map(k => k.length), "average points of a random move", Math.round(mid.reduce((a, b) => a + b, 0) / mid.length))
