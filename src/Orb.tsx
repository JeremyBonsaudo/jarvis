import { useEffect, useRef, useState } from 'react'

const TAU = Math.PI * 2
const CYAN = '#00e5ff'

// Rings: radius (fraction of R), line width, segments, gap (rad), speed.
const RINGS = [
  { r: 0.84, w: 2, segs: 3, gap: 0.6, speed: -0.4 },
  { r: 0.72, w: 7, segs: 5, gap: 0.3, speed: 0.7 },
  { r: 0.6, w: 1.5, segs: 2, gap: 1.4, speed: -1.3 },
  { r: 0.3, w: 3, segs: 4, gap: 0.9, speed: 2.2 },
]

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, level: number) {
  ctx.clearRect(0, 0, w, h)
  const R = Math.min(w, h) * 0.44
  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.strokeStyle = CYAN
  ctx.shadowColor = CYAN
  ctx.shadowBlur = 6 + level * 24

  // tick ring
  ctx.lineWidth = 1
  ctx.globalAlpha = 0.45
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU + t * 0.12
    const len = i % 6 === 0 ? 12 : 5
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R)
    ctx.lineTo(Math.cos(a) * (R - len), Math.sin(a) * (R - len))
    ctx.stroke()
  }

  // segmented rings
  ctx.globalAlpha = 0.55 + level * 0.4
  for (const ring of RINGS) {
    ctx.lineWidth = ring.w
    for (let s = 0; s < ring.segs; s++) {
      const a = (s / ring.segs) * TAU + t * ring.speed
      ctx.beginPath()
      ctx.arc(0, 0, ring.r * R, a, a + TAU / ring.segs - ring.gap)
      ctx.stroke()
    }
  }

  // voice waveform ring
  ctx.lineWidth = 1.5
  ctx.globalAlpha = 0.9
  ctx.beginPath()
  const r0 = R * 0.46
  for (let i = 0; i <= 200; i++) {
    const a = (i / 200) * TAU
    const amp = R * 0.1 * (0.08 + level) * (Math.sin(a * 6 + t * 4) * 0.6 + Math.sin(a * 13 - t * 9) * 0.4)
    const x = Math.cos(a) * (r0 + amp)
    const y = Math.sin(a) * (r0 + amp)
    if (i) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.stroke()

  // core
  const cr = R * (0.17 + level * 0.1 + Math.sin(t * 2) * 0.01)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, cr)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.35, CYAN)
  g.addColorStop(1, 'rgba(0, 229, 255, 0)')
  ctx.globalAlpha = 1
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, cr, 0, TAU)
  ctx.fill()
  ctx.restore()
}

// Animates from Claude's terminal output rate: busier output = faster, brighter, bigger waves.
export function Orb() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [active, setActive] = useState(false)
  const [voice, setVoice] = useState('')

  useEffect(() => {
    let timer = 0
    const off = window.jarvis.onVoice((ev) => {
      clearTimeout(timer)
      if (ev.type === 'wake') setVoice("J'ÉCOUTE…")
      else if (ev.type === 'cmd') {
        setVoice(`« ${ev.text} »`)
        timer = window.setTimeout(() => setVoice(''), 4000)
      } else setVoice('')
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    const cv = ref.current!
    const ctx = cv.getContext('2d')!
    let bytes = 0
    let level = 0
    let t = 0
    let lastData = 0
    let wasActive = false
    let raf = 0

    const off = window.jarvis.onPtyData((d) => {
      bytes += d.length
      lastData = performance.now()
    })
    const fit = () => {
      const dpr = devicePixelRatio
      cv.width = cv.clientWidth * dpr
      cv.height = cv.clientHeight * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(cv)

    const frame = () => {
      const isActive = performance.now() - lastData < 700
      if (isActive !== wasActive) setActive((wasActive = isActive))
      level += (Math.min(1, bytes / 300) - level) * 0.08
      bytes = 0
      t += 0.016 * (1 + level * 3)
      draw(ctx, cv.clientWidth, cv.clientHeight, t, level)
      raf = requestAnimationFrame(frame)
    }
    frame()

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      off()
    }
  }, [])

  return (
    <div className="orb">
      <canvas ref={ref} />
      <div className={'orb-status' + (active || voice ? ' on' : '')}>{voice || (active ? 'TRAITEMENT' : 'EN VEILLE')}</div>
    </div>
  )
}
