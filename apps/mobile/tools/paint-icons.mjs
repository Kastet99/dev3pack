// App icon, adaptive icon and splash art: the neon arena gate with an A/B mark.
//   cd apps/mobile/tools && node paint-icons.mjs
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../assets/images')
GlobalFonts.registerFromPath(join(here, 'node_modules/@expo-google-fonts/orbitron/900Black/Orbitron_900Black.ttf'), 'Orbitron900')

function mark(g, size, scale, mono = false) {
  const c = size / 2
  const s = (size / 1024) * scale
  g.save()
  g.translate(c, c)
  g.scale(s, s)
  const tube = (draw, color, width) => {
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (const [w, a, blur] of mono ? [[width, 1, 0]] : [[width * 3, 0.25, 40], [width * 1.6, 0.5, 16], [width, 1, 0]]) {
      g.filter = blur ? `blur(${blur * s}px)` : 'none'
      g.strokeStyle = mono ? '#ffffff' : color
      g.globalAlpha = a
      g.lineWidth = w
      g.beginPath()
      draw()
      g.stroke()
    }
    g.filter = 'none'
    g.globalAlpha = 1
  }
  // Arena gate.
  tube(() => {
    g.moveTo(-300, 290)
    g.lineTo(-300, -40)
    g.arc(0, -40, 300, Math.PI, 0)
    g.lineTo(300, 290)
  }, '#ffb938', 40)
  tube(() => g.ellipse(0, 300, 360, 70, 0, 0, Math.PI * 2), '#35e8ff', 22)
  g.font = '230px Orbitron900'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (const [text, x, color] of [['A', -130, '#ff3fd0'], ['B', 135, '#35e8ff']]) {
    if (!mono) {
      g.filter = `blur(${22 * s}px)`
      g.fillStyle = color
      g.fillText(text, x, 40)
      g.filter = 'none'
    }
    g.fillStyle = mono ? '#ffffff' : color
    g.fillText(text, x, 40)
  }
  g.restore()
}

async function save(name, size, scale, { background = false, mono = false } = {}) {
  const canvas = createCanvas(size, size)
  const g = canvas.getContext('2d')
  if (background) {
    const gradient = g.createRadialGradient(size / 2, size * 0.55, 0, size / 2, size / 2, size * 0.75)
    gradient.addColorStop(0, '#3b1273')
    gradient.addColorStop(1, '#07051a')
    g.fillStyle = gradient
    g.fillRect(0, 0, size, size)
  }
  mark(g, size, scale, mono)
  writeFileSync(join(out, name), await canvas.encode('png'))
}

await save('icon.png', 1024, 1.02, { background: true })
await save('android-icon-foreground.png', 1024, 0.7)
await save('android-icon-monochrome.png', 1024, 0.7, { mono: true })
await save('splash-icon.png', 1024, 1.05)
await save('favicon.png', 96, 1.1, { background: true })
console.log('icons written')
