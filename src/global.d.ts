/// <reference types="vite/client" />
import 'react'

declare global {
  type Entry = { name: string; path: string; dir: boolean }

  interface Window {
    jarvis: {
      openRepo(cols: number, rows: number): Promise<string | null>
      githubRepo(): Promise<string | null>
      gitBranch(): Promise<string | null>
      claudeUsage(): Promise<
        | { usage: Record<string, { utilization: number; resets_at: string | null } | null> }
        | { usageError: string }
      >
      mediaNow(): Promise<{ title: string; artist: string; album: string; playing: boolean; art: string | null } | null>
      mediaCmd(cmd: 'toggle' | 'next' | 'prev'): Promise<void>
      hueNow(): Promise<{ lights: { addr: string; name: string; ok: boolean; on: boolean; bri: number; ct: number }[] } | null>
      hueCmd(cmd: { addr: string; on?: boolean; bri?: number; ct?: number }): Promise<void>
      spx(): Promise<{ quote: Record<string, number | string>; history: { date: string; close: number }[] }>
      gcal(): Promise<{ title: string; location?: string; start: string; end: string; allDay: boolean }[]>
      githubCommits(repo: string, branch: string | null): Promise<{ commits: { sha: string; message: string; author: string; date: string }[]; unpushed: boolean }>
      envList(): Promise<{ key: string; hint: string; set: boolean }[]>
      envSet(key: string, value: string): Promise<void>
      ebaySearch(q: string): Promise<{ title: string; price?: string; shipping: string; country: string; image?: string; url: string }[]>
      ebayOpen(url: string): Promise<void>
      download(url: string, audio: boolean): Promise<string>
      listDir(dir: string): Promise<Entry[]>
      readFile(file: string): Promise<string>
      writeFile(file: string, text: string): Promise<void>
      onFsChanged(cb: () => void): () => void
      listWidgets(): Promise<string[]>
      readWidget(name: string): Promise<string>
      ptyStart(cols: number, rows: number): Promise<{ root: string | null; scrollback: string }>
      toggleFullScreen(): void
      winCtl(action: 'min' | 'max' | 'close'): void
      ptyWrite(d: string): void
      ptyResize(cols: number, rows: number): void
      onPtyData(cb: (d: string) => void): () => void
      shellStart(cols: number, rows: number): Promise<string>
      shellWrite(d: string): void
      shellResize(cols: number, rows: number): void
      onShellData(cb: (d: string) => void): () => void
      onWidgetChanged(cb: (file: string) => void): () => void
      onWidgetCmd(cb: (c: { action: 'open' | 'close' | 'min'; name: string }) => void): () => void
      voiceSet(on?: boolean): Promise<boolean>
      runStart(): Promise<void>
      runStop(): Promise<void>
      runStatus(): Promise<string[]>
      previewTouch(webContentsId: number): Promise<void>
      previewTouchMouse(webContentsId: number, enabled: boolean): Promise<void>
      credsList(webContentsId: number): Promise<string[]>
      credsCapture(webContentsId: number): Promise<string>
      credsFill(webContentsId: number, user: string): Promise<void>
      credsDelete(webContentsId: number, user: string): Promise<void>
      onRun(cb: (ev: { running?: string[]; log?: { name: string; text: string } }) => void): () => void
      onVoice(cb: (ev: { type: 'wake' | 'cmd' | 'sleep' | 'off'; text?: string; chrono?: string }) => void): () => void
    }
  }
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { src?: string; useragent?: string }
    }
  }
}
