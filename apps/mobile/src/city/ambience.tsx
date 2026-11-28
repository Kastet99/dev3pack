// Everything that moves on top of the painting: searchlights, flicker, traffic,
// road pulses, door beacons, locks and rain. Coordinates are painting pixels.
import {
  Circle,
  Group,
  LinearGradient,
  Oval,
  Path,
  RadialGradient,
  Rect,
  RoundedRect,
  SkFont,
  Skia,
  Text as SkiaText,
  vec,
} from '@shopify/react-native-skia'
import { useMemo } from 'react'
import { SharedValue, useDerivedValue } from 'react-native-reanimated'
import map from './map.json'

type Clock = { clock: SharedValue<number> }
type Building = (typeof map.buildings)[number]

const nodes = map.nodes as Record<string, { x: number; y: number }>

export function Searchlights({ clock }: Clock) {
  return (
    <Group blendMode="screen">
      {map.searchlights.map((light, i) => (
        <Beam key={i} clock={clock} x={light.x} y={light.y} phase={i * 2.4} />
      ))}
    </Group>
  )
}

function Beam({ clock, x, y, phase }: Clock & { x: number; y: number; phase: number }) {
  const transform = useDerivedValue(() => [{ rotate: Math.sin(clock.get() / 2100 + phase) * 0.5 }])
  const path = useMemo(
    () =>
      Skia.PathBuilder.Make()
        .moveTo(x - 8, y)
        .lineTo(x - 90, y - 620)
        .lineTo(x + 90, y - 620)
        .lineTo(x + 8, y)
        .close()
        .build(),
    [x, y],
  )
  return (
    <Group transform={transform} origin={vec(x, y)}>
      <Path path={path}>
        <LinearGradient start={vec(x, y)} end={vec(x, y - 620)} colors={['#ffd98a55', '#ffd98a00']} />
      </Path>
    </Group>
  )
}

export function Flicker({ clock }: Clock) {
  return (
    <Group blendMode="screen">
      {map.flicker.map((spot, i) => (
        <FlickerSpot key={i} clock={clock} {...spot} phase={i * 1733} />
      ))}
      {map.buildings
        .filter((b) => !b.locked)
        .map((b, i) => (
          <SignGlow key={b.id} clock={clock} building={b} phase={i * 911} />
        ))}
    </Group>
  )
}

function FlickerSpot({ clock, x, y, r, color, phase }: Clock & { x: number; y: number; r: number; color: string; phase: number }) {
  const opacity = useDerivedValue(() => {
    const t = clock.get() + phase
    // Mostly steady, with a short stutter every few seconds.
    const stutter = t % 4300 < 260 ? (Math.floor(t / 45) % 2) * 0.7 : 0
    return Math.max(0, 0.45 + 0.35 * Math.sin(t / 420) - stutter)
  })
  return (
    <Circle cx={x} cy={y} r={r} opacity={opacity}>
      <RadialGradient c={vec(x, y)} r={r} colors={[`${color}cc`, `${color}00`]} />
    </Circle>
  )
}

function SignGlow({ clock, building, phase }: Clock & { building: Building; phase: number }) {
  const { x, y, w, h } = building.sign
  const opacity = useDerivedValue(() => 0.18 + 0.2 * Math.max(0, Math.sin((clock.get() + phase) / 650)))
  return (
    <Oval x={x - w * 0.75} y={y - h * 1.2} width={w * 1.5} height={h * 2.4} opacity={opacity}>
      <RadialGradient c={vec(x, y)} r={w * 0.75} colors={[`${building.color}aa`, `${building.color}00`]} />
    </Oval>
  )
}

/** Bright packets running along the walkways. */
export function RoadPulses({ clock }: Clock) {
  return (
    <Group blendMode="screen">
      {map.edges.map(([from, to], i) => (
        <Pulse key={i} clock={clock} a={nodes[from!]!} b={nodes[to!]!} phase={i * 0.37} />
      ))}
    </Group>
  )
}

function Pulse({ clock, a, b, phase }: Clock & { a: { x: number; y: number }; b: { x: number; y: number }; phase: number }) {
  const t = useDerivedValue(() => (clock.get() / 1900 + phase) % 1)
  const cx = useDerivedValue(() => a.x + (b.x - a.x) * t.get())
  const cy = useDerivedValue(() => a.y + (b.y - a.y) * t.get())
  const opacity = useDerivedValue(() => Math.sin(t.get() * Math.PI) * 0.85)
  return (
    <Group opacity={opacity}>
      <Circle cx={cx} cy={cy} r={16} color="#35e8ff44" />
      <Circle cx={cx} cy={cy} r={5} color="#d6fbff" />
    </Group>
  )
}

const CARS = [
  { y: 470, speed: 0.13, direction: 1, color: '#ff4fd0', offset: 0 },
  { y: 590, speed: 0.09, direction: -1, color: '#35e8ff', offset: 1500 },
  { y: 245, speed: 0.07, direction: 1, color: '#ffd27a', offset: 3100 },
]

export function Traffic({ clock }: Clock) {
  return (
    <Group blendMode="screen">
      {CARS.map((car, i) => (
        <Car key={i} clock={clock} {...car} />
      ))}
    </Group>
  )
}

