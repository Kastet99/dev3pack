// Everything that moves on top of the painting: birds, a banner plane, evening
// dust, door markers and the signs on closed buildings. Painting coordinates.
import { Circle, Group, Path, RadialGradient, Skia, SkFont, SkPath, Text as SkiaText, vec } from '@shopify/react-native-skia'
import { useMemo } from 'react'
import { SharedValue, useDerivedValue } from 'react-native-reanimated'
import map from './map.json'

type Clock = { clock: SharedValue<number> }
type Building = (typeof map.buildings)[number]

const INK = '#141528'
const CREAM = '#fff1e9'
const nodes = map.nodes as Record<string, { x: number; y: number }>

function polygon(points: number[][]): SkPath {
  const builder = Skia.PathBuilder.Make()
  points.forEach(([x, y], i) => (i ? builder.lineTo(x!, y!) : builder.moveTo(x!, y!)))
  return builder.close().build()
}

/** A flat shape with an inked edge, matching the painting. */
function Inked({ path, color, ink = 5 }: { path: SkPath; color: string; ink?: number }) {
  return (
    <>
      <Path path={path} color={color} />
      <Path path={path} color={INK} style="stroke" strokeWidth={ink} strokeJoin="round" />
    </>
  )
}

export function Sun({ clock }: Clock) {
  const opacity = useDerivedValue(() => 0.45 + 0.2 * Math.sin(clock.get() / 1400))
  return (
    <Circle cx={820} cy={330} r={330} opacity={opacity}>
      <RadialGradient c={vec(820, 330)} r={330} colors={['#ffbda459', '#ffbda400']} />
    </Circle>
  )
}

const FLOCK = [
  { dx: 0, dy: 0, s: 1 },
  { dx: -58, dy: 26, s: 0.8 },
  { dx: -46, dy: -30, s: 0.7 },
  { dx: -118, dy: 6, s: 0.6 },
]

export function Birds({ clock }: Clock) {
  const path = useDerivedValue(() => {
    const t = clock.get()
    const lead = ((t * 0.07) % 1600) - 200
    const builder = Skia.PathBuilder.Make()
    FLOCK.forEach((bird, i) => {
      const x = lead + bird.dx
      const y = 470 + bird.dy + Math.sin(t / 900 + i) * 14
      const flap = Math.sin(t / 140 + i * 1.7) * 13 * bird.s
      builder.moveTo(x - 24 * bird.s, y - flap).lineTo(x, y).lineTo(x + 24 * bird.s, y - flap)
    })
    return builder.build()
  })
  return <Path path={path} style="stroke" strokeWidth={6} strokeJoin="round" strokeCap="round" color="#24283bcc" />
}

/** A small prop plane towing a banner across the evening sky. */
export function BannerPlane({ clock, font }: Clock & { font: SkFont | null }) {
  const label = 'YOUR TASTE PAYS'
  const width = font ? font.measureText(label).width + 44 : 320
  const transform = useDerivedValue(() => {
    const t = clock.get()
    return [{ translateX: 1250 - ((t * 0.085 + 520) % 2300) }, { translateY: 215 + Math.sin(t / 800) * 8 }]
  })
  const wave = useDerivedValue(() => [{ skewY: Math.sin(clock.get() / 260) * 0.015 }])
  const propeller = useDerivedValue(() => [{ scaleY: Math.abs(Math.sin(clock.get() / 45)) + 0.15 }])
  const shapes = useMemo(
    () => ({
      body: polygon([[0, 0], [24, -16], [96, -12], [128, -30], [130, 4], [92, 16], [22, 14]]),
      wing: polygon([[40, -4], [78, -4], [96, 30], [70, 32]]),
      blade: polygon([[-6, -30], [2, -30], [2, 30], [-6, 30]]),
      banner: polygon([[170, -34], [170 + width, -30], [152 + width, 0], [170 + width, 30], [170, 34]]),
    }),
    [width],
  )
  return (
    <Group transform={transform}>
      <Path path={Skia.PathBuilder.Make().moveTo(124, -6).lineTo(170, -34).moveTo(124, -6).lineTo(170, 34).build()} style="stroke" strokeWidth={3} color={INK} />
      <Group transform={wave}>
        <Inked path={shapes.banner} color={CREAM} />
        {font ? <SkiaText x={188} y={13} text={label} font={font} color="#824864" /> : null}
      </Group>
      <Inked path={shapes.body} color="#c9573c" />
      <Inked path={shapes.wing} color="#e7b15c" />
      <Group transform={propeller} origin={vec(-2, 0)}>
        <Path path={shapes.blade} color={INK} />
      </Group>
    </Group>
  )
}

const MOTES = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 397) % 1180,
  y: 760 + ((i * 911) % 1580),
  speed: 0.012 + ((i * 53) % 90) / 5000,
}))

