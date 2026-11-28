// The payday moment: a fountain of coins drawn in Skia.
import { Canvas, Circle, Group, RadialGradient, vec } from '@shopify/react-native-skia'
import { useEffect } from 'react'
import { StyleSheet, useWindowDimensions } from 'react-native'
import { Easing, SharedValue, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated'

const SECONDS = 2.8

// Fixed pseudo-random spread so every burst looks full.
const COINS = Array.from({ length: 64 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
  return {
    vx: (r(1) - 0.5) * 520,
    vy: -(420 + r(2) * 620),
    delay: r(3) * 0.35,
    spin: 5 + r(4) * 12,
    size: 8 + r(5) * 11,
  }
})

export function CoinBurst() {
  const { width, height } = useWindowDimensions()
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withTiming(SECONDS, { duration: SECONDS * 1000, easing: Easing.linear })
  }, [t])
  const flash = useDerivedValue(() => Math.max(0, 1 - t.get() * 1.6))
  const origin = { x: width / 2, y: height * 0.55 }

  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Circle cx={origin.x} cy={origin.y} r={width * 0.8} opacity={flash}>
        <RadialGradient c={vec(origin.x, origin.y)} r={width * 0.8} colors={['#ffe9a8', '#ffb93800']} />
      </Circle>
      {COINS.map((coin, i) => (
        <Coin key={i} t={t} x={origin.x} y={origin.y} {...coin} />
      ))}
    </Canvas>
  )
}

function Coin({ t, x, y, vx, vy, delay, spin, size }: { t: SharedValue<number>; x: number; y: number } & (typeof COINS)[number]) {
  const transform = useDerivedValue(() => {
    const s = Math.max(0, t.get() - delay)
    return [
      { translateX: x + vx * s },
      { translateY: y + vy * s + 640 * s * s },
      { scaleX: 0.12 + 0.88 * Math.abs(Math.cos(s * spin)) },
    ]
  })
  const opacity = useDerivedValue(() => {
    const s = t.get() - delay
    return s <= 0 ? 0 : Math.max(0, Math.min(1, (2.4 - s) * 1.8))
  })
  return (
    <Group transform={transform} opacity={opacity}>
      <Circle cx={0} cy={0} r={size} color="#e08a00" />
      <Circle cx={0} cy={0} r={size * 0.82} color="#ffc83d" />
      <Circle cx={0} cy={0} r={size * 0.5} color="#fff0b0" style="stroke" strokeWidth={size * 0.16} />
    </Group>
  )
}
