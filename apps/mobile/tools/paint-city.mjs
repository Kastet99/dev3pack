// Paints the neon city background and writes the matching map data.
//
//   cd apps/mobile/tools && npm install && npm run city
//
// Geometry lives here once, so the painting, the walk graph, the door hotspots and
// the animated overlays can never drift apart. Output:
//   assets/city/city.jpg
//   src/city/map.json
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const W = 1080
const H = 2340

for (const weight of ['700Bold', '900Black']) {
  GlobalFonts.registerFromPath(
    join(here, `node_modules/@expo-google-fonts/orbitron/${weight}/Orbitron_${weight}.ttf`),
    `Orbitron${weight.slice(0, 3)}`,
  )
}

const canvas = createCanvas(W, H)
const g = canvas.getContext('2d')

// Deterministic randomness: the same painting on every run.
let seed = 20261128
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
const between = (a, b) => a + rand() * (b - a)
const pick = (list) => list[Math.floor(rand() * list.length)]

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
const rgba = (c, a) => `rgba(${hex(c).join(',')},${a})`
const mix = (a, b, t) => {
  const x = hex(a)
  const y = hex(b)
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

function poly(points, fill, stroke, width = 2) {
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (stroke) {
    g.strokeStyle = stroke
    g.lineWidth = width
    g.stroke()
  }
}

function linear(x0, y0, x1, y1, stops) {
  const gradient = g.createLinearGradient(x0, y0, x1, y1)
  stops.forEach(([at, color]) => gradient.addColorStop(at, color))
  return gradient
}

function glow(x, y, rx, ry, color, alpha) {
  g.save()
  g.globalCompositeOperation = 'lighter'
  g.translate(x, y)
  g.scale(1, ry / rx)
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, rx)
  gradient.addColorStop(0, rgba(color, alpha))
  gradient.addColorStop(0.45, rgba(color, alpha * 0.4))
  gradient.addColorStop(1, rgba(color, 0))
  g.fillStyle = gradient
  g.beginPath()
  g.arc(0, 0, rx, 0, Math.PI * 2)
  g.fill()
  g.restore()
}

/** A neon tube: wide soft halo, coloured body, white-hot core. */
function neon(draw, color, width = 4, strength = 1) {
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.globalCompositeOperation = 'lighter'
  for (const [w, a, blur] of [
    [width * 5, 0.16, 18],
    [width * 2.2, 0.38, 7],
    [width, 0.95, 0],
  ]) {
    g.filter = blur ? `blur(${blur}px)` : 'none'
    g.strokeStyle = rgba(color, a * strength)
    g.lineWidth = w
    g.beginPath()
    draw()
    g.stroke()
  }
  g.filter = 'none'
  g.strokeStyle = rgba('#ffffff', 0.7 * strength)
  g.lineWidth = Math.max(1, width * 0.34)
  g.beginPath()
  draw()
  g.stroke()
  g.restore()
}

const line = (points) => () => points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))

function neonText(text, x, y, size, color, { align = 'center', font = 'Orbitron900', spacing = 3, skew = 0 } = {}) {
  g.save()
  g.translate(x, y)
  if (skew) g.transform(1, skew, 0, 1, 0, 0)
  g.font = `${size}px ${font}`
  g.textAlign = align
  g.textBaseline = 'middle'
  g.letterSpacing = `${spacing}px`
  g.globalCompositeOperation = 'lighter'
  for (const [blur, alpha] of [
    [22, 0.75],
    [8, 0.8],
  ]) {
    g.filter = `blur(${blur}px)`
    g.fillStyle = rgba(color, alpha)
    g.fillText(text, 0, 0)
  }
  g.filter = 'none'
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = mix(color, '#ffffff', 0.72)
  g.fillText(text, 0, 0)
  g.restore()
}

// ---------------------------------------------------------------- map geometry

const BUILDINGS = [
  { id: 'vc_arena', label: 'VC ARENA', color: '#ffb938', locked: false, x: 540, y: 690 },
  { id: 'design_studio', label: 'DESIGN STUDIO', color: '#ff3fd0', locked: false, x: 255, y: 1260 },
  { id: 'byte_studio', label: 'BYTE STUDIO', color: '#35e8ff', locked: false, x: 825, y: 1490 },
  { id: 'product_lab', label: 'PRODUCT LAB', color: '#9dff6a', locked: true, x: 255, y: 1800 },
  { id: 'office', label: 'OFFICE', color: '#8f9bff', locked: true, x: 825, y: 1985 },
]
const byId = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]))

