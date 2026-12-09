const fs = require('node:fs/promises')
const path = require('node:path')

const SCRIPTS = ['dev', 'start']

async function devScript(dir) {
  const pkg = await fs.readFile(path.join(dir, 'package.json'), 'utf8').then(JSON.parse).catch(() => null)
  return SCRIPTS.find((s) => pkg?.scripts?.[s]) ?? null
}

// What "launch the project" runs: the root's dev (or start) script, else the one of each direct subfolder (e.g. backend/ + frontend/).
async function findDevScripts(root) {
  const own = await devScript(root)
  if (own) return [{ name: path.basename(root), dir: root, script: own }]
  const out = []
  for (const e of await fs.readdir(root, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === 'node_modules' || e.name.startsWith('.')) continue
    const dir = path.join(root, e.name)
    const script = await devScript(dir)
    if (script) out.push({ name: e.name, dir, script })
  }
  return out
}

module.exports = { findDevScripts }
