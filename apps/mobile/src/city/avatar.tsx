// The player: a hooded runner drawn in Skia, animated entirely on the UI thread.
// Local coordinates have the feet at (0, 0) and the head near y = -112.
import { Circle, Group, LinearGradient, Oval, Path, RadialGradient, RoundedRect, Skia, vec } from '@shopify/react-native-skia'
import { SharedValue, useDerivedValue } from 'react-native-reanimated'

export interface AvatarMotion {
  x: SharedValue<number>
  y: SharedValue<number>
  /** 1 faces right, -1 faces left. */
  facing: SharedValue<number>
  /** Radians through the walk cycle. */
  stride: SharedValue<number>
  /** 0 standing, 1 walking, eased. */
  walking: SharedValue<number>
  clock: SharedValue<number>
}

export function Avatar({ x, y, facing, stride, walking, clock }: AvatarMotion) {
  // Slightly smaller further up the street, for depth.
  const place = useDerivedValue(() => {
    const depth = 0.82 + 0.34 * Math.max(0, Math.min(1, (y.get() - 900) / 1250))
    return [{ translateX: x.get() }, { translateY: y.get() }, { scale: depth }]
  })
  const body = useDerivedValue(() => {
    const bob = walking.get() * -Math.abs(Math.sin(stride.get())) * 7
    const breathe = (1 - walking.get()) * Math.sin(clock.get() / 520) * 1.8
    return [{ translateY: bob + breathe }, { scaleX: facing.get() }]
  })

  // Each limb reads the shared values directly: Reanimated only tracks what a
  // worklet captures itself, not what a callback passed into it captures.
  const farLeg = useDerivedValue(() => {
    const swing = Math.sin(stride.get() + Math.PI) * walking.get()
    const lift = Math.max(0, Math.cos(stride.get() + Math.PI)) * walking.get() * 12
    return Skia.PathBuilder.Make()
      .moveTo(-5, -44)
      .lineTo(-8 + swing * 12, -23 - lift / 2)
      .lineTo(-9 + swing * 22, -3 - lift)
      .build()
  })
  const nearLeg = useDerivedValue(() => {
    const swing = Math.sin(stride.get()) * walking.get()
    const lift = Math.max(0, Math.cos(stride.get())) * walking.get() * 12
    return Skia.PathBuilder.Make()
      .moveTo(7, -44)
      .lineTo(9 + swing * 12, -23 - lift / 2)
      .lineTo(10 + swing * 22, -3 - lift)
      .build()
  })
  const farArm = useDerivedValue(() => {
    const swing = Math.sin(stride.get()) * walking.get()
    return Skia.PathBuilder.Make()
      .moveTo(-12, -75)
      .lineTo(-22 - swing * 8, -60)
      .lineTo(-21 - swing * 19, -44)
      .build()
  })
  const nearArm = useDerivedValue(() => {
    const swing = Math.sin(stride.get() + Math.PI) * walking.get()
    return Skia.PathBuilder.Make()
      .moveTo(10, -75)
      .lineTo(19 - swing * 8, -59)
      .lineTo(17 - swing * 20, -43)
      .build()
  })

  const ring = useDerivedValue(() => 0.5 + 0.35 * Math.sin(clock.get() / 340))

  return (
    <Group transform={place}>
      <Oval x={-52} y={-20} width={104} height={40}>
        <RadialGradient c={vec(0, 0)} r={52} colors={['#35e8ffaa', '#35e8ff00']} />
      </Oval>
      <Oval x={-27} y={-10} width={54} height={20} color="#000000aa" />
      <Oval x={-36} y={-15} width={72} height={30} color="#35e8ff" style="stroke" strokeWidth={3} opacity={ring} />
      <Group transform={body}>
        <Path path={farArm} style="stroke" strokeWidth={10} strokeCap="round" strokeJoin="round" color="#8a1f78" />
        <Path path={farLeg} style="stroke" strokeWidth={12} strokeCap="round" strokeJoin="round" color="#2b2470" />
        <RoundedRect x={-30} y={-80} width={18} height={30} r={7} color="#35e8ff" />
        <Path path={nearLeg} style="stroke" strokeWidth={12} strokeCap="round" strokeJoin="round" color="#463bab" />
        <RoundedRect x={-18} y={-86} width={36} height={48} r={15}>
          <LinearGradient start={vec(-18, -86)} end={vec(18, -38)} colors={['#ff7ae0', '#c01f9c']} />
        </RoundedRect>
        <RoundedRect x={-2} y={-76} width={3} height={28} r={1.5} color="#ffffff88" />
        <Path path={nearArm} style="stroke" strokeWidth={10} strokeCap="round" strokeJoin="round" color="#ff5fd6" />
        <Circle cx={1} cy={-103} r={22} color="#ff4fd0" />
        <Circle cx={5} cy={-101} r={16} color="#140c33" />
        <RoundedRect x={1} y={-108} width={22} height={10} r={5} color="#aef8ff" />
        <Circle cx={14} cy={-103} r={20} opacity={0.5}>
          <RadialGradient c={vec(14, -103)} r={20} colors={['#35e8ff', '#35e8ff00']} />
        </Circle>
      </Group>
    </Group>
  )
}