const NODES = {
  plaza_top: [540, 975],
  arena_door: [540, 905],
  design_junction: [540, 1412],
  design_door: [390, 1337],
  byte_junction: [540, 1642],
  byte_door: [690, 1567],
  spawn: [540, 1780],
  lab_junction: [540, 1942],
  lab_door: [390, 1867],
  office_junction: [540, 2122],
  office_door: [690, 2047],
}
const EDGES = [
  ['arena_door', 'plaza_top'],
  ['plaza_top', 'design_junction'],
  ['design_junction', 'design_door'],
  ['design_junction', 'byte_junction'],
  ['byte_junction', 'byte_door'],
  ['byte_junction', 'spawn'],
  ['spawn', 'lab_junction'],
  ['lab_junction', 'lab_door'],
  ['lab_junction', 'office_junction'],
  ['office_junction', 'office_door'],
]

// ---------------------------------------------------------------- sky

g.fillStyle = linear(0, 0, 0, 900, [
  [0, '#05031a'],
  [0.4, '#150a3d'],
  [0.72, '#3b1162'],
  [0.9, '#8a1f79'],
  [1, '#ff5f8f'],
])
g.fillRect(0, 0, W, 900)

for (let i = 0; i < 380; i++) {
  const y = rand() ** 1.6 * 560
  g.fillStyle = rgba(pick(['#ffffff', '#bfe9ff', '#ffd6f5']), between(0.15, 0.9) * (1 - y / 700))
  const r = rand() < 0.04 ? 2.4 : between(0.5, 1.4)
  g.beginPath()
  g.arc(rand() * W, y, r, 0, Math.PI * 2)
  g.fill()
}

// Banded synthwave moon.
glow(850, 250, 330, 330, '#ff4fb0', 0.5)
g.save()
g.beginPath()
g.arc(850, 250, 128, 0, Math.PI * 2)
g.clip()
g.fillStyle = linear(0, 122, 0, 378, [
  [0, '#fff3c4'],
  [0.45, '#ff9d6f'],
  [1, '#ff2fa0'],
])
g.fillRect(700, 100, 300, 300)
g.fillStyle = linear(0, 0, 0, 900, [
  [0.2, '#2a0d52'],
  [0.45, '#5a1670'],
])
for (let i = 0; i < 7; i++) g.fillRect(700, 262 + i * 19, 300, 3 + i * 1.5)
g.restore()

function skyline(base, minH, maxH, color, windowAlpha, step) {
  for (let x = -40; x < W + 40; ) {
    const w = between(step * 0.6, step * 1.5)
    const h = between(minH, maxH) * (0.75 + 0.5 * Math.abs(x - W / 2) / W)
    g.fillStyle = linear(0, base - h, 0, base, [
      [0, color],
      [1, mix(color, '#7a1f74', 0.55)],
    ])
    g.fillRect(x, base - h, w, h + 40)
    if (rand() < 0.35) {
      g.fillRect(x + w * 0.45, base - h - between(20, 70), 4, 70)
      glow(x + w * 0.47, base - h - 30, 10, 10, '#ff4d6d', 0.9)
    }
    const tint = pick(['#ffd27a', '#7ef3ff', '#ff8ae2'])
    for (let wy = base - h + 12; wy < base - 8; wy += 17) {
      for (let wx = x + 7; wx < x + w - 9; wx += 13) {
        if (rand() < 0.2) {
          g.fillStyle = rgba(tint, windowAlpha * between(0.4, 1))
          g.fillRect(wx, wy, 5, 7)
        }
      }
    }
    x += w + between(-6, 10)
  }
}
skyline(690, 90, 270, '#2b1257', 0.35, 62)
glow(540, 700, 700, 150, '#ff3d8b', 0.32)
skyline(765, 60, 200, '#190a3a', 0.55, 84)

// ---------------------------------------------------------------- ground

g.fillStyle = linear(0, 740, 0, H, [
  [0, '#2a0f4d'],
  [0.1, '#120a33'],
  [0.6, '#0a0824'],
  [1, '#060517'],
])
g.beginPath()
g.moveTo(0, 790)
g.quadraticCurveTo(W / 2, 720, W, 790)
g.lineTo(W, H)
g.lineTo(0, H)
g.fill()
const horizon = () => {
  g.moveTo(0, 790)
  g.quadraticCurveTo(W / 2, 720, W, 790)
}
neon(horizon, '#ff4fb0', 3, 0.7)

