// App icon, adaptive icon and splash art: evening sun, palms and the FA stamp.
//   cd apps/mobile/tools && node paint-icons.mjs
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../assets/images')
GlobalFonts.registerFromPath(join(here, 'node_modules/@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf'), 'Anton')
const INK = '#17110b'

function mark(g, size, scale, mono = false) {
  g.save()
  g.translate(size / 2, size / 2)
  const s = (size / 1024) * scale
  g.scale(s, s)
  const shape = (points, color) => {
    g.beginPath()
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.fillStyle = mono ? '#ffffff' : color
    g.fill()
  }
  if (!mono) {
    g.beginPath()
    g.arc(0, -70, 270, 0, Math.PI * 2)
    g.fillStyle = '#f6d690'
    g.fill()
  }
  // Two palms framing the sun.
  for (const side of [-1, 1]) {
    const x = side * 270
    shape([[x - 16, 250], [x + 16, 250], [x - side * 36 + 9, -190], [x - side * 36 - 9, -190]], '#5c3a22')
    const top = [x - side * 36, -190]
    for (const [dx, dy] of [[-150, 20], [140, 10], [-110, -80], [100, -90], [-10, -130]]) {
      shape([top, [top[0] + dx * 0.5, top[1] + dy * 0.5 - 50], [top[0] + dx, top[1] + dy], [top[0] + dx * 0.45, top[1] + dy * 0.45 + 6]], '#3f6a38')
    }
  }
  g.font = '330px Anton'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  if (!mono) {
    g.fillStyle = INK
    g.fillText('FA', 20, 120)
    g.lineJoin = 'round'
    g.strokeStyle = INK
    g.lineWidth = 30
    g.strokeText('FA', 0, 100)
  }
  g.fillStyle = mono ? '#ffffff' : '#fff4d8'
  g.fillText('FA', 0, 100)
  shape([[-300, 285], [300, 285], [300, 330], [-300, 330]], '#e7b15c')
  g.restore()
}

async function save(name, size, scale, { background = false, mono = false } = {}) {
  const canvas = createCanvas(size, size)
  const g = canvas.getContext('2d')
  if (background) {
    const gradient = g.createLinearGradient(0, 0, 0, size)
    gradient.addColorStop(0, '#8a6350')
    gradient.addColorStop(0.55, '#d9975c')
    gradient.addColorStop(1, '#6d5130')
    g.fillStyle = gradient
    g.fillRect(0, 0, size, size)
  }
  mark(g, size, scale, mono)
  writeFileSync(join(out, name), await canvas.encode('png'))
}

await save('icon.png', 1024, 1.05, { background: true })
await save('android-icon-foreground.png', 1024, 0.72)
await save('android-icon-monochrome.png', 1024, 0.72, { mono: true })
await save('splash-icon.png', 1024, 1.0)
await save('favicon.png', 96, 1.1, { background: true })
console.log('icons written')
