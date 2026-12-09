import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import {
  Widget,
  applyNamedLayout,
  deleteNamedLayout,
  resetLayout,
  saveNamedLayout,
  savedLayoutNames,
  setWidgetMin,
  type WidgetCtl,
} from './Widget'
import { Orb } from './Orb'

let xterm: Terminal | null = null

const OPEN_KEY = 'jarvis.open'
const BUILTINS: Record<string, string> = { orb: 'Jarvis', tree: 'Arborescence', preview: 'Preview', terminal: 'Claude Code' }
const CUSTOM = 'custom:'
const EDITOR = 'editor.html'

function loadOpen(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? 'null') ?? Object.keys(BUILTINS)
  } catch {
    return Object.keys(BUILTINS)
  }
}

export default function App() {
  const [root, setRoot] = useState<string | null>(null)
  const [open, setOpen] = useState(loadOpen)
  const [editPath, setEditPath] = useState<string | null>(null)

  // Functional so the widget:cmd listener, subscribed once, never sees a stale list.
  const updateOpen = (fn: (prev: string[]) => string[]) =>
    setOpen((prev) => {
      const next = fn(prev)
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  const ctl = (id: string): WidgetCtl => ({
    hidden: !open.includes(id),
    onClose: () => updateOpen((o) => o.filter((x) => x !== id)),
  })

  // Jarvis (Claude) opens/closes widgets by name: a built-in id or a widgets/ file name.
  useEffect(
    () =>
      window.jarvis.onWidgetCmd(({ action, name }) => {
        const id = Object.hasOwn(BUILTINS, name) ? name : CUSTOM + name.replace(/(\.html)?$/, '.html')
        if (action !== 'close') setWidgetMin(id, action === 'min')
        updateOpen((o) => [...o.filter((x) => x !== id), ...(action !== 'close' ? [id] : [])])
      }),
    [],
  )

  const editFile = (p: string) => {
    setEditPath(p)
    setWidgetMin(CUSTOM + EDITOR, false)
    updateOpen((o) => [...o.filter((x) => x !== CUSTOM + EDITOR), CUSTOM + EDITOR])
  }

  const openRepo = async () => {
    const r = await window.jarvis.openRepo(xterm?.cols ?? 100, xterm?.rows ?? 30)
    if (!r) return
    setRoot(r)
    xterm?.focus()
  }

  return (
    <>
      <div className="scan" />
      <TopBar root={root} onOpen={openRepo} open={open} onAdd={(id) => updateOpen((o) => [...o, id])} />
      <Widget id="orb" title="Jarvis" bare initial={{ x: 300, y: 620, w: 380, h: 320 }} {...ctl('orb')}>
        <Orb />
      </Widget>
      <FileTree root={root} onOpen={openRepo} onEdit={editFile} {...ctl('tree')} />
      <Preview {...ctl('preview')} />
      <TerminalBox onRoot={setRoot} {...ctl('terminal')} />
      {open
        .filter((id) => id.startsWith(CUSTOM))
        .map((id, i) => <CustomWidget key={id} file={id.slice(CUSTOM.length)} index={i} root={root} editPath={editPath} {...ctl(id)} />)}
    </>
  )
}

function TopBar({ root, onOpen, open, onAdd }: { root: string | null; onOpen: () => void; open: string[]; onAdd: (id: string) => void }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="topbar">
      <div className="logo">J.A.R.V.I.S</div>
      <div className="clock">
        {now.toLocaleTimeString('fr-FR')}
        <small>{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
      </div>
      <div className="right">
        <span className="repo">{root ?? 'Jarvis (aucun repo)'}</span>
        <MicButton />
        <AddMenu open={open} onAdd={onAdd} />
        <button onClick={onOpen}>Ouvrir repo</button>
        <LayoutMenu />
        <EnvMenu />
        <button onClick={() => window.jarvis.toggleFullScreen()} title="Plein écran (F11)">⛶</button>
        <div className="winctl">
          <button onClick={() => window.jarvis.winCtl('min')} title="Réduire">─</button>
          <button onClick={() => window.jarvis.winCtl('max')} title="Agrandir / restaurer">▢</button>
          <button className="quit" onClick={() => window.jarvis.winCtl('close')} title="Quitter Jarvis">✕</button>
        </div>
      </div>
    </div>
  )
}

function MicButton() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    window.jarvis.voiceSet().then(setOn)
    return window.jarvis.onVoice((ev) => ev.type === 'off' && setOn(false))
  }, [])
  return (
    <button onClick={async () => setOn(await window.jarvis.voiceSet(!on))} title="Dis « Jarvis » puis ta commande">
      {on ? '🎙 Voix ON' : '🎙 Voix OFF'}
    </button>
  )
}

