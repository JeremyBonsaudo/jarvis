const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { findDevScripts } = require('../electron/projects.cjs')

const pkg = (dir, scripts) => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts }))
}

test('findDevScripts: subfolders when the root has no script', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-'))
  pkg(path.join(root, 'backend'), { start: 'node a', dev: 'node --watch a' })
  pkg(path.join(root, 'frontend'), { dev: 'vite' })
  pkg(path.join(root, 'lib'), { build: 'tsc' })
  pkg(path.join(root, 'node_modules', 'x'), { dev: 'x' })
  const found = await findDevScripts(root)
  assert.deepStrictEqual(found.map((f) => [f.name, f.script]), [['backend', 'dev'], ['frontend', 'dev']])
})

test('findDevScripts: root script wins', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-'))
  pkg(root, { start: 'node .' })
  pkg(path.join(root, 'web'), { dev: 'vite' })
  const found = await findDevScripts(root)
  assert.deepStrictEqual(found.map((f) => [f.dir, f.script]), [[root, 'start']])
})
