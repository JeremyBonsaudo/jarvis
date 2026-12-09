const test = require('node:test')
const assert = require('node:assert')
const { envKeys, setEnvVar } = require('../electron/envfile.cjs')

test('envKeys merges template hints with .env state', () => {
  const example = '# Copier en .env\n\n# Adresse iCal\nGCAL_ICS_URL=\n# Token GitHub\nGITHUB_TOKEN=\n'
  const env = 'GCAL_ICS_URL=https://x\nGITHUB_TOKEN=""\nOTHER=1\n'
  assert.deepStrictEqual(envKeys(example, env), [
    { key: 'GCAL_ICS_URL', hint: 'Adresse iCal', set: true },
    { key: 'GITHUB_TOKEN', hint: 'Token GitHub', set: false },
    { key: 'OTHER', hint: '', set: true },
  ])
})

test('setEnvVar replaces, appends and quotes', () => {
  assert.strictEqual(setEnvVar('A=1\nB=2\n', 'A', 'x'), 'A=x\nB=2\n')
  assert.strictEqual(setEnvVar('A=1\n', 'C', 'y'), 'A=1\nC=y\n')
  assert.strictEqual(setEnvVar('', 'C', 'y'), 'C=y\n')
  assert.strictEqual(setEnvVar('', 'C', 'a#b'), 'C="a#b"\n')
  assert.throws(() => setEnvVar('', 'bad key', 'x'))
  assert.throws(() => setEnvVar('', 'A', 'a\nb'))
})