// Lists closed built-ins plus the .html files in Jarvis's widgets/ folder.
function AddMenu({ open, onAdd }: { open: string[]; onAdd: (id: string) => void }) {
  const [show, setShow] = useState(false)
  const [files, setFiles] = useState<string[]>([])

  const toggle = async () => {
    if (!show) setFiles(await window.jarvis.listWidgets().catch(() => []))
    setShow(!show)
  }

  const items = [
    ...Object.entries(BUILTINS),
    ...files.map((f) => [CUSTOM + f, f.replace(/\.html$/, '')]),
  ].filter(([id]) => !open.includes(id))

  return (
    <div className="menu-wrap">
      <button onClick={toggle}>+ Widget</button>
      {show && (
        <div className="menu">
          {items.length ? (
            items.map(([id, title]) => (
              <button key={id} onClick={() => { onAdd(id); setShow(false) }}>
                {id.startsWith(CUSTOM) ? '◇ ' : '◆ '}
                {title}
              </button>
            ))
          ) : (
            <p>Tous les widgets sont ouverts.</p>
          )}
          <p className="menu-hint">
            Widgets perso : demande à Claude d'en créer un. Ils sont rangés dans <code>widgets/</code> de Jarvis.
          </p>
        </div>
      )}
    </div>
  )
}

// window.prompt is not available in Electron, hence the inline name field.
function LayoutMenu() {
  const [show, setShow] = useState(false)
  const [names, setNames] = useState<string[]>([])
  const [name, setName] = useState('')

  const refresh = () => setNames(savedLayoutNames())
  const save = () => {
    const n = name.trim()
    if (!n) return
    saveNamedLayout(n)
    setName('')
    refresh()
  }

  return (
    <div className="menu-wrap">
      <button onClick={() => { refresh(); setShow(!show) }}>Layouts</button>
      {show && (
        <div className="menu">
          {names.map((n) => (
            <div key={n} className="layout-row">
              <button onClick={() => applyNamedLayout(n)}>◆ {n}</button>
              <button onClick={() => { saveNamedLayout(n); refresh() }} title="Écraser avec l'écran actuel">⟳</button>
              <button onClick={() => { deleteNamedLayout(n); refresh() }} title="Supprimer">✕</button>
            </div>
          ))}
          {!names.length && <p>Aucun layout sauvegardé.</p>}
          <div className="layout-row">
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="Nom du layout" />
            <button onClick={save}>Sauver</button>
          </div>
          <button onClick={resetLayout}>Réinit. layout</button>
        </div>
      )}
    </div>
  )
}

