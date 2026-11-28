// Paints the waterfront district and writes the matching map data.
//
//   cd apps/mobile/tools && npm install && npm run city
//
// Original artwork: layered isometric buildings with practical lighting. Geometry lives
// here once, so the painting, the walk graph, the door hotspots and the animated
// overlays can never drift apart. Output:
//   assets/city/city.jpg
//   src/city/map.json
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const W = 1080
const H = 3000
const WORLD_H = H * 10

GlobalFonts.registerFromPath(join(here, 'node_modules/@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf'), 'Anton')
GlobalFonts.registerFromPath(join(here, 'node_modules/@expo-google-fonts/oswald/700Bold/Oswald_700Bold.ttf'), 'OswaldBold')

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

const INK = '#15172b'
const CREAM = '#ffe4d5'
const GOLD = '#ffcf87'

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
const rgba = (c, a) => `rgba(${hex(c).join(',')},${a})`
const mix = (a, b, t) => {
  const x = hex(a)
  const y = hex(b)
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}
const light = (c, t) => mix(c, '#f1c6cb', t)
const dark = (c, t) => mix(c, '#1b2037', t)

function path(points) {
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.closePath()
}

function poly(points, fill, ink = 0) {
  path(points)
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  if (ink) {
    g.strokeStyle = INK
    g.lineWidth = ink
    g.lineJoin = 'round'
    g.stroke()
  }
}

function stroke(points, color, width, dash) {
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  if (dash) g.setLineDash(dash)
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.stroke()
  g.restore()
}

function neon(points, color, width = 3) {
  stroke(points, rgba(color, 0.10), width * 8)
  stroke(points, rgba(color, 0.21), width * 4)
  stroke(points, color, width)
  stroke(points, mix(color, '#fff1ed', 0.64), width * 0.42)
}

function linear(x0, y0, x1, y1, stops) {
  const gradient = g.createLinearGradient(x0, y0, x1, y1)
  stops.forEach(([at, color]) => gradient.addColorStop(at, color))
  return gradient
}

function disc(x, y, rx, ry, fill, ink = 0) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  g.fillStyle = fill
  g.fill()
  if (ink) {
    g.strokeStyle = INK
    g.lineWidth = ink
    g.stroke()
  }
}

function haze(x, y, r, color, alpha) {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r)
  gradient.addColorStop(0, rgba(color, alpha))
  gradient.addColorStop(1, rgba(color, 0))
  g.fillStyle = gradient
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

