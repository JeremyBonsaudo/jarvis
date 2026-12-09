const { app, BrowserWindow, ipcMain, dialog, webContents, safeStorage, shell: eShell } = require('electron')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs/promises')
const { watch, existsSync, cpSync } = require('node:fs')
const pty = require('@lydell/node-pty')
const { spawn, spawnSync } = require('node:child_process')
const readline = require('node:readline')
const { isInside, githubRepo } = require('./paths.cjs')
const { parseUiCmds } = require('./uicmd.cjs')
const { findDevScripts } = require('./projects.cjs')
const { localIntent } = require('./intents.cjs')
const { envKeys, setEnvVar } = require('./envfile.cjs')
// Dev: the source folder. Packaged (.exe): %APPDATA%\jarvis, since app.asar is read-only and widgets/.env must stay editable.
const JARVIS_DIR = app.isPackaged ? app.getPath('userData') : app.getAppPath()
process.env.JARVIS_DATA = JARVIS_DIR // whisper.cjs looks for whisper/ and whisper-cuda/ here
// Python and PowerShell can't read inside app.asar: their scripts are unpacked next to it (asarUnpack in package.json).
const SCRIPTS_DIR = __dirname.replace('app.asar', 'app.asar.unpacked')
const whisper = require('./whisper.cjs')
const { agenda } = require('./gcal.cjs')
const { transcribe, cleanTranscript, splitWake } = whisper

const DEV_URL = 'http://localhost:5174'
const IGNORED = new Set(['node_modules', '.git', 'dist', 'out', '.next'])
const WIDGETS_DIR = path.join(JARVIS_DIR, 'widgets')
// First run of the .exe: copy the bundled widgets; from then on they are the user's to edit.
if (app.isPackaged && !existsSync(WIDGETS_DIR)) cpSync(path.join(process.resourcesPath, 'widgets'), WIDGETS_DIR, { recursive: true })
// Claude opens/closes widgets by writing "open <name>" / "close <name>" lines here; main consumes and deletes it.
const UI_CMD_FILE = path.join(WIDGETS_DIR, '.ui-cmd')
// Local secrets (GCAL_ICS_URL...), never sent to the renderer.
try {
  process.loadEnvFile(path.join(JARVIS_DIR, '.env'))
} catch (e) {
  if (e.code !== 'ENOENT') throw e
}
const ENV_FILE = path.join(JARVIS_DIR, '.env')
const readOr = (f) => fs.readFile(f, 'utf8').catch((e) => (e.code === 'ENOENT' ? '' : Promise.reject(e)))

// "Clés" menu: keys + set/unset only; values are written here and never sent back to the renderer.
ipcMain.handle('env:list', async () =>
  envKeys(await readOr(path.join(app.getAppPath(), '.env.example')), await readOr(ENV_FILE)))
ipcMain.handle('env:set', async (_e, key, value) => {
  if (typeof key !== 'string' || typeof value !== 'string') throw new Error('Texte attendu')
  await fs.writeFile(ENV_FILE, setEnvVar(await readOr(ENV_FILE), key, value), 'utf8')
  process.env[key] = value // widgets use it right away, no restart
})

// Last opened repo, reopened on next launch.
const LAST_REPO_FILE = path.join(app.getPath('userData'), 'last-repo.txt')

// Appended to Claude's system prompt so it can make widgets from any folder.
const WIDGET_PROMPT = [
  `Tu tournes dans Jarvis, un cockpit de dev Electron dont le code source est dans ${JARVIS_DIR}.`,
  `Widgets Jarvis : un widget est un fichier .html autonome dans ${WIDGETS_DIR}.`,
  `Il est rendu dans une iframe sandbox (allow-scripts, sans same-origin) : HTML, CSS et JS inline, pas d'acces aux fichiers locaux, fetch vers des API publiques possible.`,
  `Style HUD : fond transparent, texte #c8f6ff, accent #00e5ff, police Segoe UI.`,
  // No double quotes in this prompt: PowerShell 5.1 drops them when calling claude, which splits the argument.
  `Pour ouvrir, fermer ou reduire un widget, ecris dans ${UI_CMD_FILE} une ligne par action, de la forme open NOM, close NOM ou min NOM (open restaure un widget reduit).`,
  `Noms : orb (Jarvis), tree (Arborescence), preview (Preview), terminal (Claude Code), ou le nom de fichier d'un widget perso (ex. horloge.html).`,
  `Apres creation d'un widget, ouvre-le ainsi. Un widget ouvert se recharge tout seul quand son fichier change.`,
  `Pour lancer ou arreter le projet, ecris run start ou run stop dans ce meme fichier (boutons du widget lancer-projet.html) ; ne lance jamais les serveurs toi-meme.`,
].join(' ')

