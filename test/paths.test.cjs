const test = require('node:test')
const assert = require('node:assert')
const { isInside, githubRepo } = require('../electron/paths.cjs')

test('isInside', () => {
  const root = 'C:\\repo'
  assert.ok(isInside(root, 'C:\\repo'))
  assert.ok(isInside(root, 'C:\\repo\\src\\a.ts'))
  assert.ok(isInside(root, 'C:\\repo\\..hidden'))
  assert.ok(!isInside(root, 'C:\\repo\\..\\secret'))
  assert.ok(!isInside(root, 'C:\\other'))
  assert.ok(!isInside(root, 'D:\\repo'))
})

test('githubRepo', () => {
  const cfg = (url) => `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`
  assert.strictEqual(githubRepo(cfg('https://github.com/a/b.git')), 'a/b')
  assert.strictEqual(githubRepo(cfg('git@github.com:a/b-c.d')), 'a/b-c.d')
  assert.strictEqual(githubRepo(cfg('https://gitlab.com/a/b.git')), null)
  assert.strictEqual(githubRepo('[remote "upstream"]\n\turl = https://github.com/x/y\n'), null)
  assert.strictEqual(githubRepo(''), null)
})
