const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('jarvis', {
  openRepo: (cols, rows) => ipcRenderer.invoke('repo:open', cols, rows),
  githubRepo: () => ipcRenderer.invoke('repo:github'),
  gitBranch: () => ipcRenderer.invoke('repo:branch'),
  claudeUsage: () => ipcRenderer.invoke('claude:usage'),
  mediaNow: () => ipcRenderer.invoke('media:now'),
  mediaCmd: (cmd) => ipcRenderer.invoke('media:cmd', cmd),
  hueNow: () => ipcRenderer.invoke('hue:now'),
  hueCmd: (cmd) => ipcRenderer.invoke('hue:cmd', cmd),
  spx: () =>ipcRenderer.invoke('spx:get'),
  gcal: () => ipcRenderer.invoke('gcal:get'),
  githubCommits: (repo, branch) => ipcRenderer.invoke('github:commits', repo, branch),
  envList: () => ipcRenderer.invoke('env:list'),
  envSet: (key, value) => ipcRenderer.invoke('env:set', key, value),
  ebaySearch: (q) => ipcRenderer.invoke('ebay:search', q),
  ebayOpen: (url) => ipcRenderer.invoke('ebay:open', url),
  download: (url, audio) => ipcRenderer.invoke('dl:get', url, audio),
  listDir: (dir) => ipcRenderer.invoke('fs:list', dir),
  readFile: (file) => ipcRenderer.invoke('fs:read', file),
  writeFile: (file, text) => ipcRenderer.invoke('fs:write', file, text),
  onFsChanged: (cb) => {
    const h = () => cb()
    ipcRenderer.on('fs:changed', h)
    return () => ipcRenderer.off('fs:changed', h)
  },
  listWidgets: () => ipcRenderer.invoke('widgets:list'),
  readWidget: (name) => ipcRenderer.invoke('widgets:read', name),
  ptyStart: (cols, rows) => ipcRenderer.invoke('pty:start', cols, rows),
  toggleFullScreen: () => ipcRenderer.send('win:fullscreen'),
  winCtl: (action) => ipcRenderer.send('win:ctl', action),
  ptyWrite: (d) => ipcRenderer.send('pty:input', d),
  ptyResize: (cols, rows) => ipcRenderer.send('pty:resize', cols, rows),
  runStart: () => ipcRenderer.invoke('run:start'),
  runStop: () => ipcRenderer.invoke('run:stop'),
  runStatus: () => ipcRenderer.invoke('run:status'),
  previewTouch: (id) => ipcRenderer.invoke('preview:touch', id),
  previewTouchMouse: (id, enabled) => ipcRenderer.invoke('preview:touch-mouse', id, enabled),
  credsList: (id) => ipcRenderer.invoke('creds:list', id),
  credsCapture: (id) => ipcRenderer.invoke('creds:capture', id),
  credsFill: (id, user) => ipcRenderer.invoke('creds:fill', id, user),
  credsDelete: (id, user) => ipcRenderer.invoke('creds:delete', id, user),
  onRun: (cb) => {
    const h = (_e, ev) => cb(ev)
    ipcRenderer.on('run:event', h)
    return () => ipcRenderer.off('run:event', h)
  },
  voiceSet: (on) => ipcRenderer.invoke('voice:set', on),
  onVoice: (cb) => {
    const h = (_e, ev) => cb(ev)
    ipcRenderer.on('voice:event', h)
    return () => ipcRenderer.off('voice:event', h)
  },
  onWidgetCmd: (cb) => {
    const h = (_e, c) => cb(c)
    ipcRenderer.on('widget:cmd', h)
    return () => ipcRenderer.off('widget:cmd', h)
  },
  onWidgetChanged: (cb) => {
    const h = (_e, f) => cb(f)
    ipcRenderer.on('widget:changed', h)
    return () => ipcRenderer.off('widget:changed', h)
  },
  onPtyData: (cb) => {
    const h = (_e, d) => cb(d)
    ipcRenderer.on('pty:data', h)
    return () => ipcRenderer.off('pty:data', h)
  },
  shellStart: (cols, rows) => ipcRenderer.invoke('shell:start', cols, rows),
  shellWrite: (d) => ipcRenderer.send('shell:input', d),
  shellResize: (cols, rows) => ipcRenderer.send('shell:resize', cols, rows),
  onShellData: (cb) => {
    const h = (_e, d) => cb(d)
    ipcRenderer.on('shell:data', h)
    return () => ipcRenderer.off('shell:data', h)
  },
})