let win = null
let term = null
let root = null
let voice = null
// Replayed into the terminal widget after a renderer reload.
// shortcut: the cut at SCROLLBACK_MAX can split an escape sequence (a few garbled chars at the top), fine for now.
const SCROLLBACK_MAX = 512 * 1024
let scrollback = ''

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 950,
    title: 'Jarvis',
    backgroundColor: '#05080d',
    // Taskbar icon in dev; the .exe uses its own embedded icon.
    icon: app.isPackaged ? undefined : path.join(__dirname, '..', 'build', 'icon.png'),
    frame: false, // Jarvis's top bar is the title bar (drag region + its own window buttons)
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
    },
  })
  win.removeMenu()
  // pty, voice and watcher callbacks still fire during quit: null makes their win?. sends no-ops instead of "Object has been destroyed"
  win.on('closed', () => (win = null))
  // removeMenu drops the default F11 accelerator, so handle it here
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      e.preventDefault()
      toggleFullScreen()
    }
  })
  if (app.isPackaged) win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  else win.loadURL(DEV_URL)
}

const psQuote = (s) => `'${s.replaceAll("'", "''")}'`

// PowerShell wraps claude so the shell survives if claude exits (and works for claude.exe or claude.cmd).
function startClaude(cwd, cols, rows) {
  term?.kill()
  const cmd = `claude --add-dir ${psQuote(WIDGETS_DIR)} --append-system-prompt ${psQuote(WIDGET_PROMPT)}`
  const t = pty.spawn('powershell.exe', ['-NoLogo', '-NoExit', '-Command', cmd], {
    name: 'xterm-256color',
    cols,
    rows,
    cwd,
    env: process.env,
  })
  scrollback = ''
  t.onData((d) => {
    if (term !== t) return
    scrollback = (scrollback + d).slice(-SCROLLBACK_MAX)
    win?.webContents.send('pty:data', d)
  })
  t.onExit(() => {
    if (term === t) term = null
  })
  term = t
}

// Called by the terminal widget on mount; a renderer reload keeps the running session
// and gets back the open repo plus the terminal output so far.
ipcMain.handle('pty:start', (_e, cols, rows) => {
  if (term) term.resize(cols, rows)
  else startClaude(root ?? JARVIS_DIR, cols, rows)
  return { root, scrollback }
})

ipcMain.handle('repo:open', async (_e, cols, rows) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
  if (r.canceled) return null
  root = r.filePaths[0]
  watchRoot()
  fs.writeFile(LAST_REPO_FILE, root).catch(() => {})
  startClaude(root, cols, rows)
  return root
})

// GitHub "owner/name" of the open repo, for widgets; null when no repo or no GitHub origin.
ipcMain.handle('repo:github', async () => {
  if (!root) return null
  return githubRepo(await fs.readFile(path.join(root, '.git', 'config'), 'utf8').catch(() => ''))
})

// Checked-out branch of the open repo (short sha if detached); null when no repo or no .git dir.
ipcMain.handle('repo:branch', async () => {
  if (!root) return null
  const head = (await fs.readFile(path.join(root, '.git', 'HEAD'), 'utf8').catch(() => '')).trim()
  return head.startsWith('ref: refs/heads/') ? head.slice(16) : head.slice(0, 7) || null
})