// Sandboxed: no same-origin, so a widget cannot reach window.jarvis.
function CustomWidget({ file, index, root, editPath, ...ctl }: WidgetCtl & { file: string; index: number; root: string | null; editPath: string | null }) {
  const [html, setHtml] = useState('')
  const load = () => window.jarvis.readWidget(file).then(setHtml, (e) => setHtml(`<pre style="color:#f66">${e}</pre>`))
  useEffect(() => {
    load()
    return window.jarvis.onWidgetChanged((f) => f === file && load())
  }, [file])

  // Widgets persist through the parent: post {store: data} to save, {load: true} to get {stored: data} back.
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const key = 'jarvis.data.' + file
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return
      try {
        if ('store' in ev.data) localStorage.setItem(key, JSON.stringify(ev.data.store))
        if (ev.data.load) frame.current.contentWindow!.postMessage({ stored: JSON.parse(localStorage.getItem(key) ?? 'null') }, '*')
      } catch {}
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // Local run of the repo: post {run: 'start' | 'stop' | 'status'}; get {running: names} and {log: {name, text}} back.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.run) return
      const fail = (e: Error) => post({ log: { name: 'jarvis', text: e.message.replace(/^.*Error: /, '') + '\n' } })
      if (ev.data.run === 'start') window.jarvis.runStart().catch(fail)
      if (ev.data.run === 'stop') window.jarvis.runStop().catch(fail)
      if (ev.data.run === 'status') window.jarvis.runStatus().then((running) => post({ running }))
    }
    addEventListener('message', onMsg)
    const off = window.jarvis.onRun(post)
    return () => {
      removeEventListener('message', onMsg)
      off()
    }
  }, [file])

  // Claude plan limits: post {usage: true}; get {usage: data} or {usageError: message} back.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.usage) return
      window.jarvis.claudeUsage().then(post, (e: Error) => post({ usageError: e.message }))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // S&P 500: post {spx: true}; get {spx: {quote, history}} or {spxError: message} back.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.spx) return
      window.jarvis.spx().then((spx) => post({ spx }), (e: Error) => post({ spxError: e.message }))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // Google Calendar: post {gcal: true}; get {gcal: events of the next 7 days} or {gcalError: message} back.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.gcal) return
      window.jarvis.gcal().then((gcal) => post({ gcal }), (e: Error) => post({ gcalError: e.message }))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // GitHub: post {github: {repo, branch}}; get {github: {repo, branch, commits, unpushed}} or {githubError: message} back.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.github) return
      const { repo, branch } = ev.data.github
      window.jarvis.githubCommits(String(repo), branch ? String(branch) : null).then(
        (r) => post({ github: { repo, branch, ...r } }),
        (e: Error) => post({ githubError: e.message }),
      )
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // eBay: post {ebay: query}; get {ebay: items} or {ebayError: message} back. Post {ebayOpen: url} to open an item.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return
      if (ev.data?.ebayOpen) window.jarvis.ebayOpen(String(ev.data.ebayOpen))
      if (!ev.data?.ebay) return
      window.jarvis.ebaySearch(String(ev.data.ebay)).then((ebay) => post({ ebay }), (e: Error) => post({ ebayError: e.message }))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // Download: post {dl: {id, url, audio}}; get {dlDone: {id, name}} or {dlError: {id, message}} back.
  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.dl) return
      const { id, url, audio } = ev.data.dl
      window.jarvis.download(String(url), !!audio).then(
        (name) => post({ dlDone: { id, name } }),
        (e: Error) => post({ dlError: { id, message: e.message.replace(/^.*Error: /, '') } }),
      )
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // Spotify: post {media: true}; get {media: {title, artist, album, playing, art} | null} back.
  // Post {mediaCmd: 'toggle' | 'next' | 'prev'} to control playback.
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return
      if (['toggle', 'next', 'prev'].includes(ev.data?.mediaCmd)) window.jarvis.mediaCmd(ev.data.mediaCmd)
      if (!ev.data?.media) return
      window.jarvis.mediaNow().then((media) => frame.current?.contentWindow?.postMessage({ media }, '*'))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // Hue Bluetooth bulbs: post {hue: true}; get {hue: {lights} | null} back. Post {hueCmd: {addr | 'all', on?, bri?, ct?}}.
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return
      if (ev.data?.hueCmd) window.jarvis.hueCmd(ev.data.hueCmd)
      if (!ev.data?.hue) return
      window.jarvis.hueNow().then((hue) => frame.current?.contentWindow?.postMessage({ hue }, '*'))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // PC shell, only for terminal-pc.html (any other widget would get command execution): post {shell: {start: [cols, rows]} |
  // {input: string} | {resize: [cols, rows]}}; get {shellReplay: scrollback} for start, then {shellData: string}.
  // IPC keeps order: shellData received before shellReplay is already in it, so the widget drops it.
  useEffect(() => {
    if (file !== 'terminal-pc.html') return
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      const s = ev.source === frame.current?.contentWindow && ev.data?.shell
      if (!s) return
      if (s.start) window.jarvis.shellStart(s.start[0], s.start[1]).then((shellReplay) => post({ shellReplay }))
      if (typeof s.input === 'string') window.jarvis.shellWrite(s.input)
      if (s.resize) window.jarvis.shellResize(s.resize[0], s.resize[1])
    }
    addEventListener('message', onMsg)
    const off = window.jarvis.onShellData((shellData) => post({ shellData }))
    return () => {
      removeEventListener('message', onMsg)
      off()
    }
  }, [file])

  // Text editor, only for editor.html (any other widget would get repo write access): gets {editOpen: {path, text}}
  // for the file picked in the tree; post {editSave: {path, text}} to get {editSaved: path} or {editError: message}.
  const errMsg = (e: Error) => e.message.replace(/^.*Error: /, '')
  const sendEdit = () => {
    if (file !== EDITOR || !editPath) return
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    window.jarvis.readFile(editPath).then((text) => post({ editOpen: { path: editPath, text } }), (e) => post({ editError: errMsg(e) }))
  }
  useEffect(sendEdit, [editPath])
  useEffect(() => {
    if (file !== EDITOR) return
    const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
    const onMsg = (ev: MessageEvent) => {
      const s = ev.source === frame.current?.contentWindow && ev.data?.editSave
      if (!s) return
      window.jarvis.writeFile(s.path, s.text).then(() => post({ editSaved: s.path }), (e) => post({ editError: errMsg(e) }))
    }
    addEventListener('message', onMsg)
    return () => removeEventListener('message', onMsg)
  }, [file])

  // Stopwatch voice commands: widgets get {chrono: 'start' | 'pause' | 'lap' | 'reset'}.
  useEffect(
    () => window.jarvis.onVoice((ev) => ev.chrono && frame.current?.contentWindow?.postMessage({ chrono: ev.chrono }, '*')),
    [file],
  )

  // Widgets get {repo: "owner/name" | null, branch}: the open repo's GitHub origin and checked-out branch,
  // on load, on repo change and every 5 s (a checkout doesn't change root).
  const sendRepo = () =>
    Promise.all([window.jarvis.githubRepo(), window.jarvis.gitBranch()]).then(([repo, branch]) =>
      frame.current?.contentWindow?.postMessage({ repo, branch }, '*'),
    )
  useEffect(() => {
    sendRepo()
    const id = setInterval(sendRepo, 5000)
    return () => clearInterval(id)
  }, [root])

  return (
    <Widget
      id={CUSTOM + file}
      title={file.replace(/\.html$/, '')}
      initial={{ x: 340 + index * 30, y: 120 + index * 30, w: 420, h: 320 }}
      actions={<button onClick={load} title="Recharger">⟳</button>}
      {...ctl}
    >
      {/* Sandboxed iframes run out-of-process and never paint if mounted empty then filled: mount once html is ready, remount on change. */}
      {/* Appended (not prepended) so the widget's doctype stays first; hides scrollbars, wheel scroll still works. */}
      {html && <iframe key={html} ref={frame} sandbox="allow-scripts" srcDoc={html + '<style>*{scrollbar-width:none}::-webkit-scrollbar{display:none}</style>'} onLoad={() => { sendRepo(); sendEdit() }} />}
    </Widget>
  )
}

