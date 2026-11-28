// Synthesizes the soundtrack and effects, so the app owns every sample it ships.
//   cd apps/mobile/tools && npm run audio
// Output: assets/audio/*.wav (mono, 16 bit).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), '../assets/audio')
mkdirSync(out, { recursive: true })

const SR = 32000
const TAU = Math.PI * 2

let seed = 7
const noise = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return (seed / 4294967296) * 2 - 1
}
const freq = (midi) => 440 * 2 ** ((midi - 69) / 12)
const osc = {
  sine: (p) => Math.sin(TAU * p),
  saw: (p) => 2 * (p - Math.floor(p + 0.5)),
  square: (p) => (p % 1 < 0.5 ? 1 : -1),
  tri: (p) => 4 * Math.abs((p % 1) - 0.5) - 1,
}

const buffer = (seconds) => new Float32Array(Math.round(seconds * SR))

/** Adds a note. With `wrap`, tails fold back to the start so loops stay seamless. */
function tone(buf, start, length, from, { to = from, shape = 'sine', gain = 0.4, attack = 0.005, release = 0.08, cutoff = 0, wrap = false } = {}) {
  const first = Math.round(start * SR)
  const total = Math.round((length + release) * SR)
  let phase = 0
  let low = 0
  const k = cutoff ? 1 - Math.exp((-TAU * cutoff) / SR) : 1
  for (let i = 0; i < total; i++) {
    let at = first + i
    if (at >= buf.length) {
      if (!wrap) break
      at %= buf.length
    }
    const t = i / SR
    const f = from * (to / from) ** Math.min(1, t / length)
    phase += f / SR
    const env = Math.min(1, t / attack) * (t < length ? 1 : Math.max(0, 1 - (t - length) / release))
    low += k * (osc[shape](phase) - low)
    buf[at] += low * env * gain
  }
}

function hit(buf, start, length, { gain = 0.3, highpass = false, wrap = false } = {}) {
  const first = Math.round(start * SR)
  let previous = 0
  for (let i = 0; i < length * SR; i++) {
    let at = first + i
    if (at >= buf.length) {
      if (!wrap) break
      at %= buf.length
    }
    const n = noise()
    const value = highpass ? n - previous : n
    previous = n
    buf[at] += value * gain * Math.exp((-6 * i) / (length * SR))
  }
}

function save(name, buf, peak = 0.9) {
  let max = 0
  for (const v of buf) max = Math.max(max, Math.abs(v))
  const scale = max ? peak / max : 1
  const wav = Buffer.alloc(44 + buf.length * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + buf.length * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(SR, 24)
  wav.writeUInt32LE(SR * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(buf.length * 2, 40)
  buf.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * scale)) * 32767), 44 + i * 2))
  writeFileSync(join(out, `${name}.wav`), wav)
}

// ---------------------------------------------------------------- music: 16 bars, A minor, 100 BPM
{
  const beat = 60 / 100
  const bar = beat * 4
  const music = buffer(bar * 16)
  const chords = [
    [57, 60, 64], // Am
    [53, 57, 60], // F
    [48, 52, 55], // C
    [55, 59, 62], // G
  ]
  for (let b = 0; b < 16; b++) {
    const chord = chords[Math.floor(b / 2) % 4]
    const at = b * bar
    for (const note of chord) {
      for (const detune of [-0.07, 0.07]) {
        tone(music, at, bar * 0.92, freq(note + 12 + detune), { shape: 'saw', gain: 0.035, attack: 0.35, release: 0.5, cutoff: 1100, wrap: true })
      }
    }
    for (let s = 0; s < 8; s++) {
      const octave = s % 4 === 3 ? 12 : 0
      tone(music, at + s * (beat / 2), beat * 0.34, freq(chord[0] - 24 + octave), { shape: 'saw', gain: 0.17, release: 0.07, cutoff: 480, wrap: true })
    }
    if (b >= 4) {
      for (let s = 0; s < 16; s++) {
        const note = chord[[0, 1, 2, 1][s % 4]] + (s >= 8 ? 24 : 12)
        const level = b >= 8 ? 0.05 : 0.028
        tone(music, at + s * (beat / 4), beat * 0.12, freq(note), { shape: 'square', gain: level, release: 0.14, cutoff: 2600, wrap: true })
      }
    }
    for (let q = 0; q < 4; q++) {
      tone(music, at + q * beat, 0.12, 120, { to: 42, gain: 0.55, release: 0.06, wrap: true })
      if (q % 2 === 1) {
        hit(music, at + q * beat, 0.19, { gain: 0.16, wrap: true })
        tone(music, at + q * beat, 0.08, 220, { to: 160, shape: 'tri', gain: 0.12, wrap: true })
      }
      hit(music, at + q * beat + beat / 2, 0.05, { gain: 0.07, highpass: true, wrap: true })
    }
    if (b >= 8 && b % 2 === 0) {
      const phrase = [chord[2] + 12, chord[1] + 12, chord[0] + 24]
      phrase.forEach((note, i) =>
        tone(music, at + beat * (1 + i * 1.5), beat * 1.1, freq(note), { shape: 'tri', gain: 0.09, attack: 0.04, release: 0.6, wrap: true }),
      )
    }
  }
  save('music', music, 0.75)
}

