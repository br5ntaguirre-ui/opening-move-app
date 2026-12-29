// How often, and how fast, the free public servers answer. usage: node servers.mjs [tries]   (needs npm i mqtt)
import mqtt from "mqtt"
import { readFileSync } from "node:fs"
const urls = readFileSync(new URL("../../web/room.js", import.meta.url), "utf8").match(/wss:\/\/[^"]+/g), tries = +process.argv[2] || 10
for (const url of urls) {
  const got = []
  for (let i = 0; i < tries; i++) got.push(await new Promise(done => {
    const t = Date.now(), topic = "opening-move/check/" + Math.random().toString(36).slice(2), c = mqtt.connect(url, { reconnectPeriod: 0, connectTimeout: 8000 })
    const end = v => { clearTimeout(stop); c.end(true); done(v) }, stop = setTimeout(end, 9000, "none")
    c.on("error", e => end("error " + e.message)); c.on("connect", () => c.subscribe(topic, () => c.publish(topic, "hi"))); c.on("message", () => end(Date.now() - t))
  }))
  console.log(url, got.filter(Number.isFinite).length + "/" + tries, got.join(" "))
}
process.exit()