// Claude plan limits (session 5 h, week), from the endpoint behind /usage. The token never leaves main.
// shortcut: undocumented endpoint, may change shape or vanish; switch if Anthropic ships an official one.
// Cached 5 min: the endpoint answers 429 when polled too often.
// API errors are cached too (Retry-After if given), else every widget reload re-hits a 429 and extends it.
let usageCache = null // { until, data } or { until, error }
let usageInflight = null // one request shared by concurrent callers
let usageBackoff = 5 * 60_000 // doubles on each 429 (up to 1 h): steady 5 min polling kept the limit from ever clearing
async function fetchUsage() {
  const creds = JSON.parse(await fs.readFile(path.join(os.homedir(), '.claude', '.credentials.json'), 'utf8'))
  const r = await fetch('https://api.anthropic.com/api/oauth/usage', {
    headers: { Authorization: `Bearer ${creds.claudeAiOauth.accessToken}`, 'anthropic-beta': 'oauth-2025-04-20' },
  })
  if (!r.ok) {
    const error = new Error(r.status === 429 ? 'Trop de requêtes, réessaie dans quelques minutes' : `Erreur API ${r.status}`)
    const wait = Number(r.headers.get('retry-after')) * 1000 || (r.status === 429 ? usageBackoff : 5 * 60_000)
    if (r.status === 429) usageBackoff = Math.min(usageBackoff * 2, 60 * 60_000)
    usageCache = { until: Date.now() + wait, error }
    throw error
  }
  usageBackoff = 5 * 60_000
  usageCache = { until: Date.now() + 5 * 60_000, data: await r.json() }
  return usageCache.data
}
// Returns { usage } or { usageError }: a rejected handle() makes Electron log a stack on every poll.
ipcMain.handle('claude:usage', async () => {
  try {
    if (usageCache && Date.now() < usageCache.until) {
      if (usageCache.error) throw usageCache.error
      return { usage: usageCache.data }
    }
    return { usage: await (usageInflight ??= fetchUsage().finally(() => { usageInflight = null })) }
  } catch (e) {
    return { usageError: e.message }
  }
})

// Spotify track from the Windows media session; media.ps1 starts on first ask and prints a JSON line per change.
let media = null
let mediaNow = null // { title, artist, album, playing, art } or null
ipcMain.handle('media:now', () => {
  if (!media) {
    media = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS_DIR, 'media.ps1')], { windowsHide: true })
    readline.createInterface({ input: media.stdout }).on('line', (l) => {
      try {
        mediaNow = JSON.parse(l)
      } catch {}
    })
    media.on('exit', () => { media = null })
  }
  return mediaNow
})
function mediaCmd(cmd) {
  if (!['toggle', 'play', 'pause', 'next', 'prev'].includes(cmd)) return
  if (media) return media.stdin.write(cmd + '\n')
  spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS_DIR, 'media.ps1'), '-Cmd', cmd], { windowsHide: true })
}
ipcMain.handle('media:cmd', (_e, cmd) => mediaCmd(cmd))

// Hue Bluetooth bulbs (no bridge): hue.py keeps the BLE links open, starts on first ask, prints a JSON line per change.
let hue = null
let hueNow = null // { lights: [{ addr, name, ok, on, bri, ct }] } or null
function hueStart() {
  if (hue) return
  hue = spawn('python', [path.join(SCRIPTS_DIR, 'hue.py')], { windowsHide: true })
  readline.createInterface({ input: hue.stdout }).on('line', (l) => {
    try {
      hueNow = JSON.parse(l)
    } catch {}
  })
  hue.stderr.on('data', (d) => console.error('[hue]', String(d).trim()))
  hue.on('error', (e) => console.error('[hue]', e.message))
  hue.on('exit', () => { hue = null })
}
ipcMain.handle('hue:now', () => (hueStart(), hueNow))
ipcMain.handle('hue:cmd', (_e, cmd) => {
  if (!cmd || typeof cmd.addr !== 'string') return
  hueStart()
  const { addr, on, bri, ct } = cmd
  hue.stdin.write(JSON.stringify({ addr, on, bri, ct }) + '\n')
})
app.on('will-quit', () => hue?.kill())

// S&P 500 from Cboe (15 min delay): fetched here because Cboe sends no CORS header for sandboxed widgets.
// The history file is 1.7 MB since 1975, so keep the last year and refetch it at most hourly.
const CBOE = 'https://cdn-api.cboe.com/api/global/delayed_quotes'
let spxHistory = null
let spxHistoryAt = 0
async function cboe(p) {
  const r = await fetch(`${CBOE}/${p}`)
  if (!r.ok) throw new Error(`Cboe HTTP ${r.status}`)
  return (await r.json()).data
}
ipcMain.handle('spx:get', async () => {
  if (!spxHistory || Date.now() - spxHistoryAt > 3600e3) {
    const rows = await cboe('charts/historical/_SPX.json')
    spxHistory = rows.slice(-260).map((d) => ({ date: d.date, close: +d.close }))
    spxHistoryAt = Date.now()
  }
  return { quote: await cboe('quotes/_SPX.json'), history: spxHistory }
})