// ---------------------------------------------------------------- effects
function effect(name, seconds, paint, peak) {
  const buf = buffer(seconds)
  paint(buf)
  save(name, buf, peak)
}

effect('tap', 0.09, (b) => tone(b, 0, 0.03, 1200, { to: 800, shape: 'tri', release: 0.04 }), 0.5)
effect('step', 0.07, (b) => hit(b, 0, 0.05, { gain: 0.4 }), 0.22)
effect('door', 0.55, (b) => {
  tone(b, 0, 0.35, 180, { to: 720, shape: 'saw', cutoff: 1800, release: 0.15 })
  hit(b, 0, 0.4, { gain: 0.12, highpass: true })
}, 0.6)
effect('locked', 0.35, (b) => {
  tone(b, 0, 0.09, 150, { shape: 'square', cutoff: 900 })
  tone(b, 0.14, 0.12, 110, { shape: 'square', cutoff: 900 })
}, 0.55)
effect('vote', 0.5, (b) => {
  tone(b, 0, 0.08, freq(69), { shape: 'tri' })
  tone(b, 0.08, 0.2, freq(76), { shape: 'tri', release: 0.2 })
  hit(b, 0, 0.18, { gain: 0.1, highpass: true })
}, 0.7)
effect('coins', 1.9, (b) => {
  for (let i = 0; i < 26; i++) {
    const at = (i / 26) ** 1.4 * 1.25
    const note = 88 + [0, 4, 7, 12][i % 4]
    tone(b, at, 0.02, freq(note), { shape: 'square', gain: 0.14, release: 0.2, cutoff: 6000 })
    tone(b, at + 0.035, 0.02, freq(note + 5), { gain: 0.2, release: 0.25 })
  }
  for (const note of [69, 73, 76, 81]) tone(b, 0.55, 0.7, freq(note), { shape: 'saw', gain: 0.08, release: 0.55, cutoff: 3000 })
}, 0.85)
effect('error', 0.45, (b) => {
  tone(b, 0, 0.16, 330, { to: 300, shape: 'saw', cutoff: 1500 })
  tone(b, 0.18, 0.2, 220, { to: 180, shape: 'saw', cutoff: 1500 })
}, 0.55)
effect('bounty', 1.2, (b) => {
  for (let i = 0; i < 3; i++) {
    tone(b, i * 0.2, 0.09, freq(83), { shape: 'square', gain: 0.2, cutoff: 5000 })
    tone(b, i * 0.2 + 0.09, 0.09, freq(90), { shape: 'square', gain: 0.2, cutoff: 5000 })
  }
  tone(b, 0.62, 0.3, freq(95), { gain: 0.35, release: 0.25 })
}, 0.85)
effect('slam', 1.1, (b) => {
  tone(b, 0, 0.5, 160, { to: 36, gain: 0.8, release: 0.4 })
  hit(b, 0, 0.55, { gain: 0.35 })
  tone(b, 0.05, 0.6, freq(45), { shape: 'saw', gain: 0.18, cutoff: 700, release: 0.4 })
}, 0.95)
effect('whoosh', 0.8, (b) => {
  for (let i = 0; i < 24; i++) hit(b, i * 0.022, 0.09, { gain: 0.04 + Math.sin((i / 24) * Math.PI) * 0.18, highpass: i > 12 })
}, 0.5)
effect('sting', 1.0, (b) => {
  ;[57, 64, 69, 76].forEach((note, i) => tone(b, i * 0.07, 0.4, freq(note), { shape: 'saw', gain: 0.18, cutoff: 3200, release: 0.35 }))
  tone(b, 0, 0.3, 110, { to: 55, gain: 0.5 })
}, 0.8)

console.log('audio written to assets/audio')
