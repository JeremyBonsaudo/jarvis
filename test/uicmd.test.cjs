const test = require('node:test')
const assert = require('node:assert')
const { parseUiCmds } = require('../electron/uicmd.cjs')

test('parseUiCmds', () => {
  assert.deepStrictEqual(parseUiCmds('open horloge\r\nCLOSE terminal\n\nfoo bar\n'), [
    { action: 'open', name: 'horloge' },
    { action: 'close', name: 'terminal' },
  ])
  assert.deepStrictEqual(parseUiCmds('open ../../secret.html'), [{ action: 'open', name: 'secret.html' }])
  assert.deepStrictEqual(parseUiCmds('run start\nRUN stop'), [
    { action: 'run', name: 'start' },
    { action: 'run', name: 'stop' },
  ])
  assert.deepStrictEqual(parseUiCmds('min horloge'), [{ action: 'min', name: 'horloge' }])
  assert.deepStrictEqual(parseUiCmds(''), [])
})
