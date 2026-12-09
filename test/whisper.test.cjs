const test = require('node:test')
const assert = require('node:assert')
const { cleanTranscript, splitWake } = require('../electron/whisper.cjs')

test('cleanTranscript', () => {
  assert.strictEqual(cleanTranscript(' Jarvis, lance les tests.\n'), 'Jarvis, lance les tests.')
  assert.strictEqual(cleanTranscript('Jarvis crée un widget [Musique]'), 'Jarvis crée un widget')
  assert.strictEqual(cleanTranscript('(rires)'), '')
})

test('splitWake', () => {
  assert.strictEqual(splitWake('Jarvis, lance les tests.'), 'lance les tests.')
  assert.strictEqual(splitWake('Hey Jarvis crée un widget'), 'crée un widget')
  assert.strictEqual(splitWake('Jarvis.'), '')
  assert.strictEqual(splitWake('Jarvis'), '')
  assert.strictEqual(splitWake("J'ai codé Jarvis hier."), null)
  assert.strictEqual(splitWake('Jarvisator est un mot'), null)
  assert.strictEqual(splitWake(''), null)
})
