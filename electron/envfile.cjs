// Read/patch .env text for the "Clés" menu. Values never leave the main process; only keys, hints and set/unset do.
const LINE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/

// [{ key, hint, set }] from a template (.env.example, gives hints) merged with the real .env (gives set/unset).
function envKeys(example, env) {
  const out = new Map()
  const scan = (text, fromEnv) => {
    let hint = []
    for (const l of text.split(/\r?\n/)) {
      const m = l.match(LINE)
      if (m) {
        const cur = out.get(m[1]) ?? { key: m[1], hint: hint.join(' '), set: false }
        if (fromEnv) cur.set = m[2].trim().replace(/^(["'])(.*)\1$/, '$2') !== ''
        out.set(m[1], cur)
        hint = []
      } else hint = l.trim().startsWith('#') ? [...hint, l.trim().replace(/^#\s*/, '')] : []
    }
  }
  scan(example, false)
  scan(env, true)
  return [...out.values()]
}

// .env text with key set to value (line replaced in place, or appended).
function setEnvVar(text, key, value) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new Error('Nom de variable invalide')
  if (/[\r\n]/.test(value)) throw new Error('Valeur sur une seule ligne')
  // Unquoted, # starts a comment and edge spaces are trimmed by loadEnvFile.
  const v = /[#"'\s]/.test(value) ? (value.includes('"') ? `'${value}'` : `"${value}"`) : value
  const lines = text.split(/\r?\n/)
  const i = lines.findIndex((l) => l.match(LINE)?.[1] === key)
  if (i >= 0) lines[i] = `${key}=${v}`
  else {
    if (lines.length && lines[lines.length - 1] === '') lines.pop()
    lines.push(`${key}=${v}`, '')
  }
  return lines.join('\n')
}

module.exports = { envKeys, setEnvVar }