/** Warm dust drifting through the low light. */
export function Dust({ clock }: Clock) {
  const path = useDerivedValue(() => {
    const t = clock.get()
    const builder = Skia.PathBuilder.Make()
    for (let i = 0; i < MOTES.length; i++) {
      const mote = MOTES[i]!
      const x = ((mote.x + t * mote.speed) % 1180) - 50
      const y = mote.y + Math.sin(t / 1300 + i) * 26
      builder.moveTo(x, y).lineTo(x + 1, y)
    }
    return builder.build()
  })
  return <Path path={path} style="stroke" strokeWidth={7} strokeCap="round" color="#b9abd755" />
}

/** Open doors get a spinning marker; closed ones wear a swinging sign. */
export function Doors({ clock, font }: Clock & { font: SkFont | null }) {
  return (
    <Group>
      {map.buildings.map((building, i) =>
        building.locked ? (
          <ClosedSign key={building.id} clock={clock} building={building} font={font} phase={i * 700} />
        ) : (
          <Marker key={building.id} clock={clock} building={building} phase={i * 800} />
        ),
      )}
    </Group>
  )
}

function Marker({ clock, building, phase }: Clock & { building: Building; phase: number }) {
  const { x, y } = nodes[building.door]!
  const color = building.color
  const wave = useDerivedValue(() => ((clock.get() + phase) % 1500) / 1500)
  const ringTransform = useDerivedValue(() => [{ scale: 0.55 + wave.get() * 0.85 }])
  const ringOpacity = useDerivedValue(() => 1 - wave.get())
  // Bob, and fake a spin by squeezing the arrow's width.
  const arrow = useDerivedValue(() => [
    { translateX: x },
    { translateY: y - 196 + Math.sin((clock.get() + phase) / 250) * 14 },
    { scaleX: 0.3 + 0.7 * Math.abs(Math.cos((clock.get() + phase) / 520)) },
  ])
  const shapes = useMemo(
    () => ({
      full: polygon([[-20, -52], [20, -52], [20, -12], [44, -12], [0, 36], [-44, -12], [-20, -12]]),
      shade: polygon([[0, -52], [20, -52], [20, -12], [44, -12], [0, 36]]),
      base: Skia.PathBuilder.Make().addOval(Skia.XYWHRect(x - 62, y - 31, 124, 62)).build(),
    }),
    [x, y],
  )
  return (
    <Group>
      <Path path={shapes.base} color={`${color}55`} />
      <Group transform={ringTransform} origin={vec(x, y)} opacity={ringOpacity}>
        <Path path={shapes.base} style="stroke" strokeWidth={9} color={CREAM} />
      </Group>
      <Path path={shapes.base} style="stroke" strokeWidth={5} color={color} />
      <Group transform={arrow}>
        <Path path={shapes.full} color="#ffcf87" />
        <Path path={shapes.shade} color="#ee8a85" />
        <Path path={shapes.full} color={INK} style="stroke" strokeWidth={7} strokeJoin="round" />
      </Group>
    </Group>
  )
}

function ClosedSign({ clock, building, font, phase }: Clock & { building: Building; font: SkFont | null; phase: number }) {
  const x = building.center.x
  const y = building.center.y + 40
  const label = 'CLOSED'
  const width = font ? font.measureText(label).width : 100
  const swing = useDerivedValue(() => [{ rotate: Math.sin((clock.get() + phase) / 900) * 0.07 }])
  const plate = useMemo(
    () => polygon([[x - width / 2 - 24, y - 6], [x + width / 2 + 24, y - 6], [x + width / 2 + 24, y + 52], [x - width / 2 - 24, y + 52]]),
    [width, x, y],
  )
  const chains = useMemo(
    () =>
      Skia.PathBuilder.Make()
        .moveTo(x - width / 2, y - 6)
        .lineTo(x, y - 50)
        .lineTo(x + width / 2, y - 6)
        .build(),
    [width, x, y],
  )
  return (
    <Group transform={swing} origin={vec(x, y - 50)}>
      <Path path={chains} style="stroke" strokeWidth={5} color={INK} />
      <Circle cx={x} cy={y - 50} r={9} color={INK} />
      <Inked path={plate} color="#824864" ink={6} />
      {font ? <SkiaText x={x - width / 2} y={y + 38} text={label} font={font} color={CREAM} /> : null}
    </Group>
  )
}

/** Ring that marks where the player is heading. */
export function Target({ clock, x, y, visible }: Clock & { x: SharedValue<number>; y: SharedValue<number>; visible: SharedValue<number> }) {
  const transform = useDerivedValue(() => [
    { translateX: x.get() },
    { translateY: y.get() },
    { scale: 0.75 + 0.35 * ((clock.get() % 800) / 800) },
  ])
  const opacity = useDerivedValue(() => visible.get() * (1 - (clock.get() % 800) / 800))
  const ring = useMemo(() => Skia.PathBuilder.Make().addOval(Skia.XYWHRect(-46, -23, 92, 46)).build(), [])
  return (
    <Group transform={transform} opacity={opacity}>
      <Path path={ring} color={CREAM} style="stroke" strokeWidth={7} />
    </Group>
  )
}