// Isometric tile grid, fading in from the horizon.
g.save()
g.beginPath()
g.moveTo(0, 794)
g.quadraticCurveTo(W / 2, 724, W, 794)
g.lineTo(W, H)
g.lineTo(0, H)
g.clip()
g.lineWidth = 1.5
g.strokeStyle = linear(0, 760, 0, H, [
  [0, 'rgba(140,90,255,0.03)'],
  [0.2, 'rgba(125,100,255,0.2)'],
  [1, 'rgba(80,120,255,0.13)'],
])
for (let k = -W; k < H + W; k += 62) {
  for (const slope of [0.5, -0.5]) {
    g.beginPath()
    g.moveTo(0, k)
    g.lineTo(W, k + W * slope)
    g.stroke()
  }
}
// Rain-slick sheen.
for (let i = 0; i < 900; i++) {
  const x = rand() * W
  const y = between(780, H)
  g.fillStyle = rgba(pick(['#5ad8ff', '#ff5fd2', '#8c7bff']), between(0.02, 0.1))
  g.fillRect(x, y, between(8, 60), between(1, 2.5))
}
g.restore()

// ---------------------------------------------------------------- primitives

/** Screen points of an isometric box standing on a diamond centred at (cx, cy). */
function boxPoints(cx, cy, hw, h) {
  const hh = hw / 2
  return {
    L: [cx - hw, cy],
    R: [cx + hw, cy],
    B: [cx, cy + hh],
    T: [cx, cy - hh],
    Lt: [cx - hw, cy - h],
    Rt: [cx + hw, cy - h],
    Bt: [cx, cy + hh - h],
    Tt: [cx, cy - hh - h],
  }
}

/** Point on a front face. u runs along the ground edge, v runs up the wall. */
const onFace = (p, side, h) => (u, v) => {
  const [from, to] = side === 'left' ? [p.L, p.B] : [p.B, p.R]
  return [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u - h * v]
}

const quad = (face, u0, v0, u1, v1) => [face(u0, v0), face(u1, v0), face(u1, v1), face(u0, v1)]

function box(cx, cy, hw, h, { color, tone = 0.2, edge = 0.8 } = {}) {
  const p = boxPoints(cx, cy, hw, h)
  const left = mix('#140c34', color, tone * 0.65)
  const right = mix('#1d1248', color, tone)
  poly(
    [p.L, p.B, p.Bt, p.Lt],
    linear(0, p.Lt[1], 0, p.B[1], [
      [0, left],
      [1, mix(left, '#000000', 0.45)],
    ]),
  )
  poly(
    [p.B, p.R, p.Rt, p.Bt],
    linear(0, p.Bt[1], 0, p.R[1], [
      [0, right],
      [1, mix(right, '#000000', 0.4)],
    ]),
  )
  poly(
    [p.Lt, p.Bt, p.Rt, p.Tt],
    linear(p.Lt[0], 0, p.Rt[0], 0, [
      [0, mix('#241757', color, tone)],
      [1, mix('#322072', color, tone * 1.3)],
    ]),
  )
  if (edge) {
    neon(line([p.Lt, p.Bt, p.Rt]), color, 3, edge)
    neon(line([p.Rt, p.Tt, p.Lt]), color, 2, edge * 0.55)
    neon(line([p.Bt, p.B]), color, 2, edge * 0.6)
  }
  return p
}

function windows(p, h, side, { cols, rows, color, lit = 0.6, alpha = 0.9, v0 = 0.12, v1 = 0.9, u0 = 0.08, u1 = 0.92 }) {
  const face = onFace(p, side, h)
  const cw = (u1 - u0) / cols
  const rh = (v1 - v0) / rows
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const q = quad(face, u0 + c * cw + cw * 0.18, v0 + r * rh + rh * 0.2, u0 + (c + 1) * cw - cw * 0.18, v0 + (r + 1) * rh - rh * 0.2)
      const on = rand() < lit
      poly(q, on ? rgba(mix(color, '#ffffff', between(0, 0.4)), alpha * between(0.45, 1)) : 'rgba(8,5,26,0.75)')
    }
  }
}

