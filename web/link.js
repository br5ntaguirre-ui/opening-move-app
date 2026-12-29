// The free link to the iPhone, through Apple's Shortcuts app. Nothing to pay and nothing to install.
// An automation runs whenever a blocked app opens. If the pass in a small text file has run out, it opens this page at #door= plus the app's name.
// Winning here runs the "Chess pass" shortcut, which saves a new pass and opens the app again.
import { native } from "./native.js"

export const linked = !native && !window.host
export const PASS = "Chess pass", FILE = "opening-move.txt", STAMP = "yyyyMMddHHmm"
export const doorUrl = () => location.origin + location.pathname + "#door="

const two = n => String(n).padStart(2, "0")
const stamp = t => { const d = new Date(t); return d.getFullYear() + [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map(two).join("") }
// until: when the pass runs out. url: the app to open after saving it.
export const passLink = (until, url = "") =>
  `shortcuts://run-shortcut?name=${encodeURIComponent(PASS)}&input=text&text=${encodeURIComponent(`${stamp(until)} ${url}`.trim())}`

const copy = text => `<button class="copy" data-copy="${text}">${text}<small>Tap to copy</small></button>`
const list = items => `<ol>${items.map(i => `<li>${i}</li>`).join("")}</ol>`
export const guide = () => `<p>This takes about 10 minutes, once. It uses the Shortcuts app that came with your iPhone. Open this page in Safari on that iPhone.</p>
  <h2 class="gap">1. Make the pass</h2>
  ${list([
    `In Shortcuts, tap +. Tap the name at the top, then <b>Rename</b>, and call it exactly this: ${copy(PASS)}`,
    `Add <b>Save File</b>. Tap what it saves and pick <b>Shortcut Input</b>. Open its options, turn off <b>Ask Where to Save</b>, turn on <b>Overwrite If File Exists</b>, and set the subpath to ${copy(FILE)}`,
    `Add <b>Get URLs from Input</b>, and pick <b>Shortcut Input</b> for it.`,
    `Add <b>Open URLs</b>. It should fill in <b>URLs</b> by itself.`,
  ])}
  <h2 class="gap">2. Guard the apps</h2>
  ${list([
    `In Shortcuts, open <b>Automation</b>, tap +, then <b>App</b>. Tap <b>Choose</b> and pick every app you want to block. Leave only <b>Is Opened</b> ticked, and pick <b>Run Immediately</b>.`,
    `Tap Next, then <b>Create New Shortcut</b>. Older iPhones call it <b>New Blank Automation</b>.`,
    `Add <b>Get File from Folder</b>. Turn off <b>Error If Not Found</b>, and set the path to ${copy(FILE)}`,
    `Add <b>Get Numbers from Input</b>. It should use <b>File</b>.`,
    `Add <b>Format Date</b> for <b>Current Date</b>. Set the date format to <b>Custom</b> and paste ${copy(STAMP)}`,
    `Add <b>Get Numbers from Input</b> again. It should use <b>Formatted Date</b>.`,
    `Add <b>If</b>. Set it to: the last <b>Numbers</b>, <b>is greater than</b>, the first <b>Numbers</b> (pick it with Select Variable).`,
    `Add <b>Get Current App</b> and drag it between If and Otherwise. This is how the page knows which app you tapped. It needs iOS 18.2 or later. If you don't have it, skip it and the page will ask.`,
    `Add <b>Open URLs</b> right below it, still above Otherwise. Paste ${copy(doorUrl())} Then, straight after the = sign, insert the variable <b>Current App</b>. Tap it and pick <b>Name</b>.`,
  ])}
  <p class="fine gap">Did this before? Only the last two steps above are new.</p>
  <h2 class="gap">3. Try it</h2>
  <p>This saves a pass that has already run out, then opens Instagram. If everything is right, you land back at the door here.</p>
  <a class="link go gap" href="${passLink(Date.UTC(2020, 0, 2), "https://www.instagram.com/")}">Run the test</a>
  <p class="fine gap">iOS may ask for permission the first time each step runs. Choose Always Allow.</p>`