/** Chunky headline lettering with a hard drop shadow. */
function lettering(text, x, y, size, color, { font = 'Anton', shadow = 4, spacing = 1, ink = 5 } = {}) {
  g.save()
  g.font = `${size}px ${font}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.letterSpacing = `${spacing}px`
  g.lineJoin = 'round'
  g.fillStyle = INK
  g.fillText(text, x + shadow, y + shadow)
  if (ink) {
    g.strokeStyle = INK
    g.lineWidth = ink
    g.strokeText(text, x, y)
  }
  g.fillStyle = color
  g.fillText(text, x, y)
  g.restore()
}

// ---------------------------------------------------------------- map geometry

const BUILDINGS = [
  { id: 'vc_arena', label: 'VC ARENA', color: '#ffcf87', locked: false, x: 540, y: 690 },
  { id: 'design_studio', label: 'DESIGN STUDIO', color: '#d8757f', locked: false, x: 255, y: 1260 },
  { id: 'byte_studio', label: 'BYTE STUDIO', color: '#529ca1', locked: false, x: 825, y: 1490 },
  { id: 'product_lab', label: 'PRODUCT LAB', color: '#7d8198', locked: true, x: 255, y: 1800 },
  { id: 'office', label: 'OFFICE', color: '#8c778d', locked: true, x: 825, y: 1985 },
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
  market: [540, 2400],
  waterfront: [540, 2790],
  west_hill: [185, 2570],
  east_hill: [895, 2570],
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
  ['office_junction', 'market'],
  ['market', 'waterfront'],
  ['market', 'west_hill'],
  ['market', 'east_hill'],
]

// Street layout is shared by the painting and the walking graph.
const DISTRICT_ROUTE = [
  [540, 0], [540, 200], [300, 200], [300, 700], [760, 700],
  [760, 1200], [300, 1200], [300, 1700], [760, 1700],
  [760, 2200], [300, 2200], [300, 2700], [540, 2700], [540, 3000],
]
const DISTRICT_BRANCHES = [[2, 110, 200], [4, 960, 700], [6, 110, 1200], [8, 960, 1700], [10, 110, 2200], [12, 960, 2700]]
let previous = 'waterfront'
for (let tile = 1; tile < 10; tile++) {
  for (const [i, [x, y]] of DISTRICT_ROUTE.entries()) {
    const id = `district_${tile}_${i}`
    NODES[id] = [x, tile * H + y]
    EDGES.push([previous, id])
    previous = id
  }
  for (const [i, x, y] of DISTRICT_BRANCHES) {
    const id = `district_${tile}_branch_${i}`
    NODES[id] = [x, tile * H + y]
    EDGES.push([`district_${tile}_${i}`, id])
  }
}

// ---------------------------------------------------------------- sky and horizon

g.fillStyle = linear(0, 0, 0, 780, [
  [0, '#161a39'],
  [0.32, '#363053'],
  [0.62, '#7a4667'],
  [0.86, '#d2787d'],
  [1, '#f5a28e'],
])
g.fillRect(0, 0, W, 800)

// Low, fat evening sun.
haze(820, 330, 520, '#ed8d86', 0.75)
disc(820, 330, 150, 150, '#fecd9d')
disc(820, 330, 116, 116, '#ffddae')

// Flat clouds.
for (const [x, y, w] of [[170, 300, 250], [620, 170, 190], [930, 470, 260], [330, 480, 170]]) {
  poly([[x - w / 2, y], [x - w * 0.3, y - 22], [x - w * 0.05, y - 14], [x + w * 0.15, y - 36], [x + w * 0.38, y - 12], [x + w / 2, y]], 'rgba(255,236,196,0.4)')
}

function ridge(base, peak, color, step) {
  const points = [[-20, base + 60]]
  for (let x = -20; x <= W + step; x += step) points.push([x + between(-20, 20), base - between(0.15, 1) * peak])
  points.push([W + 20, base + 60])
  poly(points, color)
  // Facets catching the light.
  for (let i = 1; i < points.length - 2; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[i + 1]
    poly([[ax, ay], [bx, by], [(ax + bx) / 2 - 20, base + 60]], i % 2 ? 'rgba(255,214,150,0.1)' : 'rgba(60,30,30,0.08)')
  }
}
ridge(650, 210, '#a97562', 150)
ridge(712, 130, '#8d6152', 120)

// Golden Gate silhouette over the bay.
poly([[0, 690], [1080, 690], [1080, 770], [0, 770]], '#769b9a')
stroke([[0, 612], [1080, 655]], '#a84e3f', 17)
for (const x of [115, 355, 785, 1025]) {
  stroke([[x, 548], [x, 690]], '#a84e3f', 13)
  stroke([[x - 20, 570], [x + 20, 570]], '#a84e3f', 8)
}
stroke([[0, 535], [115, 570], [235, 602], [355, 570], [540, 615], [785, 570], [900, 613], [1025, 570], [1080, 555]], '#b55a48', 6)
for (let x = 20; x < 1080; x += 45) stroke([[x, 590], [x, 650]], '#b55a48', 2)

// Downtown, washed out by distance.
for (let x = -30; x < W + 30; ) {
  const w = between(44, 92)
  const h = between(60, 190) * (x > 250 && x < 830 ? 0.55 : 1)
  const color = pick(['#7a5c53', '#866458', '#715449'])
  poly([[x, 770], [x, 770 - h], [x + w, 770 - h], [x + w, 770]], color)
  poly([[x + w * 0.62, 770], [x + w * 0.62, 770 - h], [x + w, 770 - h], [x + w, 770]], 'rgba(255,205,140,0.18)')
  if (rand() < 0.3) poly([[x + w * 0.25, 770 - h], [x + w * 0.25, 770 - h - 26], [x + w * 0.6, 770 - h - 26], [x + w * 0.6, 770 - h]], color)
  for (let wy = 770 - h + 12; wy < 750; wy += 18) {
    for (let wx = x + 8; wx < x + w - 10; wx += 15) {
      if (rand() < 0.25) poly([[wx, wy], [wx + 6, wy], [wx + 6, wy + 8], [wx, wy + 8]], 'rgba(255,224,160,0.55)')
    }
  }
  x += w + between(2, 20)
}
haze(540, 780, 640, '#ffd89a', 0.5)

// ---------------------------------------------------------------- ground

g.fillStyle = linear(0, 770, 0, H, [
  [0, '#716681'],
  [0.25, '#565269'],
  [1, '#383b59'],
])
g.fillRect(0, 768, W, H - 768)
// Low-poly terrain facets.
for (let row = 768; row < H; row += 92) {
  for (let x = -60; x < W + 60; x += 108) {
    const a = [x + between(-26, 26), row + between(-18, 18)]
    const b = [x + 108 + between(-26, 26), row + between(-18, 18)]
    const c = [x + 54 + between(-26, 26), row + 92 + between(-18, 18)]
    poly([a, b, c], rand() < 0.5 ? rgba('#ffe0a0', between(0.02, 0.09)) : rgba('#3a2410', between(0.02, 0.1)))
  }
}
// Dry lawns.
for (const [x, y, rx] of [[110, 1010, 190], [960, 960, 200], [70, 1560, 170], [1020, 1330, 130], [150, 2200, 240], [930, 2230, 230]]) {
  const points = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2
    return [x + Math.cos(a) * rx * between(0.75, 1.1), y + Math.sin(a) * rx * 0.46 * between(0.75, 1.1)]
  })
  poly(points, rgba('#294d58', 0.75))
  poly([points[0], points[1], points[2], points[3], [x, y]], rgba('#528e82', 0.22))
}

// ---------------------------------------------------------------- streets

// Cross streets that give the blocks a grid.
function sideStreet(a, b, width) {
  stroke([a, b], '#747584', width + 26)
  stroke([a, b], '#31364b', width)
  stroke([a, b], 'rgba(255,238,200,0.5)', 4, [26, 30])
}
sideStreet([-80, 1000], [330, 795], 70)
sideStreet([1160, 1190], [700, 960], 70)
sideStreet([-80, 1495], [170, 1620], 70)
sideStreet([1160, 1690], [960, 1790], 66)
sideStreet([-80, 2290], [470, 2015], 74)

const isSpur = (a, b) => a.includes('door') || b.includes('door')
for (const [color, extra, scale] of [
  [INK, 62, 1],
  ['#888392', 54, 1],
  [INK, 6, 1],
  ['#373c52', 0, 1],
  ['#42465e', 0, 0.52],
]) {
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = color
  for (const [a, b] of EDGES.filter(([a, b]) => NODES[a][1] < H || NODES[b][1] < H)) {
    g.lineWidth = (isSpur(a, b) ? 62 : 90) * scale + extra
    g.beginPath()
    g.moveTo(...NODES[a])
    g.lineTo(...NODES[b])
    g.stroke()
  }
  g.restore()
}
for (const [a, b] of EDGES.filter(([a, b]) => NODES[a][1] < H || NODES[b][1] < H)) stroke([NODES[a], NODES[b]], '#d5a77e', 5, [24, 26])

function crosswalk(x, y) {
  for (let i = -3; i <= 3; i++) {
    poly([[x + i * 22 - 7, y - 24], [x + i * 22 + 5, y - 24], [x + i * 22 + 5, y + 24], [x + i * 22 - 7, y + 24]], 'rgba(255,242,210,0.8)')
  }
}
crosswalk(540, 1070)
crosswalk(540, 1520)
crosswalk(540, 2035)

// Turnarounds: painted compass roundels where the walker starts and below the arena.
for (const [x, y, r] of [[...NODES.spawn, 76], [...NODES.plaza_top, 92]]) {
  disc(x, y, r, r / 2, '#89748a', 4)
  disc(x, y, r * 0.68, r * 0.34, '#694c75', 3)
  poly([[x, y - r * 0.28], [x + r * 0.16, y], [x, y + r * 0.28], [x - r * 0.16, y]], CREAM, 3)
}

// ---------------------------------------------------------------- primitives

/** Long evening shadow thrown towards the lower left. */
function shadow(x, y, rx, ry) {
  poly([[x - rx, y], [x - rx * 1.55, y + ry * 0.55], [x - rx * 0.45, y + ry * 1.45], [x + rx * 0.25, y + ry], [x + rx, y]], 'rgba(18,19,43,0.38)')
}

/** Screen points of an isometric box standing on a diamond centred at (cx, cy). */
function boxPoints(cx, cy, hw, h) {
  const hh = hw / 2
  return {
    L: [cx - hw, cy], R: [cx + hw, cy], B: [cx, cy + hh], T: [cx, cy - hh],
    Lt: [cx - hw, cy - h], Rt: [cx + hw, cy - h], Bt: [cx, cy + hh - h], Tt: [cx, cy - hh - h],
  }
}

/** Point on a front face. u runs along the ground edge, v runs up the wall. */
const onFace = (p, side, h) => (u, v) => {
  const [from, to] = side === 'left' ? [p.L, p.B] : [p.B, p.R]
  return [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u - h * v]
}
const quad = (face, u0, v0, u1, v1) => [face(u0, v0), face(u1, v0), face(u1, v1), face(u0, v1)]

function box(cx, cy, hw, h, color, { ink = 4, roof = 'flat' } = {}) {
  const p = boxPoints(cx, cy, hw, h)
  const left = dark(color, 0.3)
  const right = light(color, 0.1)
  poly([p.L, p.B, p.Bt, p.Lt], left)
  poly([p.L, p.B, p.Lt], 'rgba(30,14,4,0.1)')
  poly([p.B, p.R, p.Rt, p.Bt], right)
  poly([p.R, p.Rt, p.Bt], 'rgba(255,235,180,0.14)')
  poly([p.L, p.B, p.Bt, p.Lt], null, ink)
  poly([p.B, p.R, p.Rt, p.Bt], null, ink)
  if (roof === 'hip') {
    const apex = [cx, cy - h - hw * 0.42]
    poly([p.Lt, p.Tt, apex], '#8d4a30', ink)
    poly([p.Tt, p.Rt, apex], '#b9663f', ink)
    poly([p.Lt, p.Bt, apex], '#9d5434', ink)
    poly([p.Bt, p.Rt, apex], '#cf7a4a', ink)
  } else {
    poly([p.Lt, p.Bt, p.Rt, p.Tt], light(color, 0.32), ink)
    // Parapet and a sunken roof deck.
    const inner = boxPoints(cx, cy, hw * 0.82, h)
    poly([inner.Lt, inner.Bt, inner.Rt, inner.Tt], dark(color, 0.12), 2)
    poly([inner.Lt, inner.Tt, inner.Rt, [cx, cy - h - hw * 0.28]], 'rgba(30,14,4,0.18)')
  }
  return p
}

function windows(p, h, side, { cols, rows, v0 = 0.14, v1 = 0.84, u0 = 0.08, u1 = 0.92, boarded = false }) {
  const face = onFace(p, side, h)
  const cw = (u1 - u0) / cols
  const rh = (v1 - v0) / rows
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const a = u0 + c * cw + cw * 0.18
      const b = u0 + (c + 1) * cw - cw * 0.18
      const lo = v0 + r * rh + rh * 0.22
      const hi = v0 + (r + 1) * rh - rh * 0.18
      const lit = rand() < (side === 'right' ? 0.6 : 0.25)
      poly(quad(face, a, lo, b, hi), boarded ? '#4a382a' : lit ? '#ffd37a' : '#303d58', 2.5)
      if (boarded) {
        stroke([face(a, lo), face(b, hi)], '#b08a58', 4)
        if (rand() < 0.6) stroke([face(a, hi), face(b, lo)], '#9a774b', 4)
      } else {
        poly([face(a, lo), face(a, hi), face((a + b) / 2, hi)], 'rgba(255,245,215,0.25)')
      }
    }
  }
}

function door(p, h, side, { locked = false, tall = 0.36, awning } = {}) {
  const face = onFace(p, side, h)
  poly(quad(face, 0.31, 0, 0.69, tall + 0.03), CREAM, 3.5)
  if (locked) {
    poly(quad(face, 0.35, 0, 0.65, tall), '#5a4636', 3)
    stroke([face(0.33, 0.05), face(0.67, tall - 0.04)], '#c79b5f', 11)
    stroke([face(0.33, tall - 0.05), face(0.67, 0.05)], '#b88c52', 11)
  } else {
    poly(quad(face, 0.35, 0, 0.65, tall), '#ffcf6e', 3)
    poly(quad(face, 0.35, 0, 0.5, tall), '#ffe7a8')
    stroke([face(0.5, 0), face(0.5, tall)], INK, 3)
  }
  if (awning) {
    const top = tall + 0.13
    const reach = side === 'left' ? -34 : 34
    for (let i = 0; i < 6; i++) {
      const a = 0.25 + (i * 0.5) / 6
      const b = a + 0.5 / 6
      const out = ([x, y]) => [x + reach, y + 22]
      poly([face(a, top), face(b, top), out(face(b, top - 0.03)), out(face(a, top - 0.03))], i % 2 ? CREAM : awning, 2.5)
    }
  }
}

function signboard(text, x, y, color, size, closed = false) {
  g.save()
  g.font = `${size}px Anton`
  g.letterSpacing = '2px'
  const width = g.measureText(text).width + 48
  g.restore()
  const h = size + 26
  const rect = (dx, dy) => [[x - width / 2 + dx, y - h / 2 + dy], [x + width / 2 + dx, y - h / 2 + dy], [x + width / 2 + dx, y + h / 2 + dy], [x - width / 2 + dx, y + h / 2 + dy]]
  if (!closed) haze(x, y, width * 0.74, color, 0.5)
  poly(rect(4, 6), INK)
  poly(rect(0, 0), closed ? '#8c7a64' : INK, 5)
  if (!closed) {
    const outline = rect(0, 0).map(([px, py]) => [px + (px < x ? 5 : -5), py + (py < y ? 4 : -4)])
    neon([...outline, outline[0]], color)
  }
  lettering(text, x, y + 1, size, closed ? '#e5d6b8' : CREAM, { shadow: closed ? 2 : 3, spacing: 2, ink: 0 })
  return { x, y, w: Math.round(width), h }
}

function palm(x, y, s = 1) {
  poly([[x - 6 * s, y], [x - 74 * s, y + 34 * s], [x - 58 * s, y + 44 * s], [x + 8 * s, y + 6 * s]], 'rgba(18,19,43,0.38)')
  const lean = between(-18, 18) * s
  const top = [x + lean, y - 150 * s]
  for (let i = 0; i < 7; i++) {
    const t = i / 7
    const next = (i + 1) / 7
    const cx = x + lean * t * t
    const nx = x + lean * next * next
    const w = (11 - 5 * t) * s
    poly([[cx - w, y - 150 * s * t], [cx + w, y - 150 * s * t], [nx + w * 0.8, y - 150 * s * next - 2], [nx - w * 0.8, y - 150 * s * next - 2]], i % 2 ? '#8a5c36' : '#a2713f', 2.5)
  }
  for (const [dx, dy, color] of [[-82, 6, '#35582c'], [78, 2, '#5b8436'], [-60, -46, '#4a6e30'], [56, -50, '#77993f'], [-8, -68, '#668a38'], [-48, 40, '#2f4d28'], [50, 38, '#486b2f']]) {
    const [tx, ty] = top
    const end = [tx + dx * s, ty + dy * s]
    const mid = [tx + dx * 0.5 * s, ty + (dy * 0.5 - 30) * s]
    poly([[tx, ty], [mid[0] - 8 * s, mid[1] - 10 * s], end, [mid[0] + 6 * s, mid[1] + 14 * s]], color, 2.5)
    stroke([[tx, ty], mid, end], 'rgba(255,230,150,0.45)', 2)
  }
  disc(top[0], top[1], 9 * s, 9 * s, '#5c3a22', 2)
}

/** A boxy sedan seen in the same isometric view. */
function car(x, y, color, direction = 1, s = 1) {
  g.save()
  g.translate(x, y)
  g.scale(direction * s, s)
  poly([[-70, 6], [-8, 40], [78, -2], [14, -34]], 'rgba(46,24,8,0.3)')
  box(0, -6, 46, 22, color, { ink: 3 })
  box(-4, -30, 26, 20, light(color, 0.2), { ink: 3 })
  poly([[-26, -34], [-8, -25], [-8, -40], [-26, -49]], '#3b5560', 2)
  poly([[-1, -25], [18, -35], [18, -49], [-1, -40]], '#9cc0bb', 2)
  for (const [wx, wy] of [[-28, 9], [8, 19], [34, 6]]) {
    disc(wx, wy, 9, 11, '#1d1612', 2)
    disc(wx, wy, 3.5, 4.5, '#d8cbb0')
  }
  g.restore()
}

// ---------------------------------------------------------------- background houses

const houses = [
  [66, 880, 84, 96, 'hip'], [220, 836, 60, 66, 'hip'], [944, 862, 78, 150, 'flat'], [1046, 975, 92, 96, 'hip'],
  [24, 1130, 76, 66, 'hip'], [880, 1060, 70, 70, 'hip'], [1030, 1190, 92, 170, 'flat'], [-14, 1385, 98, 140, 'flat'],
  [1094, 1520, 84, 90, 'hip'], [-6, 1700, 76, 60, 'hip'], [1092, 1880, 86, 130, 'flat'], [-8, 1975, 92, 88, 'hip'],
  [80, 2500, 95, 140, 'flat'], [270, 2660, 95, 150, 'flat'], [810, 2660, 95, 150, 'flat'], [1000, 2500, 95, 140, 'flat'],
  [100, 2890, 95, 150, 'flat'], [300, 2920, 95, 150, 'flat'], [780, 2920, 95, 150, 'flat'], [980, 2890, 95, 150, 'flat'],
  [60, 2250, 110, 70, 'hip'], [330, 2262, 74, 46, 'hip'], [1050, 2255, 120, 92, 'flat'], [790, 2280, 80, 52, 'hip'],
]
for (const [x, y, hw, h, roof] of houses.sort((a, b) => a[1] - b[1])) {
  const color = pick(['#d9a066', '#c9785a', '#8fa88f', '#d9c084', '#a9896f', '#b86a52'])
  shadow(x, y, hw, hw / 2)
  const p = box(x, y, hw, h, color, { ink: 3, roof })
  windows(p, h, 'left', { cols: 3, rows: Math.max(1, Math.round(h / 46)) })
  windows(p, h, 'right', { cols: 3, rows: Math.max(1, Math.round(h / 46)) })
}

// ---------------------------------------------------------------- landmark buildings

const signs = {}

// VC Arena: a faceted coliseum.
{
  const { x, y } = byId.vc_arena
  shadow(x, y + 40, 300, 150)
  const prism = (rx, bottom, height, color, sides) => {
    const ry = rx * 0.5
    const at = (i, dy = 0) => {
      const a = (i / sides) * Math.PI * 2
      return [x + Math.cos(a) * rx, bottom + Math.sin(a) * ry - dy]
    }
    for (let i = 0; i < sides / 2; i++) {
      const facing = Math.cos(((i + 0.5) / sides) * Math.PI * 2)
      const shade = facing > 0 ? light(color, facing * 0.22) : dark(color, -facing * 0.4)
      poly([at(i), at(i + 1), at(i + 1, height), at(i, height)], shade, 3.5)
    }
    const top = Array.from({ length: sides }, (_, i) => at(i, height))
    poly(top, light(color, 0.28), 4)
    return at
  }
  const outer = prism(300, y + 40, 128, '#d5ae78', 18)
  for (let i = 0; i < 9; i++) {
    const [ax, ay] = outer(i)
    const [bx, by] = outer(i + 1)
    const mx = (ax + bx) / 2
    if (Math.abs(mx - x) < 70) continue
    const point = (u, v) => [ax + (bx - ax) * u, ay + (by - ay) * u - v]
    poly([point(0.22, 14), point(0.78, 14), point(0.78, 78), point(0.5, 98), point(0.22, 78)], '#5a3a28', 3)
    poly([point(0.22, 14), point(0.5, 14), point(0.5, 98), point(0.22, 78)], '#ffcd72')
    neon([point(0, 108), point(1, 108)], GOLD, 4)
  }
  prism(226, y - 84, 76, '#c9895a', 16)
  prism(158, y - 156, 24, '#e0bd84', 14)
  // Flags.
  for (const [fx, fy, color] of [[x - 196, y - 150, '#a4482f'], [x + 196, y - 150, '#529ca1'], [x - 104, y - 222, GOLD], [x + 104, y - 222, '#a4482f']]) {
    stroke([[fx, fy], [fx, fy - 74]], INK, 6)
    poly([[fx, fy - 74], [fx + 52, fy - 62], [fx, fy - 46]], color, 3)
  }
  // Golden cup on the roof.
  const t = y - 306
  poly([[x - 54, t], [x + 54, t], [x + 38, t + 58], [x + 12, t + 76], [x + 10, t + 98], [x + 36, t + 114], [x - 36, t + 114], [x - 10, t + 98], [x - 12, t + 76], [x - 38, t + 58]], GOLD, 5)
  poly([[x, t], [x + 54, t], [x + 38, t + 58], [x + 12, t + 76], [x, t + 76]], '#ffd98a')
  stroke([[x - 52, t + 8], [x - 82, t + 18], [x - 66, t + 48], [x - 40, t + 52]], INK, 9)
  stroke([[x + 52, t + 8], [x + 82, t + 18], [x + 66, t + 48], [x + 40, t + 52]], INK, 9)
  lettering('$', x, t + 34, 52, '#6f8f3a', { ink: 6 })
  // Grand entrance.
  poly([[x - 68, y + 190], [x - 68, y + 102], [x - 40, y + 74], [x + 40, y + 74], [x + 68, y + 102], [x + 68, y + 190]], CREAM, 5)
  poly([[x - 48, y + 188], [x - 48, y + 112], [x - 28, y + 94], [x + 28, y + 94], [x + 48, y + 112], [x + 48, y + 188]], '#ffcf6e', 4)
  poly([[x - 48, y + 188], [x - 48, y + 112], [x - 28, y + 94], [x, y + 94], [x, y + 188]], '#ffe7a8')
  stroke([[x, y + 96], [x, y + 188]], INK, 4)
  signs.vc_arena = signboard('VC ARENA', x, y + 34, GOLD, 50)
}

// Design Studio: terracotta atelier with a giant pencil.
{
  const { x, y, color } = byId.design_studio
  const hw = 240
  const h = 215
  shadow(x, y, hw, hw / 2)
  const p = box(x, y, hw, h, color)
  windows(p, h, 'left', { cols: 4, rows: 2, v0: 0.4, v1: 0.8 })
  windows(p, h, 'right', { cols: 5, rows: 1, v0: 0.56, v1: 0.82 })
  // Mural stripes on the shaded wall.
  const face = onFace(p, 'left', h)
  for (const [lo, color2] of [[0.1, '#529ca1'], [0.18, GOLD], [0.26, CREAM]]) {
    poly([face(0.06, lo), face(0.94, lo + 0.06), face(0.94, lo + 0.12), face(0.06, lo + 0.06)], color2, 2.5)
  }
  door(p, h, 'right', { awning: '#529ca1' })
  neon([p.Lt, p.Bt, p.Rt], '#ff8fae', 4)
  neon([face(0.05, 0.34), face(0.94, 0.34)], '#ff8fae', 3)
  const roof = box(x - 40, y - h - 8, 96, 54, '#d9a066', { ink: 3 })
  windows(roof, 54, 'right', { cols: 3, rows: 1, v0: 0.1, v1: 0.9 })
  g.save()
  g.translate(x + 96, y - h - 128)
  g.rotate(0.62)
  poly([[-21, -88], [21, -88], [21, 48], [-21, 48]], GOLD, 5)
  poly([[0, -88], [21, -88], [21, 48], [0, 48]], '#ffd98a')
  poly([[-21, -112], [21, -112], [21, -88], [-21, -88]], '#c45a63', 5)
  poly([[-21, 48], [21, 48], [0, 96]], '#e9cda0', 5)
  poly([[-7, 80], [7, 80], [0, 96]], INK)
  g.restore()
  signs.design_studio = signboard('DESIGN STUDIO', x + 12, y - h - 8, color, 40)
}

// Byte Studio: a teal broadcast house with a dish and mast.
{
  const { x, y, color } = byId.byte_studio
  const hw = 240
  const h = 245
  shadow(x, y, hw, hw / 2)
  const p = box(x, y, hw, h, color)
  windows(p, h, 'right', { cols: 4, rows: 4, v0: 0.1, v1: 0.86 })
  door(p, h, 'left', { awning: '#c9573c', tall: 0.3 })
  const face = onFace(p, 'left', h)
  poly(quad(face, 0.07, 0.56, 0.93, 0.94), CREAM, 4)
  poly(quad(face, 0.11, 0.59, 0.89, 0.91), '#1d3b3a', 3)
  g.save()
  const c = face(0.5, 0.75)
  g.translate(c[0], c[1])
  g.transform(1, 0.5, 0, 1, 0, 0)
  poly([[-56, -24], [-38, -34], [38, -34], [56, -24], [56, 22], [38, 32], [-38, 32], [-56, 22]], '#8fc1b5', 4)
  for (const dx of [-22, 22]) poly([[dx - 10, -14], [dx + 10, -14], [dx + 10, 4], [dx - 10, 4]], INK)
  stroke([[-18, 15], [-6, 21], [8, 21], [20, 14]], INK, 5)
  g.restore()
  neon([p.Lt, p.Bt, p.Rt], '#77e5d6', 4)
  neon([face(0.12, 0.51), face(0.88, 0.51)], '#77e5d6')
  // Mast.
  const ax = x + 70
  const ay = y - h - 40
  stroke([[ax - 38, ay + 24], [ax, ay - 150], [ax + 38, ay + 24]], INK, 8)
  for (let i = 0; i < 5; i++) {
    const w = 34 - i * 6
    stroke([[ax - w, ay + 6 - i * 30], [ax + w - 6, ay - 18 - i * 30]], INK, 4)
  }
  haze(ax, ay - 156, 46, '#ff6a45', 0.9)
  disc(ax, ay - 156, 11, 11, '#e0492f', 3)
  // Satellite dish.
  stroke([[x - 128, y - h - 4], [x - 128, y - h - 44]], INK, 8)
  disc(x - 132, y - h - 66, 52, 36, CREAM, 5)
  disc(x - 126, y - h - 62, 34, 23, '#d9c9a4', 2)
  stroke([[x - 128, y - h - 64], [x - 92, y - h - 100]], INK, 5)
  signs.byte_studio = signboard('BYTE STUDIO', x - 18, y - h - 8, color, 42)
}

// Product Lab: boarded up under a dull dome.
{
  const { x, y, color } = byId.product_lab
  const hw = 235
  const h = 140
  const dull = mix(color, '#8a7f72', 0.55)
  shadow(x, y, hw, hw / 2)
  const p = box(x, y, hw, h, dull)
  windows(p, h, 'left', { cols: 5, rows: 2, boarded: true })
  windows(p, h, 'right', { cols: 5, rows: 1, v0: 0.56, v1: 0.9, boarded: true })
  door(p, h, 'right', { locked: true, tall: 0.46 })
  const sides = 9
  const dome = Array.from({ length: sides + 1 }, (_, i) => {
    const a = Math.PI + (i / sides) * Math.PI
    return [x - 20 + Math.cos(a) * 116, y - h + Math.sin(a) * 104]
  })
  for (let i = 0; i < sides; i++) poly([dome[i], dome[i + 1], [x - 20, y - h + 30]], mix('#9aa28c', i < sides / 2 ? '#4c4a40' : '#d9d2b0', Math.abs(i - 4) / 7), 3)
  signs.product_lab = signboard('PRODUCT LAB', x, y - h - 122, color, 36, true)
}

// Office: a closed brick block.
{
  const { x, y, color } = byId.office
  const hw = 235
  const h = 170
  const dull = mix(color, '#85776c', 0.35)
  shadow(x, y, hw, hw / 2)
  const p = box(x, y, hw, h, dull)
  windows(p, h, 'right', { cols: 5, rows: 3, boarded: true })
  windows(p, h, 'left', { cols: 5, rows: 1, v0: 0.56, v1: 0.88, boarded: true })
  door(p, h, 'left', { locked: true, tall: 0.42 })
  const top = box(x + 20, y - h - 14, 130, 62, dull, { ink: 3 })
  windows(top, 62, 'left', { cols: 4, rows: 1, v0: 0.12, v1: 0.9, boarded: true })
  windows(top, 62, 'right', { cols: 4, rows: 1, v0: 0.12, v1: 0.9, boarded: true })
  signs.office = signboard('OFFICE', x - 20, y - h - 68, color, 36, true)
}

// ---------------------------------------------------------------- street life

function billboard(x, y, top, bottom, color) {
  stroke([[x - 46, y + 38], [x - 46, y + 118]], INK, 10)
  stroke([[x + 46, y + 38], [x + 46, y + 118]], INK, 10)
  poly([[x - 84 + 8, y - 52 + 9], [x + 84 + 8, y - 52 + 9], [x + 84 + 8, y + 46 + 9], [x - 84 + 8, y + 46 + 9]], INK)
  poly([[x - 84, y - 52], [x + 84, y - 52], [x + 84, y + 46], [x - 84, y + 46]], color, 5)
  lettering(top, x, y - 16, 46, CREAM)
  lettering(bottom, x, y + 24, 21, GOLD, { font: 'OswaldBold', ink: 3, shadow: 2 })
}
billboard(142, 735, 'A OR B', 'YOU DECIDE', '#a4482f')
billboard(940, 665, 'LIVE', 'BYTE ON AIR', '#3f7f77')

for (const [x, y, s] of [
  [118, 1000, 1], [235, 940, 0.8], [880, 940, 0.9], [1010, 1120, 1.15], [648, 1100, 0.65],
  [448, 1578, 0.7], [62, 1590, 1.1], [1042, 1760, 1.05],
  [48, 2085, 1.15], [196, 2160, 0.95], [345, 2195, 0.8], [925, 2225, 1.05], [630, 2245, 0.8],
]) palm(x, y, s)

car(150, 905, '#b8452f', 1, 0.85)
car(790, 1006, '#4f7f8f', -1, 0.75)
car(100, 1535, '#d9a63f', -1, 0.9)
car(330, 2105, '#5f7a42', 1, 1.05)
car(975, 2165, '#8c4a6a', -1, 1)

// Cable car and rails mark the hill district.
stroke([[500, 2280], [500, 2900]], '#d0c3a7', 5)
stroke([[580, 2280], [580, 2900]], '#d0c3a7', 5)
shadow(540, 2640, 90, 35)
poly([[468, 2560], [612, 2560], [612, 2650], [468, 2650]], '#9c3d30', 5)
poly([[458, 2538], [622, 2538], [612, 2560], [468, 2560]], '#ead7ae', 4)
for (let x = 481; x < 605; x += 31) poly([[x, 2573], [x + 22, 2573], [x + 22, 2615], [x, 2615]], '#a8d4cc', 3)
lettering('POWELL ST', 540, 2637, 18, CREAM, { ink: 2, shadow: 1 })

// Hydrants and bins for scale.
for (const [x, y] of [[470, 1010], [612, 1465], [466, 1885], [612, 2185]]) {
  disc(x, y + 4, 16, 8, 'rgba(46,24,8,0.3)')
  poly([[x - 9, y], [x - 9, y - 24], [x - 4, y - 31], [x + 4, y - 31], [x + 9, y - 24], [x + 9, y]], '#c9452c', 3)
  stroke([[x - 14, y - 16], [x + 14, y - 16]], '#c9452c', 6)
}

// ---------------------------------------------------------------- atmosphere

g.fillStyle = linear(0, 640, 0, 1120, [
  [0, 'rgba(255,204,128,0)'],
  [0.45, 'rgba(255,204,128,0.2)'],
  [1, 'rgba(255,204,128,0)'],
])
g.fillRect(0, 640, W, 480)
haze(1080, 260, 1500, '#ffc873', 0.16)
const vignette = g.createRadialGradient(W / 2, H * 0.5, H * 0.24, W / 2, H * 0.5, H * 0.68)
vignette.addColorStop(0, 'rgba(18,18,39,0)')
vignette.addColorStop(1, 'rgba(18,18,39,0.58)')
g.fillStyle = vignette
g.fillRect(0, 0, W, H)
g.fillStyle = linear(0, 0, 0, 420, [
  [0, 'rgba(11,15,42,0.68)'],
  [1, 'rgba(11,15,42,0)'],
])
g.fillRect(0, 0, W, 420)

// Wet pavement catches the different venue lights and the street lamps.
for (const [x, y, color] of [[439, 1350, '#ff8fae'], [652, 1586, '#77e5d6'], [540, 936, GOLD], [605, 1700, '#bb9aff'], [470, 2095, '#f8ae87'], [604, 2280, '#77e5d6']]) {
  g.save()
  g.translate(x, y)
  g.scale(1, 0.44)
  haze(0, 0, 114, color, 0.29)
  for (let i = 0; i < 18; i++) {
    const py = between(-75, 122)
    const px = between(-66, 66)
    stroke([[px, py], [px + between(12, 62), py]], rgba(color, between(0.04, 0.21)), between(1, 3))
  }
  g.restore()
}

// Fine film grain across the district.

const image = g.getImageData(0, 0, W, H)
for (let i = 0; i < image.data.length; i += 4) {
  const n = (rand() - 0.5) * 8
  image.data[i] += n
  image.data[i + 1] += n
  image.data[i + 2] += n
}
g.putImageData(image, 0, 0)

// ---------------------------------------------------------------- output

mkdirSync(join(root, 'assets/city'), { recursive: true })
writeFileSync(join(root, 'assets/city/city.jpg'), await canvas.encode('jpeg', 90))

// Coastal neighbourhood tile. Artwork and walkways share the same route above.
const district = createCanvas(W, H)
const d = district.getContext('2d')
const sea = d.createLinearGradient(0, 0, W, 0)
sea.addColorStop(0, '#53516a'); sea.addColorStop(0.83, '#675e7b'); sea.addColorStop(0.84, '#958597'); sea.addColorStop(1, '#2a536b')
d.fillStyle = sea; d.fillRect(0, 0, W, H)
function districtRoad(points, color, width, dash = []) {
  d.strokeStyle = color; d.lineWidth = width; d.lineCap = 'round'; d.lineJoin = 'round'; d.setLineDash(dash)
  d.beginPath(); points.forEach(([x, y], i) => i ? d.lineTo(x, y) : d.moveTo(x, y)); d.stroke(); d.setLineDash([])
}
const streets = [DISTRICT_ROUTE, ...DISTRICT_BRANCHES.map(([i, x, y]) => [DISTRICT_ROUTE[i], [x, y]])]
for (const [color, width] of [['#8a8495', 150], ['#363a52', 118], ['#40445b', 104]]) {
  for (const street of streets) districtRoad(street, color, width)
}
for (const street of streets) districtRoad(street, '#f4d17d', 4, [25, 22])
// Buildings are placed only outside street corridors.
function nearRoad(x, y) {
  return streets.some((street) => street.slice(1).some(([bx, by], i) => {
    const [ax, ay] = street[i]; const dx = bx - ax; const dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) < 145
  }))
}
for (let y = 70; y < H; y += 170) for (let x = 75; x < 960; x += 155) {
  if (nearRoad(x, y)) continue
  const w = 95 + Math.floor(rand() * 25), h = 95 + Math.floor(rand() * 25)
  d.fillStyle = 'rgba(51,46,38,.28)'; d.fillRect(x - w / 2 + 12, y - h / 2 + 15, w, h)
  d.fillStyle = pick(['#9f8298', '#947e98', '#778997', '#877f9b']); d.fillRect(x - w / 2, y - h / 2, w, h)
  d.strokeStyle = '#302e47'; d.lineWidth = 3; d.strokeRect(x - w / 2, y - h / 2, w, h)
  d.fillStyle = '#667c91'; d.fillRect(x - w / 2 + 10, y - h / 2 + 10, w - 20, h - 20)
  d.fillStyle = '#8a9aa9'; d.fillRect(x - 10, y - 12, 35, 25)
  d.fillStyle = pick(['#ffca8e', '#f289a2', '#8cd9d2'])
  for (let wx = x - w / 2 + 12; wx < x + w / 2 - 10; wx += 14) {
    if (rand() < 0.7) d.fillRect(wx, y + h / 2 - 4, 5, 3)
  }
  d.fillStyle = '#c499b5'; d.fillRect(x - w / 2 + 2, y - h / 2 + 2, w - 4, 2)
}
// Palms and cars add street-level coastal cues without obscuring the route.
for (let y = 100; y < H; y += 215) {
  for (const x of [100, 900]) {
    if (nearRoad(x, y)) continue
    d.fillStyle = 'rgba(32,45,35,.22)'; d.beginPath(); d.ellipse(x + 15, y + 17, 32, 12, 0, 0, Math.PI * 2); d.fill()
    d.strokeStyle = '#5f6f4a'; d.lineWidth = 8
    for (let n = 0; n < 7; n++) { const angle = n * Math.PI * 2 / 7; d.beginPath(); d.moveTo(x, y); d.lineTo(x + Math.cos(angle) * 30, y + Math.sin(angle) * 23); d.stroke() }
    d.fillStyle = '#80664c'; d.beginPath(); d.arc(x, y, 5, 0, Math.PI * 2); d.fill()
  }
}
for (const [x, y, color] of [[360, 240, '#a85f52'], [720, 850, '#c5d5d5'], [340, 1500, '#e4d0a1'], [720, 1970, '#485d70'], [360, 2450, '#dbab7d']]) {
  d.fillStyle = 'rgba(0,0,0,.22)'; d.fillRect(x + 4, y + 5, 26, 48)
  d.fillStyle = color; d.fillRect(x, y, 26, 48); d.fillStyle = '#596a6c'; d.fillRect(x + 4, y + 8, 18, 12)
}
writeFileSync(join(root, 'assets/city/district.jpg'), await district.encode('jpeg', 85))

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
  height: WORLD_H,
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
}
mkdirSync(join(root, 'src/city'), { recursive: true })
writeFileSync(join(root, 'src/city/map.json'), JSON.stringify(map, null, 2) + '\n')
console.log('painted assets/city/city.jpg and src/city/map.json')