// Video/audio download with yt-dlp, same options as reclip (github.com/averygan/reclip), saved to Downloads.
// Done here because the sandboxed widget can neither run yt-dlp nor trigger a download. Needs ffmpeg on PATH.
ipcMain.handle('dl:get', (_e, url, audio) => {
  if (!/^https?:\/\/\S+$/.test(url)) throw new Error('Lien invalide')
  const fmt = audio ? ['-x', '--audio-format', 'mp3'] : ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4']
  const args = ['-m', 'yt_dlp', '--no-playlist', '--js-runtimes', 'node','-P', app.getPath('downloads'), '-o', '%(title)s.%(ext)s',
    '--print', 'after_move:filepath', ...fmt, '--', url]
  return new Promise((resolve, reject) => {
    const p = spawn('python', args, { windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } })
    let out = ''
    let err = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (err += d))
    p.on('error', reject)
    p.on('close', (code) =>
      code ? reject(new Error(err.trim().split('\n').pop() || `yt-dlp code ${code}`)) : resolve(path.basename(out.trim())),
    )
  })
})

// eBay Browse API (EBAY_FR), app token from EBAY_APP_ID / EBAY_CERT_ID in .env: secrets stay out of the widget.
// SBX- keys only work on the sandbox host (prod answers 401).
const ebayHost = () => (/^SBX-/.test(process.env.EBAY_CERT_ID || '') ? 'https://api.sandbox.ebay.com' : 'https://api.ebay.com')
let ebayToken = null
let ebayTokenEnd = 0
async function ebayAuth() {
  if (ebayToken && Date.now() < ebayTokenEnd) return ebayToken
  const { EBAY_APP_ID: id, EBAY_CERT_ID: secret } = process.env
  if (!id || !secret) throw new Error('EBAY_APP_ID / EBAY_CERT_ID absents du .env de Jarvis')
  const r = await fetch(ebayHost() + '/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
  })
  if (!r.ok) throw new Error(`eBay OAuth HTTP ${r.status}`)
  const j = await r.json()
  ebayToken = j.access_token
  ebayTokenEnd = Date.now() + (j.expires_in - 60) * 1e3
  return ebayToken
}
// eBay.fr only (user choice). Add EBAY_DE, EBAY_IT... here to merge other euro sites again.
// The FR context makes shipping costs those of a delivery to France.
const EBAY_MARKETS = ['EBAY_FR']
// Continental Europe seller countries (no GB, IE, CY, MT, IS).
const EBAY_COUNTRIES = new Set('AD AT BE BG CH CZ DE DK EE ES FI FR GR HR HU IT LI LT LU LV MC NL NO PL PT RO SE SI SK SM'.split(' '))
const money = (m) => m && `${m.value} ${m.currency === 'EUR' ? '€' : m.currency}`
ipcMain.handle('ebay:search', async (_e, q) => {
  const token = await ebayAuth()
  const path = '/buy/browse/v1/item_summary/search?limit=100&filter=deliveryCountry:FR,itemLocationRegion:CONTINENTAL_EUROPE&q=' + encodeURIComponent(String(q).slice(0, 200))
  const res = await Promise.allSettled(EBAY_MARKETS.map(async (mk) => {
    const r = await fetch(ebayHost() + path, {
      headers: { Authorization: 'Bearer ' + token, 'X-EBAY-C-MARKETPLACE-ID': mk, 'X-EBAY-C-ENDUSERCTX': 'contextualLocation=country%3DFR' },
    })
    if (!r.ok) throw new Error(`eBay HTTP ${r.status}`)
    return (await r.json()).itemSummaries || []
  }))
  const lists = res.filter((x) => x.status === 'fulfilled').map((x) => x.value)
  if (!lists.length) throw res[0].reason
  // Round-robin so every site's best matches come first; same item can show on several sites.
  const seen = new Set()
  const out = []
  for (let n = 0; lists.some((l) => n < l.length); n++) {
    for (const i of lists.map((l) => l[n])) {
      if (!i || seen.has(i.itemId) || !EBAY_COUNTRIES.has(i.itemLocation?.country)) continue
      seen.add(i.itemId)
      const ship = i.shippingOptions?.[0]?.shippingCost
      out.push({
        title: i.title, price: money(i.price), image: i.image?.imageUrl, url: i.itemWebUrl, country: i.itemLocation.country,
        shipping: !ship ? 'port ?' : +ship.value === 0 ? 'port gratuit' : '+ ' + money(ship) + ' port',
      })
    }
  }
  return out
})
// The sandboxed widget can't open popups; only eBay item pages get through.
ipcMain.handle('ebay:open', (_e, url) => {
  if (/^https:\/\/(www|sandbox)\.ebay\.[a-z.]+\//.test(url)) eShell.openExternal(url)
})

// Google Calendar: fetched here because the private iCal URL is a secret and Google sends no CORS header.
ipcMain.handle('gcal:get', async () => {
  if (!process.env.GCAL_ICS_URL) throw new Error('GCAL_ICS_URL absent du .env de Jarvis')
  const r = await fetch(process.env.GCAL_ICS_URL)
  if (!r.ok) throw new Error(`Google Agenda HTTP ${r.status}`)
  const from = new Date()
  from.setHours(0, 0, 0, 0)
  return agenda(await r.text(), from, new Date(+from + 7 * 864e5))
})

// GitHub commits: fetched here so GITHUB_TOKEN (.env) never reaches the widget.
// Falls back to the default branch when the local one isn't pushed yet.
ipcMain.handle('github:commits', async (_e, repo, branch) => {
  if (!process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN absent du .env de Jarvis')
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(repo))) throw new Error('Repo GitHub invalide')
  const base = `https://api.github.com/repos/${repo}/commits?per_page=30`
  const get = (url) => fetch(url, { headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } })
  let r = await get(branch ? `${base}&sha=${encodeURIComponent(branch)}` : base)
  const unpushed = !!branch && (r.status === 404 || r.status === 422)
  if (unpushed) r = await get(base)
  if (!r.ok) throw new Error(`GitHub : erreur ${r.status}`)
  const commits = (await r.json()).map((c) => ({ sha: c.sha, message: c.commit.message, author: c.commit.author.name, date: c.commit.author.date }))
  return { commits, unpushed }
})

