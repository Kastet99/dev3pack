// The player: an original low-poly founder (backwards cap, mustard bomber,
// laptop bag), animated entirely on the UI thread.
// Local coordinates have the feet at (0, 0) and the head near y = -122.
import { Group, Oval, Path, Skia, SkPath } from '@shopify/react-native-skia'
import { useMemo } from 'react'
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

const INK = '#231a12'

function polygon(points: number[][]): SkPath {
  const builder = Skia.PathBuilder.Make()
  points.forEach(([x, y], i) => (i ? builder.lineTo(x!, y!) : builder.moveTo(x!, y!)))
  return builder.close().build()
}

export function Avatar({ x, y, facing, stride, walking, clock }: AvatarMotion) {
  // Slightly smaller further up the street, for depth.
  const place = useDerivedValue(() => {
    const depth = 0.84 + 0.36 * Math.max(0, Math.min(1, (y.get() - 900) / 1250))
    return [{ translateX: x.get() }, { translateY: y.get() }, { scale: depth }]
  })
  const body = useDerivedValue(() => {
    const bob = walking.get() * -Math.abs(Math.sin(stride.get())) * 6
    const breathe = (1 - walking.get()) * Math.sin(clock.get() / 560) * 1.6
    return [{ translateY: bob + breathe }, { scaleX: facing.get() }]
  })

  // Each limb reads the shared values directly: Reanimated only tracks what a
  // worklet captures itself, not what a callback passed into it captures.
  const farLeg = useDerivedValue(() => {
    const swing = Math.sin(stride.get() + Math.PI) * walking.get()
    const lift = Math.max(0, Math.cos(stride.get() + Math.PI)) * walking.get() * 12
    return Skia.PathBuilder.Make()
      .moveTo(-7, -48)
      .lineTo(-10 + swing * 12, -26 - lift / 2)
      .lineTo(-11 + swing * 22, -7 - lift)
      .build()
  })
  const farShoe = useDerivedValue(() => {
    const swing = Math.sin(stride.get() + Math.PI) * walking.get()
    const lift = Math.max(0, Math.cos(stride.get() + Math.PI)) * walking.get() * 12
    const fx = -11 + swing * 22
    return Skia.PathBuilder.Make()
      .moveTo(fx - 8, -4 - lift)
      .lineTo(fx + 10, -4 - lift)
      .build()
  })
  const nearLeg = useDerivedValue(() => {
    const swing = Math.sin(stride.get()) * walking.get()
    const lift = Math.max(0, Math.cos(stride.get())) * walking.get() * 12
    return Skia.PathBuilder.Make()
      .moveTo(8, -48)
      .lineTo(10 + swing * 12, -26 - lift / 2)
      .lineTo(11 + swing * 22, -7 - lift)
      .build()
  })
  const nearShoe = useDerivedValue(() => {
    const swing = Math.sin(stride.get()) * walking.get()
    const lift = Math.max(0, Math.cos(stride.get())) * walking.get() * 12
    const fx = 11 + swing * 22
    return Skia.PathBuilder.Make()
      .moveTo(fx - 8, -3 - lift)
      .lineTo(fx + 11, -3 - lift)
      .build()
  })
  const farArm = useDerivedValue(() => {
    const swing = Math.sin(stride.get()) * walking.get()
    return Skia.PathBuilder.Make()
      .moveTo(-14, -84)
      .lineTo(-24 - swing * 8, -67)
      .lineTo(-23 - swing * 19, -50)
      .build()
  })
  const nearArm = useDerivedValue(() => {
    const swing = Math.sin(stride.get() + Math.PI) * walking.get()
    return Skia.PathBuilder.Make()
      .moveTo(13, -84)
      .lineTo(23 - swing * 8, -66)
      .lineTo(21 - swing * 20, -49)
      .build()
  })

  const shapes = useMemo(
    () => ({
      shadow: polygon([[-16, -2], [-78, 26], [-60, 36], [18, 6]]),
      bag: polygon([[-34, -86], [-16, -92], [-14, -56], [-32, -52]]),
      torso: polygon([[-19, -96], [18, -98], [24, -74], [17, -44], [-17, -43], [-24, -72]]),
      torsoLight: polygon([[2, -97], [18, -98], [24, -74], [17, -44], [4, -44]]),
      shirt: polygon([[2, -96], [14, -96], [9, -62]]),
      neck: polygon([[-4, -102], [10, -102], [9, -94], [-3, -94]]),
      head: polygon([[-12, -126], [4, -132], [19, -124], [21, -110], [12, -100], [-2, -99], [-13, -110]]),
      headShade: polygon([[-12, -126], [-1, -122], [-2, -99], [-13, -110]]),
      cap: polygon([[-16, -122], [-11, -137], [6, -141], [20, -133], [22, -123], [2, -127]]),
      brim: polygon([[-14, -124], [-30, -118], [-27, -113], [-12, -117]]),
      glasses: polygon([[4, -119], [23, -119], [21, -111], [14, -110], [12, -115], [9, -110], [5, -112]]),
    }),
    [],
  )

  const solid = (path: SkPath, color: string) => (
    <>
      <Path path={path} color={color} />
      <Path path={path} color={INK} style="stroke" strokeWidth={3.5} strokeJoin="round" />
    </>
  )
  const limb = (path: SharedValue<SkPath>, color: string, width: number) => (
    <>
      <Path path={path} style="stroke" strokeWidth={width + 6} strokeCap="round" strokeJoin="round" color={INK} />
      <Path path={path} style="stroke" strokeWidth={width} strokeCap="round" strokeJoin="round" color={color} />
    </>
  )

  return (
    <Group transform={place}>
      <Path path={shapes.shadow} color="#2e180855" />
      <Oval x={-28} y={-10} width={56} height={20} color="#2e180877" />
      <Group transform={body}>
        {limb(farArm, '#a8741f', 10)}
        {limb(farLeg, '#2f4a68', 13)}
        {limb(farShoe, '#d8cfbd', 8)}
        {solid(shapes.bag, '#4f9e93')}
        {limb(nearLeg, '#42668c', 13)}
        {limb(nearShoe, '#fff6e4', 9)}
        {solid(shapes.torso, '#c98a28')}
        <Path path={shapes.torsoLight} color="#efb443" />
        <Path path={shapes.shirt} color="#fff4d8" />
        {limb(nearArm, '#efb443', 10)}
        {solid(shapes.neck, '#9a6240')}
        {solid(shapes.head, '#c4875a')}
        <Path path={shapes.headShade} color="#9a6240" />
        {solid(shapes.brim, '#2f5c44')}
        {solid(shapes.cap, '#3f7a57')}
        <Path path={shapes.glasses} color={INK} />
      </Group>
    </Group>
  )
}