function door(p, h, side, color, { locked = false, tall = 0.34 } = {}) {
  const face = onFace(p, side, h)
  const frame = quad(face, 0.34, 0, 0.66, tall)
  poly(
    frame,
    locked
      ? '#0b0a1c'
      : linear(0, frame[2][1], 0, frame[0][1], [
          [0, mix(color, '#ffffff', 0.2)],
          [1, mix(color, '#ffffff', 0.8)],
        ]),
  )
  neon(line([face(0.34, 0), face(0.34, tall), face(0.66, tall), face(0.66, 0)]), color, 5, locked ? 0.3 : 1)
  if (locked) {
    // Hazard bars across a shuttered door.
    for (const v of [0.08, 0.17, 0.26]) neon(line([face(0.35, v), face(0.65, v)]), '#6b6f94', 4, 0.5)
  } else {
    neon(line([face(0.5, 0), face(0.5, tall)]), color, 2, 0.5)
  }
}

/** Soft vertical smear below a building: the wet-street reflection. */
function reflect(x, y, width, color, alpha) {
  g.save()
  g.globalCompositeOperation = 'lighter'
  g.filter = 'blur(9px)'
  for (let i = 0; i < 16; i++) {
    const rx = x + between(-width / 2, width / 2)
    const len = between(40, 170)
    g.fillStyle = linear(0, y, 0, y + len, [
      [0, rgba(color, alpha)],
      [1, rgba(color, 0)],
    ])
    g.fillRect(rx, y + between(-6, 20), between(3, 13), len)
  }
  g.restore()
}

function signboard(text, x, y, color, size, dim = false) {
  g.save()
  g.font = `${size}px Orbitron900`
  g.letterSpacing = '3px'
  const width = g.measureText(text).width + 44
  g.restore()
  const h = size + 30
  g.fillStyle = 'rgba(8,4,30,0.9)'
  g.beginPath()
  g.roundRect(x - width / 2, y - h / 2, width, h, 14)
  g.fill()
  neon(() => g.roundRect(x - width / 2, y - h / 2, width, h, 14), color, 3, dim ? 0.35 : 0.95)
  if (dim) {
    g.save()
    g.font = `${size}px Orbitron900`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.letterSpacing = '3px'
    g.fillStyle = rgba(mix(color, '#8b8da8', 0.6), 0.75)
    g.fillText(text, x, y + 2)
    g.restore()
  } else {
    neonText(text, x, y + 2, size, color)
  }
  return { x, y, w: Math.round(width), h }
}

// ---------------------------------------------------------------- background blocks

const filler = [
  [70, 880, 90, 150], [215, 835, 66, 110], [935, 850, 80, 190], [1040, 960, 96, 130],
  [30, 1010, 70, 90], [880, 1030, 74, 110], [1010, 1190, 100, 210], [960, 1105, 55, 80],
  [-10, 1480, 105, 170], [1085, 1690, 80, 150], [-5, 2080, 90, 120], [40, 2240, 110, 90],
  [1060, 2260, 120, 110], [300, 2250, 70, 40], [790, 2285, 76, 55],
]
for (const [x, y, hw, h] of filler.sort((a, b) => a[1] - b[1])) {
  const color = pick(['#6d4bff', '#ff4fb0', '#2fc4ff', '#7a5cff'])
  const p = box(x, y, hw, h, { color, tone: 0.1, edge: 0.28 })
  windows(p, h, 'left', { cols: 4, rows: Math.round(h / 30), color: '#7ec8ff', lit: 0.3, alpha: 0.55 })
  windows(p, h, 'right', { cols: 4, rows: Math.round(h / 30), color: '#ffb2e6', lit: 0.3, alpha: 0.55 })
  reflect(x, y + hw / 2, hw * 1.4, color, 0.1)
}

// ---------------------------------------------------------------- boulevard

// Three passes over every edge, so joints merge instead of showing overlapping rims.
for (const [color, extra, scale] of [
  ['#3a2885', 10, 1],
  ['#171040', 0, 1],
  ['#1f1652', 0, 0.55],
]) {
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = color
  for (const [a, b] of EDGES) {
    const width = a.includes('door') || b.includes('door') ? 74 : 96
    g.lineWidth = width * scale + extra
    g.beginPath()
    line([NODES[a], NODES[b]])()
    g.stroke()
  }
  g.restore()
}
// Centre dashes and plaza discs.
g.save()
g.setLineDash([16, 22])
g.lineCap = 'round'
for (const [a, b] of EDGES) {
  g.beginPath()
  line([NODES[a], NODES[b]])()
  g.strokeStyle = 'rgba(126,240,255,0.55)'
  g.lineWidth = 3
  g.stroke()
}
g.restore()
for (const [x, y, r] of [
  [...NODES.spawn, 74],
  [...NODES.plaza_top, 88],
]) {
  glow(x, y, r * 2, r, '#6a5cff', 0.45)
  neon(() => g.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2), '#7a6bff', 3, 0.75)
  neon(() => g.ellipse(x, y, r * 0.6, r * 0.3, 0, 0, Math.PI * 2), '#35e8ff', 2, 0.5)
}