// Tells the tree widget when a file or folder is created, deleted or renamed in the open repo.
// 'rename' only: content edits ('change') don't alter the tree. Debounced: a git checkout or npm install fires thousands.
let rootWatcher = null
let fsChangedTimer = null
function watchRoot() {
  rootWatcher?.close()
  rootWatcher = null
  if (!root) return
  try {
    rootWatcher = watch(root, { recursive: true }, (ev, f) => {
      if (ev !== 'rename' || (f && f.split(path.sep).some((p) => IGNORED.has(p)))) return
      clearTimeout(fsChangedTimer)
      fsChangedTimer = setTimeout(() => win?.webContents.send('fs:changed'), 300)
    })
    rootWatcher.on('error', (err) => console.error('[watch]', err.message)) // e.g. repo folder deleted
  } catch (err) {
    console.error('[watch]', err.message)
  }
}

ipcMain.handle('fs:list', async (_e, dir) => {
  if (!root || !isInside(root, dir)) throw new Error('Path outside the open repo')
  const entries = await fs.readdir(dir, { withFileTypes: true })
  return entries
    .filter((e) => !IGNORED.has(e.name))
    .map((e) => ({ name: e.name, path: path.join(dir, e.name), dir: e.isDirectory() }))
    .sort((a, b) => b.dir - a.dir || a.name.localeCompare(b.name))
})

// Text editor widget: same repo-only guard as fs:list.
ipcMain.handle('fs:read', async (_e, file) => {
  if (!root || !isInside(root, file)) throw new Error('Path outside the open repo')
  if ((await fs.stat(file)).size > 2e6) throw new Error('Fichier trop gros (> 2 Mo)')
  return fs.readFile(file, 'utf8')
})

ipcMain.handle('fs:write', (_e, file, text) => {
  if (!root || !isInside(root, file)) throw new Error('Path outside the open repo')
  if (typeof text !== 'string') throw new Error('Text expected')
  return fs.writeFile(file, text, 'utf8')
})

