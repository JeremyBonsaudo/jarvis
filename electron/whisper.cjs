const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('node:child_process')

// whisper.cpp b5454 builds in <jarvis>: CUDA 12.4 + large-v3-turbo first, CPU + small as fallback.
const ROOT = process.env.JARVIS_DATA || path.join(__dirname, '..') // set by main.cjs: %APPDATA%\jarvis in the .exe
const BUILDS = [
  { exe: path.join(ROOT, 'whisper-cuda', 'Release', 'whisper-server.exe'), model: path.join(ROOT, 'whisper', 'ggml-large-v3-turbo.bin') },
  { exe: path.join(ROOT, 'whisper', 'bin', 'Release', 'whisper-server.exe'), model: path.join(ROOT, 'whisper', 'ggml-small.bin') },
]
const URL = 'http://127.0.0.1:8178'
// Biases Whisper toward dev jargon it would otherwise spell phonetically ("vidjet").
const PROMPT = 'Commandes de développement : widget, Jarvis, Claude, React, TypeScript, Electron, Vite, npm, git, commit, push, API, terminal.'

let server = null
let ready = null

// Starts whisper-server once and keeps the model loaded, so each command is ~0.2 s instead of a full model load.
function start() {
  if (server) return ready
  const build = BUILDS.find((b) => fs.existsSync(b.exe) && fs.existsSync(b.model))
  if (!build) return (ready = Promise.resolve(false))
  server = spawn(build.exe, ['-m', build.model, '-l', 'fr', '--host', '127.0.0.1', '--port', '8178'], { windowsHide: true })
  server.on('error', (err) => console.error('[whisper]', err.message))
  server.on('exit', () => {
    server = null
    ready = null
  })
  ready = (async () => {
    for (let i = 0; i < 120 && server; i++) {
      if (await fetch(URL).then((r) => r.ok, () => false)) return true
      await new Promise((r) => setTimeout(r, 500))
    }
    return false
  })()
  return ready
}

function stop() {
  server?.kill()
}

// Resolves to Whisper's text, or null (no wav, server missing or failed) so the caller falls back.
async function transcribe(wav) {
  if (!wav) return null
  try {
    if (!(await start())) return null
    const form = new FormData()
    form.append('file', new Blob([fs.readFileSync(wav)]), 'command.wav')
    form.append('response_format', 'json')
    form.append('prompt', PROMPT)
    const res = await fetch(`${URL}/inference`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) })
    return (await res.json()).text ?? null
  } catch (err) {
    console.error('[whisper]', err.message)
    return null
  } finally {
    fs.rm(wav, () => {})
  }
}

// One line, no [Musique]/(rires) tags.
function cleanTranscript(text) {
  return text
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// "Jarvis" (or a spelling Whisper may produce) at the very start of the phrase, optionally after "hey"/"ok".
const WAKE = /^(?:(?:hey|hé|eh|ok|okay)[\s,]+)?(?:jarvis|jarvi|djarvis|jarvice|jarvisse)\b[\s,.!?:;-]*/i

// The text after the wake word ('' for "Jarvis" alone), or null when the phrase isn't addressed to Jarvis.
function splitWake(text) {
  const m = text.match(WAKE)
  return m ? text.slice(m[0].length) : null
}

module.exports = { start, stop, transcribe, cleanTranscript, splitWake }