// ---------------------------------------------------------------- landmark buildings

const signs = {}
const flicker = []

function groundHalo(b, rx, strength = 0.5) {
  glow(b.x, b.y + 50, rx * 1.35, rx * 0.65, b.color, b.locked ? 0.12 : strength)
}

// VC Arena: a ringed coliseum.
{
  const { x, y, color } = byId.vc_arena
  groundHalo(byId.vc_arena, 330, 0.55)
  reflect(x, y + 165, 520, color, 0.2)
  const drum = (rx, bottom, height, tone) => {
    const ry = rx * 0.5
    g.beginPath()
    g.ellipse(x, bottom, rx, ry, 0, 0, Math.PI)
    g.lineTo(x - rx, bottom - height)
    g.ellipse(x, bottom - height, rx, ry, 0, Math.PI, 0, true)
    g.closePath()
    g.fillStyle = linear(x - rx, 0, x + rx, 0, [
      [0, '#0e0826'],
      [0.35, mix('#241456', color, tone)],
      [0.55, mix('#2d1a66', color, tone * 1.3)],
      [1, '#0d0722'],
    ])
    g.fill()
    g.beginPath()
    g.ellipse(x, bottom - height, rx, ry, 0, 0, Math.PI * 2)
    g.fillStyle = mix('#1c1048', color, tone * 0.8)
    g.fill()
  }
  drum(300, y + 40, 120, 0.2)
  for (let i = 0; i <= 18; i++) {
    const a = (Math.PI * (i + 0.5)) / 19
    const px = x + Math.cos(a) * 290
    const py = y + 40 + Math.sin(a) * 145
    const arch = Math.abs(px - x) > 62
    if (!arch) continue
    const w = 7 + 15 * Math.sin(a)
    g.fillStyle = linear(0, py - 92, 0, py - 14, [
      [0, rgba('#fff2c0', 0.95)],
      [1, rgba(color, 0.75)],
    ])
    g.beginPath()
    g.roundRect(px - w / 2, py - 90, w, 70, [w / 2, w / 2, 2, 2])
    g.fill()
  }
  neon(() => g.ellipse(x, y + 40, 300, 150, 0, 0, Math.PI), color, 4)
  neon(() => g.ellipse(x, y - 80, 300, 150, 0, 0, Math.PI * 2), color, 5)
  drum(224, y - 80, 74, 0.24)
  for (let i = 0; i < 26; i++) {
    const a = (Math.PI * (i + 0.5)) / 26
    glow(x + Math.cos(a) * 222, y - 112 + Math.sin(a) * 111, 12, 12, '#fff0b8', 0.9)
  }
  neon(() => g.ellipse(x, y - 154, 224, 112, 0, 0, Math.PI * 2), color, 4)
  // Crown ring and trophy hologram.
  glow(x, y - 190, 190, 120, color, 0.55)
  neon(() => g.ellipse(x, y - 160, 130, 65, 0, 0, Math.PI * 2), '#ff6ad5', 2, 0.8)
  const t = y - 300
  neon(() => {
    g.moveTo(x - 52, t)
    g.lineTo(x + 52, t)
    g.bezierCurveTo(x + 50, t + 62, x + 20, t + 76, x + 10, t + 80)
    g.lineTo(x + 10, t + 102)
    g.lineTo(x + 34, t + 116)
    g.lineTo(x - 34, t + 116)
    g.lineTo(x - 10, t + 102)
    g.lineTo(x - 10, t + 80)
    g.bezierCurveTo(x - 20, t + 76, x - 50, t + 62, x - 52, t)
  }, color, 4)
  neon(() => g.arc(x - 52, t + 22, 22, Math.PI * 0.5, Math.PI * 1.5), color, 3, 0.8)
  neon(() => g.arc(x + 52, t + 22, 22, Math.PI * 1.5, Math.PI * 0.5), color, 3, 0.8)
  neonText('$', x, t + 34, 40, '#fff0b8')
  // Entrance.
  g.fillStyle = linear(0, y + 80, 0, y + 190, [
    [0, color],
    [1, '#fff6d8'],
  ])
  g.beginPath()
  g.roundRect(x - 48, y + 92, 96, 94, [48, 48, 4, 4])
  g.fill()
  neon(() => g.roundRect(x - 54, y + 86, 108, 104, [54, 54, 4, 4]), color, 5)
  signs.vc_arena = signboard('VC ARENA', x, y + 42, color, 40)
}