function FileTree({ root, onOpen, onEdit, ...ctl }: WidgetCtl & { root: string | null; onOpen: () => void; onEdit: (p: string) => void }) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [version, setVersion] = useState(0)

  const load = async (r: string) => {
    setEntries(await window.jarvis.listDir(r))
    setVersion((v) => v + 1) // remount nodes so expanded folders refetch
  }
  useEffect(() => {
    if (root) load(root)
  }, [root])

  // Auto refresh keeps expanded folders: no remount, each loaded node refetches on tick.
  const [tick, setTick] = useState(0)
  useEffect(() => window.jarvis.onFsChanged(() => setTick((t) => t + 1)), [])
  useEffect(() => {
    if (root && tick) window.jarvis.listDir(root).then(setEntries, () => {})
  }, [tick])

  return (
    <Widget
      id="tree"
      title="Arborescence"
      initial={{ x: 12, y: 60, w: 270, h: 880 }}
      actions={
        root && (
          <>
            <button onClick={onOpen} title="Changer de repo">📂</button>
            <button onClick={() => load(root)} title="Rafraîchir">⟳</button>
          </>
        )
      }
      {...ctl}
    >
      {root ? (
        <ul className="tree" key={version}>
          {entries.map((e) => <TreeNode key={e.path} e={e} root={root} tick={tick} onEdit={onEdit} />)}
        </ul>
      ) : (
        <div className="hint">
          <p>Aucun repo chargé. Claude tourne dans le dossier de Jarvis.</p>
          <button onClick={onOpen}>Ouvrir un repo</button>
        </div>
      )}
    </Widget>
  )
}