ipcMain.handle('widgets:list', async () => {
  await fs.mkdir(WIDGETS_DIR, { recursive: true })
  return (await fs.readdir(WIDGETS_DIR)).filter((f) => f.endsWith('.html'))
})

// basename blocks ../ escapes from the renderer
ipcMain.handle('widgets:read', (_e, name) => {
  const file = path.basename(name)
  if (!file.endsWith('.html')) throw new Error('Not a widget file')
  return fs.readFile(path.join(WIDGETS_DIR, file), 'utf8')
})

// Python venv with openwakeword + sounddevice; kept outside the repo (pip breaks on Windows long paths).
const VOICE_PYTHON = path.join(os.homedir(), '.jarvis', 'voice-env', 'Scripts', 'python.exe')
const AWAKE_MS = 8000 // after "Jarvis" alone, how long the next phrase counts as the command
let awakeTimer = null

function sendCommand(text) {
  // Simple commands (Spotify, project start/stop, stopwatch, widgets) run here: Claude would spend tokens on them.
  const widgets = require('node:fs').readdirSync(WIDGETS_DIR).filter((f) => f.endsWith('.html'))
  const local = localIntent(text, widgets)
  if (local) {
    if (local.media) mediaCmd(local.media)
    else if (local.widget) win?.webContents.send('widget:cmd', local.widget)
    else if (local.run === 'start') runStart().catch((e) => sendRun({ log: { name: 'jarvis', text: e.message } }))
    else if (local.run === 'stop') runStop()
    else if (local.lights) {
      hueStart()
      const pct = typeof local.lights === 'number' ? local.lights : null
      const cmd = pct ? { addr: 'all', on: true, bri: Math.max(1, Math.round(pct * 2.54)) } : { addr: 'all', on: local.lights === 'on' }
      hue.stdin.write(JSON.stringify(cmd) + '\n')
    }
    // chrono goes to the renderer, which posts it to the widgets
    return win?.webContents.send('voice:event', { type: 'cmd', text, chrono: local.chrono })
  }
  if (term) {
    term.write(text)
    // separate Enter so Claude Code's TUI submits instead of treating it as pasted text
    setTimeout(() => term?.write('\r'), 150)
  }
  win?.webContents.send('voice:event', { type: 'cmd', text })
}

// A phrase is for Jarvis if it starts with "Jarvis", or follows a lone "Jarvis" within AWAKE_MS.
function onPhrase(text) {
  const rest = splitWake(text)
  if (rest === null && !awakeTimer) return
  clearTimeout(awakeTimer)
  awakeTimer = null
  const cmd = rest ?? text
  if (cmd) return sendCommand(cmd)
  win?.webContents.send('voice:event', { type: 'wake' })
  awakeTimer = setTimeout(() => {
    awakeTimer = null
    win?.webContents.send('voice:event', { type: 'sleep' })
  }, AWAKE_MS)
}

// Voice: voice.py sends every spoken phrase as a wav, Whisper transcribes it, onPhrase keeps the ones for Jarvis.
function startVoice() {
  whisper.start() // load the model now so the first command isn't slow
  const p = spawn(VOICE_PYTHON, [path.join(SCRIPTS_DIR, 'voice.py')], {
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  })
  p.on('error', (err) => console.error('[voice]', err.message)) // e.g. venv missing; 'exit' still fires
  readline.createInterface({ input: p.stdout }).on('line', (line) => {
    let ev
    try {
      ev = JSON.parse(line)
    } catch {
      return
    }
    if (ev.type === 'utterance') transcribe(ev.wav).then((text) => onPhrase(cleanTranscript(text ?? '')))
    // Early peek: only lights the orb; the full phrase still goes through onPhrase.
    if (ev.type === 'wake')
      transcribe(ev.wav).then((text) => {
        if (splitWake(cleanTranscript(text ?? '')) !== null) win?.webContents.send('voice:event', { type: 'wake' })
      })
  })
  p.stderr.on('data', (d) => console.error('[voice]', String(d)))
  p.on('exit', () => {
    if (voice === p) voice = null
    win?.webContents.send('voice:event', { type: 'off' })
  })
  voice = p
}