// Design Studio: glass atelier with a neon pencil on the roof.
{
  const b = byId.design_studio
  const { x, y, color } = b
  const hw = 240
  const h = 215
  groundHalo(b, 290)
  reflect(x, y + 130, 380, color, 0.22)
  const p = box(x, y, hw, h, { color, tone: 0.22 })
  windows(p, h, 'left', { cols: 5, rows: 4, color: '#ff8fe0', lit: 0.8, v0: 0.12, v1: 0.74 })
  windows(p, h, 'right', { cols: 5, rows: 3, color: '#ffc3ef', lit: 0.85, v0: 0.44, v1: 0.78 })
  door(p, h, 'right', color)
  for (const side of ['left', 'right']) {
    const face = onFace(p, side, h)
    neon(line([face(0, 0.82), face(1, 0.82)]), '#35e8ff', 2, 0.65)
  }
  const roof = box(x - 40, y - h - 8, 96, 54, { color, tone: 0.34, edge: 0.6 })
  windows(roof, 54, 'right', { cols: 3, rows: 1, color: '#ffd6f4', lit: 1 })
  // Giant pencil.
  g.save()
  g.translate(x + 92, y - h - 150)
  g.rotate(0.62)
  neon(() => g.roundRect(-18, -90, 36, 142, 8), color, 4)
  neon(line([[-18, 52], [0, 92], [18, 52]]), '#ffd27a', 4)
  neon(line([[-18, -62], [18, -62]]), '#35e8ff', 3)
  g.restore()
  signs.design_studio = signboard('DESIGN STUDIO', x + 12, y - h - 8, color, 31)
  flicker.push({ x: x + 92, y: y - h - 150, r: 90, color })
}

// Byte Studio: broadcast tower with a streaming screen.
{
  const b = byId.byte_studio
  const { x, y, color } = b
  const hw = 240
  const h = 245
  groundHalo(b, 290)
  reflect(x, y + 130, 380, color, 0.22)
  const p = box(x, y, hw, h, { color, tone: 0.2 })
  windows(p, h, 'right', { cols: 4, rows: 6, color: '#8ff4ff', lit: 0.65 })
  windows(p, h, 'left', { cols: 5, rows: 2, color: '#bdf8ff', lit: 0.8, v0: 0.4, v1: 0.6 })
  door(p, h, 'left', color, { tall: 0.3 })
  // Big screen on the left face with Byte's face.
  const face = onFace(p, 'left', h)
  poly(quad(face, 0.1, 0.62, 0.9, 0.95), '#041a2b')
  neon(line([...quad(face, 0.1, 0.62, 0.9, 0.95), face(0.1, 0.62)]), color, 4)
  g.save()
  const c = face(0.5, 0.785)
  g.translate(c[0], c[1])
  g.transform(1, 0.5, 0, 1, 0, 0)
  neon(() => g.roundRect(-52, -26, 104, 54, 18), color, 3)
  for (const dx of [-22, 22]) {
    glow(dx, -2, 22, 22, '#ffffff', 0.8)
    g.fillStyle = '#eaffff'
    g.beginPath()
    g.roundRect(dx - 9, -9, 18, 15, 5)
    g.fill()
  }
  neon(() => g.arc(0, 6, 13, 0.15 * Math.PI, 0.85 * Math.PI), color, 3)
  g.restore()
  // Antenna with broadcast rings.
  const ax = x + 62
  const ay = y - h - 40
  neon(line([[ax, ay + 30], [ax, ay - 150]]), '#8f9bff', 4, 0.7)
  neon(line([[ax - 40, ay + 22], [ax, ay - 90], [ax + 40, ay + 22]]), '#8f9bff', 2, 0.6)
  for (const r of [26, 50, 76]) {
    neon(() => g.arc(ax, ay - 152, r, -0.35 * Math.PI, 0.18 * Math.PI), color, 3, 1 - r / 130)
    neon(() => g.arc(ax, ay - 152, r, 0.82 * Math.PI, 1.35 * Math.PI), color, 3, 1 - r / 130)
  }
  glow(ax, ay - 152, 40, 40, '#ff3b6b', 1)
  signs.byte_studio = signboard('BYTE STUDIO', x - 18, y - h - 16, color, 32)
  flicker.push({ x: ax, y: ay - 152, r: 70, color: '#ff3b6b' })
}

