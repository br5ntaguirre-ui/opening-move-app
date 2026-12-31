// The link to the iPhone app we set aside (see README.md). In a browser there is no app, and every blocked app is pretend.
const port = window.webkit?.messageHandlers?.gate
export const native = port ? {
  status: { allowed: false, count: 0, knock: false },
  // what: "status", "pick", "open", "mercy", "forget" or "close"
  async ask(what, minutes = 0) { this.status = await port.postMessage({ do: what, minutes }); return this.status },
} : null
// Apple never tells us app names, so on the phone every blocked app goes by this one.
export const DOOR = { id: "door", name: "Your app", color: "#15130c", url: "" }
