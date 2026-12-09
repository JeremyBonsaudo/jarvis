const path = require('node:path')

// "open horloge\nclose terminal" -> [{ action: 'open', name: 'horloge' }, ...]; other lines are skipped.
// "min horloge" minimizes the widget; "open" on a minimized one restores it.
// "run start" / "run stop" -> { action: 'run', name: 'start' | 'stop' }, same as the lancer-projet buttons.
// basename keeps names inside widgets/.
function parseUiCmds(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim().match(/^(open|close|min|run)\s+(.+)$/i))
    .filter(Boolean)
    .map((m) => ({ action: m[1].toLowerCase(), name: path.basename(m[2].trim()) }))
}

module.exports = { parseUiCmds }