// Click a file to insert its @path into the Claude prompt; ✎ opens it in the editor widget.
function TreeNode({ e, root, tick, onEdit }: { e: Entry; root: string; tick: number; onEdit: (p: string) => void }) {
  const [open, setOpen] = useState(false)
  const [kids, setKids] = useState<Entry[] | null>(null)

  useEffect(() => {
    if (kids) window.jarvis.listDir(e.path).then(setKids, () => setKids(null))
  }, [tick])

  const click = async () => {
    if (!e.dir) {
      window.jarvis.ptyWrite('@' + e.path.slice(root.length + 1).replaceAll('\\', '/') + ' ')
      xterm?.focus()
      return
    }
    if (!kids) setKids(await window.jarvis.listDir(e.path))
    setOpen(!open)
  }

  return (
    <li>
      <div className={e.dir ? 'dir' : 'file'} onClick={click}>
        {e.dir ? (open ? '▾ ' : '▸ ') : '· '}
        {e.name}
        {!e.dir && <span className="edit" title="Éditer" onClick={(ev) => { ev.stopPropagation(); onEdit(e.path) }}>✎</span>}
      </div>
      {open && kids && (
        <ul>{kids.map((k) => <TreeNode key={k.path} e={k} root={root} tick={tick} onEdit={onEdit} />)}</ul>
      )}
    </li>
  )
}

type WebviewEl = HTMLElement & { reload(): void; openDevTools(): void; getWebContentsId(): number }

