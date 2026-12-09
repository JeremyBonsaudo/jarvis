import { useEffect, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react'

export type Rect = { x: number; y: number; w: number; h: number }

const KEY = 'jarvis.layout'
const TOP = 52 // keep headers below the top bar
let topZ = 10

function loadLayout(): Record<string, Rect> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

function saveRect(id: string, r: Rect) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadLayout(), [id]: r }))
  } catch {
    // layout just won't persist
  }
}

const MIN_KEY = 'jarvis.min'

function loadMin(): string[] {
  try {
    return JSON.parse(localStorage.getItem(MIN_KEY) ?? '[]')
  } catch {
    return []
  }
}

function saveMin(id: string, min: boolean) {
  try {
    const rest = loadMin().filter((m) => m !== id)
    localStorage.setItem(MIN_KEY, JSON.stringify(min ? [...rest, id] : rest))
  } catch {}
}

// Minimize/restore from a voice or .ui-cmd command. Saved first so a widget mounted afterwards starts in that state.
export function setWidgetMin(id: string, min: boolean) {
  saveMin(id, min)
  dispatchEvent(new CustomEvent('jarvis:min', { detail: { id, min } }))
}

export function resetLayout() {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(MIN_KEY)
    localStorage.removeItem('jarvis.open')
  } catch {}
  location.reload()
}

// Named layouts: a snapshot of the three keys above, restored by rewriting them and reloading like resetLayout.
const SAVED_KEY = 'jarvis.layouts'
const SNAPSHOT_KEYS = [KEY, MIN_KEY, 'jarvis.open']
type Snapshot = Record<string, string | null>

function loadSaved(): Record<string, Snapshot> {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '{}')
  } catch {
    return {}
  }
}

export const savedLayoutNames = () => Object.keys(loadSaved())

function writeSaved(all: Record<string, Snapshot>) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(all))
  } catch {}
}

export function saveNamedLayout(name: string) {
  writeSaved({ ...loadSaved(), [name]: Object.fromEntries(SNAPSHOT_KEYS.map((k) => [k, localStorage.getItem(k)])) })
}

export function deleteNamedLayout(name: string) {
  const { [name]: _, ...rest } = loadSaved()
  writeSaved(rest)
}

export function applyNamedLayout(name: string) {
  const snap = loadSaved()[name]
  if (!snap) return
  try {
    for (const k of SNAPSHOT_KEYS) snap[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, snap[k]!)
  } catch {}
  location.reload()
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

const SNAP = 12
// Offset that brings the closest of `mine` onto one of `targets`, or 0 if none is within SNAP px.
function snap(mine: number[], targets: number[]) {
  let best = 0
  let dist = SNAP + 1
  for (const m of mine)
    for (const t of targets)
      if (Math.abs(t - m) < dist) {
        dist = Math.abs(t - m)
        best = t - m
      }
  return best
}

// Closed built-ins stay mounted but hidden, so the terminal and preview keep their state.
export type WidgetCtl = { hidden?: boolean; onClose: () => void }

type Props = WidgetCtl & {
  id: string
  title: string
  initial: Rect
  actions?: ReactNode
  bare?: boolean
  children: ReactNode
}

export function Widget({ id, title, initial, actions, bare, hidden, onClose, children }: Props) {
  const [rect, setRect] = useState<Rect>(() => loadLayout()[id] ?? initial)
  const [z, setZ] = useState(() => ++topZ)
  const [min, setMin] = useState(() => loadMin().includes(id))
  const toggleMin = () => {
    setMin(!min)
    saveMin(id, !min)
  }
  useEffect(() => {
    const on = (e: Event) => {
      const { detail } = e as CustomEvent<{ id: string; min: boolean }>
      if (detail.id === id) setMin(detail.min)
    }
    addEventListener('jarvis:min', on)
    return () => removeEventListener('jarvis:min', on)
  }, [id])

  const startDrag = (mode: 'move' | 'resize') => (e: ReactPointerEvent) => {
    if (mode === 'move' && (e.target as HTMLElement).closest('button, input, form, .menu')) return
    e.preventDefault()
    const sx = e.clientX
    const sy = e.clientY
    const start = rect
    let last = start
    const self = (e.currentTarget as HTMLElement).closest('section')
    const others = [...document.querySelectorAll<HTMLElement>('section.widget')]
      .filter((el) => el !== self && el.style.display !== 'none')
      .map((el) => el.getBoundingClientRect())
    const xs = [0, innerWidth, ...others.flatMap((r) => [r.left, r.right])]
    const ys = [TOP, innerHeight, ...others.flatMap((r) => [r.top, r.bottom])]
    // webviews swallow pointer events, so disable them while dragging
    document.body.classList.add('dragging')

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx
      const dy = ev.clientY - sy
      if (mode === 'move') {
        const x = start.x + dx
        const y = start.y + dy
        last = {
          ...start,
          x: clamp(x + snap([x, x + start.w], xs), 80 - start.w, innerWidth - 80),
          y: clamp(y + snap([y, y + start.h], ys), TOP, innerHeight - 30),
        }
      } else {
        const r = start.x + start.w + dx
        const b = start.y + start.h + dy
        last = {
          ...start,
          w: Math.max(220, r + snap([r], xs) - start.x),
          h: Math.max(140, b + snap([b], ys) - start.y),
        }
      }
      setRect(last)
    }
    const up = () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      document.body.classList.remove('dragging')
      saveRect(id, last)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  }

  return (
    <section
      className={'widget' + (bare && !min ? ' bare' : '')}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: min ? undefined : rect.h, zIndex: z, display: hidden ? 'none' : undefined }}
      onPointerDownCapture={() => setZ(++topZ)}
    >
      <header onPointerDown={startDrag('move')} onDoubleClick={(e) => !(e.target as HTMLElement).closest('button, input, form') && toggleMin()}>
        <i className="dot" />
        <span className="title">{title}</span>
        {!min && actions}
        <button className="close minimize" onClick={toggleMin} title={min ? 'Agrandir' : 'Réduire'}>{min ? '▢' : '–'}</button>
        <button className="close" onClick={onClose} title="Fermer">×</button>
      </header>
      {/* hidden, not unmounted, so the terminal and preview keep their state */}
      <div className="body" style={min ? { display: 'none' } : undefined}>{children}</div>
      {!min && <div className="resize" onPointerDown={startDrag('resize')} />}
    </section>
  )
}