function Car({ clock, y, speed, direction, color, offset }: Clock & (typeof CARS)[number]) {
  const { width } = map
  const transform = useDerivedValue(() => {
    const travel = ((clock.get() * speed + offset) % 1900) - 300
    const x = direction > 0 ? travel : width - travel
    return [{ translateX: x }, { translateY: y + Math.sin(clock.get() / 700 + offset) * 6 }, { scaleX: direction }]
  })
  return (
    <Group transform={transform}>
      <Rect x={-150} y={-2} width={150} height={4}>
        <LinearGradient start={vec(-150, 0)} end={vec(0, 0)} colors={[`${color}00`, color]} />
      </Rect>
      <RoundedRect x={-6} y={-6} width={36} height={12} r={6} color={color} />
      <Circle cx={27} cy={0} r={3} color="#ffffff" />
    </Group>
  )
}

/** Open doors breathe light and point a chevron at themselves; locked ones wear a padlock. */
export function Doors({ clock, font }: Clock & { font: SkFont | null }) {
  return (
    <Group>
      {map.buildings.map((building, i) =>
        building.locked ? (
          <Lock key={building.id} building={building} font={font} />
        ) : (
          <Beacon key={building.id} clock={clock} building={building} phase={i * 800} />
        ),
      )}
    </Group>
  )
}

function Beacon({ clock, building, phase }: Clock & { building: Building; phase: number }) {
  const { x, y } = nodes[building.door]!
  const color = building.color
  const wave = useDerivedValue(() => ((clock.get() + phase) % 1700) / 1700)
  const ringTransform = useDerivedValue(() => [{ scale: 0.5 + wave.get() * 0.9 }])
  const ringOpacity = useDerivedValue(() => 1 - wave.get())
  const columnOpacity = useDerivedValue(() => 0.45 + 0.3 * Math.sin((clock.get() + phase) / 380))
  const bounce = useDerivedValue(() => [{ translateY: Math.sin((clock.get() + phase) / 260) * 10 }])
  const chevron = useMemo(
    () => Skia.PathBuilder.Make().moveTo(x - 24, y - 196).lineTo(x, y - 172).lineTo(x + 24, y - 196).build(),
    [x, y],
  )
  return (
    <Group>
      <Group blendMode="screen">
        <Rect x={x - 50} y={y - 190} width={100} height={190} opacity={columnOpacity}>
          <LinearGradient start={vec(x, y)} end={vec(x, y - 190)} colors={[`${color}99`, `${color}00`]} />
        </Rect>
        <Group transform={ringTransform} origin={vec(x, y)} opacity={ringOpacity}>
          <Oval x={x - 70} y={y - 35} width={140} height={70} color={color} style="stroke" strokeWidth={5} />
        </Group>
        <Oval x={x - 44} y={y - 22} width={88} height={44}>
          <RadialGradient c={vec(x, y)} r={44} colors={[`${color}ee`, `${color}00`]} />
        </Oval>
      </Group>
      <Group transform={bounce}>
        <Path path={chevron} style="stroke" strokeWidth={15} strokeCap="round" strokeJoin="round" color={`${color}66`} />
        <Path path={chevron} style="stroke" strokeWidth={6} strokeCap="round" strokeJoin="round" color="#ffffff" />
      </Group>
    </Group>
  )
}

function Lock({ building, font }: { building: Building; font: SkFont | null }) {
  const x = building.center.x
  const y = building.center.y + 40
  const label = 'LOCKED'
  const width = font ? font.measureText(label).width : 0
  return (
    <Group>
      <Circle cx={x} cy={y} r={46} color="#080519e6" />
      <Circle cx={x} cy={y} r={46} color="#8b8fb8" style="stroke" strokeWidth={3} />
      <Oval x={x - 13} y={y - 28} width={26} height={30} color="#d7d9f5" style="stroke" strokeWidth={6} />
      <RoundedRect x={x - 21} y={y - 8} width={42} height={31} r={7} color="#d7d9f5" />
      <Circle cx={x} cy={y + 5} r={5} color="#080519" />
      {font ? (
        <>
          <RoundedRect x={x - width / 2 - 14} y={y + 56} width={width + 28} height={40} r={20} color="#080519e6" />
          <SkiaText x={x - width / 2} y={y + 84} text={label} font={font} color="#d7d9f5" />
        </>
      ) : null}
    </Group>
  )
}

const DROPS = Array.from({ length: 90 }, (_, i) => ({
  x: ((i * 397) % 1180) - 40,
  y: (i * 911) % 2340,
  speed: 1.1 + ((i * 53) % 90) / 100,
}))

export function Rain({ clock }: Clock) {
  const path = useDerivedValue(() => {
    const builder = Skia.PathBuilder.Make()
    const t = clock.get()
    for (const drop of DROPS) {
      const y = (drop.y + t * drop.speed) % 2400
      const x = drop.x - y * 0.12 + 140
      builder.moveTo(x, y).lineTo(x - 5, y + 36)
    }
    return builder.build()
  })
  return <Path path={path} style="stroke" strokeWidth={2} strokeCap="round" color="#a9d8ff38" />
}

/** Ring that marks where the player is heading. */
export function Target({ clock, x, y, visible }: Clock & { x: SharedValue<number>; y: SharedValue<number>; visible: SharedValue<number> }) {
  const transform = useDerivedValue(() => [
    { translateX: x.get() },
    { translateY: y.get() },
    { scale: 0.75 + 0.35 * ((clock.get() % 800) / 800) },
  ])
  const opacity = useDerivedValue(() => visible.get() * (1 - (clock.get() % 800) / 800))
  return (
    <Group transform={transform} opacity={opacity}>
      <Oval x={-46} y={-23} width={92} height={46} color="#ffffff" style="stroke" strokeWidth={4} />
    </Group>
  )
}