// on: true/false switches the listener, undefined only reads the state.
ipcMain.handle('voice:set', (_e, on) => {
  if (on === true && !voice) startVoice()
  if (on === false && voice) {
    voice.kill()
    voice = null
  }
  return !!voice
})

// Local run of the open repo: one `npm run <script>` per folder found by findDevScripts, keyed by folder name.
const running = new Map()
const sendRun = (ev) => win?.webContents.send('run:event', ev)
const sendRunning = () => sendRun({ running: [...running.keys()] })
// npm runs through a shell, so kill the whole tree (shell, npm, node/vite) or the ports stay taken.
const killTree = (p) => spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true })

async function runStart() {
  if (!root) throw new Error('Aucun repo ouvert')
  const targets = await findDevScripts(root)
  if (!targets.length) throw new Error('Aucun script dev ou start trouvé dans le repo')
  for (const t of targets) {
    if (running.has(t.name)) continue
    const p = spawn('npm', ['run', t.script], { cwd: t.dir, shell: true, windowsHide: true, env: process.env })
    const log = (d) => sendRun({ log: { name: t.name, text: String(d) } })
    p.stdout.on('data', log)
    p.stderr.on('data', log)
    p.on('exit', (code) => {
      if (running.get(t.name) === p) running.delete(t.name)
      log(`[arrêté, code ${code}]\n`)
      sendRunning()
    })
    running.set(t.name, p)
    log(`> npm run ${t.script}  (${t.dir})\n`)
  }
  sendRunning()
}
const runStop = () => {
  for (const p of running.values()) killTree(p)
}

ipcMain.handle('run:start', runStart)
ipcMain.handle('run:stop', runStop)

ipcMain.handle('run:status', () => [...running.keys()])

// Empty reads are skipped without deleting: the watcher can fire before Claude's write lands.
async function consumeUiCmds() {
  let text
  try {
    text = await fs.readFile(UI_CMD_FILE, 'utf8')
    if (!text.trim()) return
    await fs.unlink(UI_CMD_FILE)
  } catch {
    return // already consumed by an earlier event
  }
  for (const c of parseUiCmds(text)) {
    if (c.action !== 'run') win?.webContents.send('widget:cmd', c)
    else if (c.name === 'start') runStart().catch((e) => sendRun({ log: { name: 'jarvis', text: e.message } }))
    else if (c.name === 'stop') runStop()
  }
}

const toggleFullScreen = () => win?.setFullScreen(!win.isFullScreen())
ipcMain.on('win:fullscreen', toggleFullScreen)
ipcMain.on('win:ctl', (_e, action) => {
  if (action === 'min') win?.minimize()
  if (action === 'max') win?.isMaximized() ? win.unmaximize() : win?.maximize()
  if (action === 'close') win?.close()
})

ipcMain.on('pty:input', (_e, d) => term?.write(d))
ipcMain.on('pty:resize', (_e, cols, rows) => term?.resize(cols, rows))

// Plain PowerShell for the terminal-pc.html widget, separate from the Claude pty; survives widget reloads.
let shell = null
let shellBuf = ''
ipcMain.handle('shell:start', (_e, cols, rows) => {
  if (shell) {
    shell.resize(cols, rows)
    return shellBuf
  }
  const t = pty.spawn('powershell.exe', ['-NoLogo'], { name: 'xterm-256color', cols, rows, cwd: os.homedir(), env: process.env })
  shellBuf = ''
  t.onData((d) => {
    shellBuf = (shellBuf + d).slice(-SCROLLBACK_MAX)
    win?.webContents.send('shell:data', d)
  })
  t.onExit(() => {
    if (shell === t) shell = null
    win?.webContents.send('shell:data', '\r\n[session terminée, recharge le widget]\r\n')
  })
  shell = t
  return ''
})
ipcMain.on('shell:input', (_e, d) => shell?.write(d))
ipcMain.on('shell:resize', (_e, cols, rows) => shell?.resize(cols, rows))

// Touch emulation for the Preview's phone mode; the webview is remounted on toggle, so it is never turned off.
ipcMain.handle('preview:touch', async (_e, id) => {
  const wc = webContents.fromId(id)
  if (!wc || wc.debugger.isAttached()) return
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, deviceScaleFactor: 3, mobile: true })
  wc.reload() // so the page sees touch support from its first script
})

