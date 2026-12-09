const path = require('node:path')

// True if p is root itself or inside it; blocks ../ escapes from the renderer.
function isInside(root, p) {
  const rel = path.relative(root, p)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel))
}

// "owner/name" of the origin remote in a .git/config text, or null if not on GitHub.
function githubRepo(gitConfig) {
  const origin = gitConfig.split(/^\[/m).find((s) => s.startsWith('remote "origin"'))
  const m = origin?.match(/url\s*=\s*\S*github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?\s*$/m)
  return m ? m[1] : null
}

module.exports = { isInside, githubRepo }
