// Draws build/icon.png (1024 px) from a frozen frame of the Jarvis orb (src/Orb.tsx), with thicker
// strokes so it still reads at 16-32 px. electron-builder turns it into the .exe icon.
// Run: npx electron build/make-icon.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const SIZE = 1024

const html = `<canvas id="c" width="${SIZE}" height="${SIZE}"></canvas><script>
const TAU = Math.PI * 2, CYAN = '#00e5ff', S = ${SIZE}
const ctx = document.getElementById('c').getContext('2d')
// dark rounded tile
const pad = S * 0.04, rad = S * 0.22
ctx.fillStyle = '#05080d'
ctx.beginPath(); ctx.roundRect(pad, pad, S - 2 * pad, S - 2 * pad, rad); ctx.fill()
ctx.strokeStyle = 'rgba(0, 229, 255, .35)'; ctx.lineWidth = S * 0.008; ctx.stroke()

const R = S * 0.36
ctx.translate(S / 2, S / 2)
ctx.strokeStyle = CYAN; ctx.shadowColor = CYAN; ctx.shadowBlur = S * 0.03
ctx.lineCap = 'round'
// tick ring
ctx.globalAlpha = 0.5; ctx.lineWidth = S * 0.006
for (let i = 0; i < 48; i++) {
  const a = (i / 48) * TAU, len = i % 6 === 0 ? S * 0.04 : S * 0.018
  ctx.beginPath(); ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R); ctx.lineTo(Math.cos(a) * (R - len), Math.sin(a) * (R - len)); ctx.stroke()
}
// segmented rings: radius, width, segments, gap, rotation
ctx.globalAlpha = 0.95
for (const [r, w, segs, gap, rot] of [[0.84, 0.014, 3, 0.6, -0.5], [0.7, 0.05, 5, 0.3, 0.2], [0.55, 0.01, 2, 1.4, 1.1], [0.3, 0.022, 4, 0.9, 0.4]]) {
  ctx.lineWidth = S * w
  for (let s = 0; s < segs; s++) {
    const a = (s / segs) * TAU + rot
    ctx.beginPath(); ctx.arc(0, 0, r * R, a, a + TAU / segs - gap); ctx.stroke()
  }
}
// core
ctx.shadowBlur = S * 0.06
const cr = R * 0.24, g = ctx.createRadialGradient(0, 0, 0, 0, 0, cr)
g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, CYAN); g.addColorStop(1, 'rgba(0, 229, 255, 0)')
ctx.globalAlpha = 1; ctx.fillStyle = g
ctx.beginPath(); ctx.arc(0, 0, cr, 0, TAU); ctx.fill()
</script>`

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: SIZE, height: SIZE })
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  const data = await win.webContents.executeJavaScript("document.getElementById('c').toDataURL('image/png')")
  const out = path.join(__dirname, 'icon.png')
  fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'))
  console.log('wrote', out)
  app.quit()
})