// Jarvis's .env (Google Agenda, GitHub, eBay keys...). Values are write-only: main never sends them back.
function EnvMenu() {
  const [show, setShow] = useState(false)
  const [keys, setKeys] = useState<{ key: string; hint: string; set: boolean }[]>([])
  const [vals, setVals] = useState<Record<string, string>>({})
  const [newKey, setNewKey] = useState('')
  const [msg, setMsg] = useState('')

  const refresh = () => window.jarvis.envList().then(setKeys).catch((e) => setMsg(String(e.message ?? e)))
  const save = async (key: string) => {
    try {
      await window.jarvis.envSet(key, vals[key] ?? '')
      setVals({ ...vals, [key]: '' })
      if (key === newKey.trim()) setNewKey('')
      setMsg(`${key} enregistrée`)
      refresh()
    } catch (e) {
      setMsg(String((e as Error).message).replace(/^.*Error: /, ''))
    }
  }
  const field = (key: string, placeholder: string) => (
    <input
      type="password"
      value={vals[key] ?? ''}
      onChange={(e) => setVals({ ...vals, [key]: e.target.value })}
      onKeyDown={(e) => e.key === 'Enter' && save(key)}
      placeholder={placeholder}
    />
  )

  return (
    <div className="menu-wrap">
      <button onClick={() => { setMsg(''); refresh(); setShow(!show) }} title="Variables d'environnement de Jarvis (.env)">🔐 Clés</button>
      {show && (
        <div className="menu env-menu">
          {keys.map((k) => (
            <div key={k.key} title={k.hint}>
              <p><code>{k.key}</code> {k.set ? '● définie' : '○ vide'}</p>
              {k.hint && <p>{k.hint}</p>}
              <div className="layout-row">
                {field(k.key, k.set ? 'Remplacer…' : 'Valeur')}
                <button onClick={() => save(k.key)}>OK</button>
              </div>
            </div>
          ))}
          <p>Autre variable</p>
          <div className="layout-row">
            <input value={newKey} onChange={(e) => setNewKey(e.target.value.toUpperCase())} placeholder="NOM_VARIABLE" />
            {field(newKey.trim(), 'Valeur')}
            <button onClick={() => newKey.trim() && save(newKey.trim())}>OK</button>
          </div>
          <p>{msg || 'Enregistré dans le .env de Jarvis, actif tout de suite.'}</p>
        </div>
      )}
    </div>
  )
}

const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

// Saved logins for the page shown in the Preview; passwords stay in the main process (see creds:* in main.cjs).
function Creds({ wv }: { wv: React.RefObject<WebviewEl | null> }) {
  const [show, setShow] = useState(false)
  const [users, setUsers] = useState<string[]>([])
  const [msg, setMsg] = useState('')
  const id = () => wv.current!.getWebContentsId()
  const refresh = () => window.jarvis.credsList(id()).then(setUsers)
  const save = async () => {
    const err = await window.jarvis.credsCapture(id())
    setMsg(err || 'Compte enregistré')
    refresh()
  }

  return (
    <div className="menu-wrap">
      <button onClick={() => { setMsg(''); refresh(); setShow(!show) }} title="Comptes enregistrés">🔑</button>
      {show && (
        <div className="menu">
          {users.map((u) => (
            <div key={u} className="layout-row">
              <button onClick={() => { window.jarvis.credsFill(id(), u); setShow(false) }} title="Remplir le formulaire">◆ {u}</button>
              <button onClick={() => window.jarvis.credsDelete(id(), u).then(refresh)} title="Supprimer">✕</button>
            </div>
          ))}
          {!users.length && <p>Aucun compte pour ce site.</p>}
          <button onClick={save}>Enregistrer le formulaire</button>
          <p>{msg || 'Remplis le formulaire de connexion de la page, puis enregistre.'}</p>
        </div>
      )}
    </div>
  )
}

