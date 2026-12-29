// Check the data files: every puzzle replays legally, every scored move is legal.
import { readFileSync } from "node:fs"
import { Chess } from "chess.js"
const read = f => JSON.parse(readFileSync(new URL(`../web/data/${f}.json`, import.meta.url)))
const mv = m => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
const count = rows => rows.reduce((a, r) => (a[r[1]]++, a), [0, 0, 0, 0, 0]).join(" ")
const puzzles = read("puzzles"), positions = read("positions")
for (const [, , , fen, line] of puzzles) { const c = new Chess(fen); line.split(" ").forEach(m => c.move(mv(m))) }
for (const [id, , , fen, t] of positions) {
  const legal = new Chess(fen).moves({ verbose: true }).map(m => m.lan).sort().join(), have = t.split(" ").map(x => x.split(":")[0]).sort().join()
  if (legal !== have) throw Error(`position ${id} is missing moves`)
}
console.log(`puzzles per range ${count(puzzles)}, positions per range ${count(positions)}: all legal`)