// Mouse-as-touch only while the pointer is over the webview: its round cursor otherwise sticks to the whole window.
ipcMain.handle('preview:touch-mouse', async (_e, id, enabled) => {
  const wc = webContents.fromId(id)
  if (!wc || !wc.debugger.isAttached()) return
  await wc.debugger.sendCommand('Emulation.setEmitTouchEventsForMouse', { enabled, configuration: 'mobile' })
})

// Preview password manager: { origin: { user: encrypted password (base64) } }, encrypted with safeStorage (DPAPI on Windows).
// The renderer only sees usernames; filling and capturing run in the webview from here.
const CREDS_FILE = path.join(app.getPath('userData'), 'preview-creds.json')
const readCreds = () => fs.readFile(CREDS_FILE, 'utf8').then(JSON.parse).catch(() => ({}))
const writeCreds = (c) => fs.writeFile(CREDS_FILE, JSON.stringify(c, null, 2))
const originOf = (wc) => { try { return new URL(wc.getURL()).origin } catch { return null } }
// Login field = the last visible text/email input placed before the password field, in its form (or the page).
const FIND_FIELDS = `
  const pass = [...document.querySelectorAll('input[type=password]')].find((el) => el.offsetParent) ?? null;
  const scope = pass?.form ?? document;
  const user = pass && [...scope.querySelectorAll('input[type=email],input[type=text],input:not([type])')]
    .filter((el) => el.offsetParent && (el.compareDocumentPosition(pass) & Node.DOCUMENT_POSITION_FOLLOWING)).pop();`

ipcMain.handle('creds:list', async (_e, id) => {
  const wc = webContents.fromId(id)
  const origin = wc && originOf(wc)
  return origin ? Object.keys((await readCreds())[origin] ?? {}) : []
})

ipcMain.handle('creds:capture', async (_e, id) => {
  const wc = webContents.fromId(id)
  const origin = wc && originOf(wc)
  if (!origin) return 'Page introuvable'
  if (!safeStorage.isEncryptionAvailable()) return 'Chiffrement indisponible'
  const got = await wc.executeJavaScript(`(() => { ${FIND_FIELDS} return pass && user ? { user: user.value, pass: pass.value } : null })()`)
  if (!got?.user || !got?.pass) return 'Remplis identifiant et mot de passe dans la page'
  const c = await readCreds()
  c[origin] = { ...c[origin], [got.user]: safeStorage.encryptString(got.pass).toString('base64') }
  await writeCreds(c)
  return ''
})

ipcMain.handle('creds:fill', async (_e, id, user) => {
  const wc = webContents.fromId(id)
  const enc = wc && (await readCreds())[originOf(wc)]?.[user]
  if (!enc) return
  const pass = safeStorage.decryptString(Buffer.from(enc, 'base64'))
  // Native setter + input event so React controlled inputs see the value.
  await wc.executeJavaScript(`(() => { ${FIND_FIELDS}
    const set = (el, v) => { if (!el) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) };
    set(user, ${JSON.stringify(user)}); set(pass, ${JSON.stringify(pass)});
  })()`)
})

ipcMain.handle('creds:delete', async (_e, id, user) => {
  const wc = webContents.fromId(id)
  const origin = wc && originOf(wc)
  const c = await readCreds()
  if (!c[origin]) return
  delete c[origin][user]
  await writeCreds(c)
})

app.whenReady().then(async () => {
  await fs.mkdir(WIDGETS_DIR, { recursive: true })
  // Skipped if the folder was moved or deleted since.
  const last = await fs.readFile(LAST_REPO_FILE, 'utf8').catch(() => '')
  if (last && (await fs.stat(last).catch(() => null))?.isDirectory()) root = last
  watchRoot()
  watch(WIDGETS_DIR, (_ev, f) => {
    if (f === path.basename(UI_CMD_FILE)) consumeUiCmds()
    else if (f?.endsWith('.html')) win?.webContents.send('widget:changed', f)
  })
  createWindow()
  startVoice()
  hueStart() // bulbs take seconds to connect; a voice command sent before that is dropped
})
app.on('window-all-closed', () => {
  term?.kill()
  shell?.kill()
  voice?.kill()
  media?.kill()
  for (const p of running.values()) killTree(p)
  whisper.stop()
  app.quit()
})