// Product Lab: domed lab, dark and shuttered.
{
  const b = byId.product_lab
  const { x, y, color } = b
  const hw = 235
  const h = 140
  const dim = mix(color, '#4a4d70', 0.6)
  groundHalo(b, 270)
  const p = box(x, y, hw, h, { color: dim, tone: 0.16, edge: 0.35 })
  windows(p, h, 'left', { cols: 6, rows: 2, color: dim, lit: 0.18, alpha: 0.45, v0: 0.2 })
  windows(p, h, 'right', { cols: 6, rows: 2, color: dim, lit: 0.14, alpha: 0.45, v0: 0.5 })
  door(p, h, 'right', dim, { locked: true, tall: 0.46 })
  g.beginPath()
  g.ellipse(x - 20, y - h, 112, 100, 0, Math.PI, 0)
  g.ellipse(x - 20, y - h, 112, 40, 0, 0, Math.PI)
  g.fillStyle = linear(x - 130, 0, x + 90, 0, [
    [0, '#0d1230'],
    [0.6, mix('#171d48', color, 0.18)],
    [1, '#0b0f2a'],
  ])
  g.fill()
  neon(() => g.ellipse(x - 20, y - h, 112, 100, 0, Math.PI, 0), dim, 3, 0.55)
  neon(() => g.ellipse(x - 20, y - h, 112, 40, 0, 0, Math.PI), dim, 3, 0.4)
  for (const s of [0.35, 0.72]) neon(() => g.ellipse(x - 20, y - h, 112 * s, 100, 0, Math.PI, 0), dim, 2, 0.3)
  signs.product_lab = signboard('PRODUCT LAB', x, y - h - 118, color, 28, true)
}

// Office: slim tower, lights mostly off.
{
  const b = byId.office
  const { x, y, color } = b
  const hw = 235
  const h = 170
  const dim = mix(color, '#4a4d70', 0.6)
  groundHalo(b, 270)
  const p = box(x, y, hw, h, { color: dim, tone: 0.15, edge: 0.35 })
  windows(p, h, 'right', { cols: 6, rows: 4, color: dim, lit: 0.16, alpha: 0.5 })
  windows(p, h, 'left', { cols: 6, rows: 2, color: dim, lit: 0.2, alpha: 0.45, v0: 0.52 })
  door(p, h, 'left', dim, { locked: true, tall: 0.42 })
  const top = box(x + 20, y - h - 14, 130, 62, { color: dim, tone: 0.14, edge: 0.3 })
  windows(top, 62, 'left', { cols: 4, rows: 2, color: dim, lit: 0.2, alpha: 0.45 })
  windows(top, 62, 'right', { cols: 4, rows: 2, color: dim, lit: 0.12, alpha: 0.45 })
  signs.office = signboard('OFFICE', x - 20, y - h - 66, color, 28, true)
}

// ---------------------------------------------------------------- street life

function lamp(x, y, color) {
  glow(x, y + 4, 62, 30, color, 0.35)
  g.strokeStyle = '#2b2160'
  g.lineWidth = 6
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x, y - 78)
  g.stroke()
  glow(x, y - 82, 36, 36, color, 0.9)
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(x, y - 82, 5, 0, Math.PI * 2)
  g.fill()
}
for (const [x, y, c] of [
  [474, 1100, '#35e8ff'], [612, 1175, '#ff3fd0'], [466, 1545, '#ff3fd0'],
  [468, 1720, '#35e8ff'], [466, 2080, '#8c7bff'], [610, 2235, '#35e8ff'],
]) lamp(x, y, c)