function Preview(ctl: WidgetCtl) {
  const ref = useRef<WebviewEl>(null)
  const [url, setUrl] = useState('http://localhost:5173')
  const [input, setInput] = useState(url)
  const [phone, setPhone] = useState(false)
  const [up, setUp] = useState(false)

  // Mount the webview only once the server answers: a failed webview load logs an error in the main process.
  useEffect(() => {
    if (up) return
    let stop = false, timer = 0
    const probe = () => fetch(url, { mode: 'no-cors', cache: 'no-store' })
      .then(() => { if (!stop) setUp(true) })
      .catch(() => { if (!stop) timer = window.setTimeout(probe, 2000) })
    probe()
    return () => { stop = true; clearTimeout(timer) }
  }, [url, up])

  useEffect(() => {
    const wv = ref.current
    if (!wv) return
    // -3 = aborted by a new navigation, not a server failure
    const onFail = (ev: Event & { errorCode?: number; isMainFrame?: boolean }) => {
      if (ev.isMainFrame && ev.errorCode !== -3) setUp(false)
    }
    wv.addEventListener('did-fail-load', onFail)
    return () => wv.removeEventListener('did-fail-load', onFail)
  }, [up, phone])

  useEffect(() => {
    const wv = ref.current
    if (!phone || !wv) return
    const onReady = () => window.jarvis.previewTouch(wv.getWebContentsId())
    const onEnter = () => window.jarvis.previewTouchMouse(wv.getWebContentsId(), true)
    const onLeave = () => window.jarvis.previewTouchMouse(wv.getWebContentsId(), false)
    wv.addEventListener('dom-ready', onReady)
    wv.addEventListener('mouseenter', onEnter)
    wv.addEventListener('mouseleave', onLeave)
    return () => {
      wv.removeEventListener('dom-ready', onReady)
      wv.removeEventListener('mouseenter', onEnter)
      wv.removeEventListener('mouseleave', onLeave)
    }
  }, [phone, up])

  return (
    <Widget
      id="preview"
      title="Preview"
      initial={{ x: 294, y: 60, w: 760, h: 548 }}
      actions={
        <>
          <form onSubmit={(ev) => { ev.preventDefault(); setUrl(input); setUp(false) }}>
            <input value={input} onChange={(ev) => setInput(ev.target.value)} spellCheck={false} />
          </form>
          {up && <Creds wv={ref} />}
          <button onClick={() => setPhone(!phone)} title="Mode téléphone" style={phone ? { color: '#00e5ff', borderColor: '#00e5ff' } : undefined}>📱</button>
          <button onClick={() => ref.current?.reload()} title="Recharger">⟳</button>
          <button onClick={() => ref.current?.openDevTools()}>DevTools</button>
        </>
      }
      {...ctl}
    >
      {/* useragent is only read at load, so key forces a remount when toggling */}
      {!up ? (
        <div className="hint">
          <p>{url} ne répond pas. Nouvel essai toutes les 2 s…</p>
        </div>
      ) : <webview
        key={phone ? 'phone' : 'desktop'}
        ref={ref}
        src={url}
        useragent={phone ? PHONE_UA : undefined}
        style={phone ? { flex: '0 1 844px', width: 390, alignSelf: 'center' } : undefined}
      />}
    </Widget>
  )
}

function TerminalBox({ onRoot, ...ctl }: WidgetCtl & { onRoot: (root: string | null) => void }) {
  const el = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const term = new Terminal({
      fontFamily: 'Cascadia Code, Consolas, monospace',
      fontSize: 13,
      theme: { background: '#041019', foreground: '#c8f6ff', cursor: '#00e5ff', selectionBackground: '#0b4a57' },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el.current!)
    fit.fit()
    xterm = term

    // IPC keeps order: data received before the ptyStart reply is already in the replayed scrollback, so drop it.
    let replayed = false
    const offData = window.jarvis.onPtyData((d) => replayed && term.write(d))
    term.onData((d) => window.jarvis.ptyWrite(d))
    term.onResize(({ cols, rows }) => window.jarvis.ptyResize(cols, rows))
    window.jarvis.ptyStart(term.cols, term.rows).then((s) => {
      term.write(s.scrollback)
      replayed = true
      onRoot(s.root)
    })
    term.focus()
    const ro = new ResizeObserver(() => fit.fit())
    ro.observe(el.current!)

    return () => {
      offData()
      ro.disconnect()
      term.dispose()
      xterm = null
    }
  }, [])

  return (
    <Widget id="terminal" title="Claude Code" initial={{ x: 1066, y: 60, w: 520, h: 880 }} {...ctl}>
      <div className="term" ref={el} />
    </Widget>
  )
}