function palm(x, y, s) {
  glow(x, y, 60 * s, 26 * s, '#26ffc3', 0.2)
  neon(() => {
    g.moveTo(x, y)
    g.quadraticCurveTo(x - 10 * s, y - 60 * s, x + 6 * s, y - 112 * s)
  }, '#8c5bff', 3 * s, 0.8)
  for (const [dx, dy] of [[-62, 6], [-44, -34], [0, -48], [46, -30], [60, 12]]) {
    neon(() => {
      g.moveTo(x + 6 * s, y - 112 * s)
      g.quadraticCurveTo(x + (6 + dx * 0.55) * s, y - (112 - dy + 22) * s, x + (6 + dx) * s, y - (112 - dy) * s)
    }, '#26ffc3', 2.4 * s, 0.75)
  }
}
for (const [x, y, s] of [
  [120, 985, 0.75], [1010, 1130, 0.65], [48, 2025, 1], [1030, 1745, 0.75], [150, 2150, 1.1], [330, 2190, 0.8], [900, 2230, 1],
]) palm(x, y, s)

// Billboards.
function billboard(x, y, text, sub, color) {
  g.strokeStyle = '#2b2160'
  g.lineWidth = 7
  g.beginPath()
  g.moveTo(x, y + 40)
  g.lineTo(x, y + 118)
  g.stroke()
  g.fillStyle = 'rgba(10,4,34,0.88)'
  g.fillRect(x - 76, y - 44, 152, 88)
  neon(() => g.rect(x - 76, y - 44, 152, 88), color, 3, 0.8)
  neonText(text, x, y - 11, 25, color)
  neonText(sub, x, y + 22, 15, '#ffffff', { font: 'Orbitron700' })
}
billboard(150, 760, 'A / B', 'YOU DECIDE', '#35e8ff')
billboard(925, 675, 'LIVE', 'BYTE ON AIR', '#ff3fd0')

// ---------------------------------------------------------------- atmosphere

// Haze at the horizon, then vignette and grain.
g.fillStyle = linear(0, 660, 0, 940, [
  [0, 'rgba(150,40,140,0)'],
  [0.5, 'rgba(150,40,140,0.1)'],
  [1, 'rgba(150,40,140,0)'],
])
g.fillRect(0, 660, W, 280)
const vignette = g.createRadialGradient(W / 2, H * 0.52, H * 0.22, W / 2, H * 0.52, H * 0.66)
vignette.addColorStop(0, 'rgba(2,1,12,0)')
vignette.addColorStop(1, 'rgba(2,1,12,0.6)')
g.fillStyle = vignette
g.fillRect(0, 0, W, H)
g.fillStyle = linear(0, 0, 0, 330, [
  [0, 'rgba(3,2,16,0.5)'],
  [0.6, 'rgba(3,2,16,0)'],
])
g.fillRect(0, 0, W, 330)

const image = g.getImageData(0, 0, W, H)
for (let i = 0; i < image.data.length; i += 4) {
  const n = (rand() - 0.5) * 9
  image.data[i] += n
  image.data[i + 1] += n
  image.data[i + 2] += n
}
g.putImageData(image, 0, 0)

// ---------------------------------------------------------------- output

mkdirSync(join(root, 'assets/city'), { recursive: true })
writeFileSync(join(root, 'assets/city/city.jpg'), await canvas.encode('jpeg', 90))

const DOOR_NODE = {
  vc_arena: 'arena_door',
  design_studio: 'design_door',
  byte_studio: 'byte_door',
  product_lab: 'lab_door',
  office: 'office_door',
}
// Tap areas, generous enough to cover roof signs.
const HIT = {
  vc_arena: [220, 330, 640, 570],
  design_studio: [15, 880, 480, 500],
  byte_studio: [585, 960, 480, 650],
  product_lab: [20, 1520, 470, 395],
  office: [590, 1650, 470, 440],
}
const map = {
  width: W,
  height: H,
  spawn: 'spawn',
  nodes: Object.fromEntries(Object.entries(NODES).map(([id, [x, y]]) => [id, { x, y }])),
  edges: EDGES,
  buildings: BUILDINGS.map((b) => ({
    id: b.id,
    label: b.label,
    color: b.color,
    locked: b.locked,
    door: DOOR_NODE[b.id],
    center: { x: b.x, y: b.y - 90 },
    hit: { x: HIT[b.id][0], y: HIT[b.id][1], w: HIT[b.id][2], h: HIT[b.id][3] },
    sign: signs[b.id],
  })),
  flicker,
  searchlights: [
    { x: 320, y: 640 },
    { x: 760, y: 640 },
  ],
}
mkdirSync(join(root, 'src/city'), { recursive: true })
writeFileSync(join(root, 'src/city/map.json'), JSON.stringify(map, null, 2) + '\n')
console.log('painted assets/city/city.jpg and src/city/map.json')
