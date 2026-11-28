// Round neighbourhood map that follows the player.
import { Canvas, Circle, Group, Image, Path, Skia, SkImage } from '@shopify/react-native-skia'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { SharedValue, useDerivedValue } from 'react-native-reanimated'
import map from './map.json'

export const MINIMAP_SIZE = 144
const INK = '#17110b'
/** Painting pixels to minimap points. */
const ZOOM = 0.15

export function Minimap({
  image,
  district,
  x,
  y,
  facing,
}: {
  image: SkImage
  district: SkImage | null
  x: SharedValue<number>
  y: SharedValue<number>
  facing: SharedValue<number>
}) {
  const r = MINIMAP_SIZE / 2
  const world = useDerivedValue(() => [
    { translateX: r },
    { translateY: r },
    { scale: ZOOM },
    { translateX: -x.get() },
    { translateY: -y.get() },
  ])
  const pointer = useDerivedValue(() => [{ translateX: r }, { translateY: r }, { scaleX: facing.get() }])
  const shapes = useMemo(
    () => ({
      clip: Skia.PathBuilder.Make().addCircle(r, r, r - 4).build(),
      arrow: Skia.PathBuilder.Make().moveTo(10, 0).lineTo(-7, -8).lineTo(-3, 0).lineTo(-7, 8).close().build(),
    }),
    [r],
  )
  return (
    <View style={styles.frame} accessibilityLabel="Neighbourhood map" pointerEvents="none">
      <Canvas style={styles.frame}>
        <Circle cx={r} cy={r} r={r} color={INK} />
        <Group clip={shapes.clip}>
          <Circle cx={r} cy={r} r={r} color="#8d6e48" />
          <Group transform={world}>
            <Image image={image} x={0} y={0} width={map.width} height={3000} />
            {district ? Array.from({ length: map.height / 3000 - 1 }, (_, i) => (
              <Image key={i} image={district} x={0} y={(i + 1) * 3000} width={map.width} height={3000} />
            )) : null}
            {map.buildings.map((building) => (
              <Group key={building.id}>
                <Circle cx={building.center.x} cy={building.center.y + 60} r={50} color={INK} />
                <Circle cx={building.center.x} cy={building.center.y + 60} r={34} color={building.locked ? '#8a7a66' : '#ffd34f'} />
              </Group>
            ))}
          </Group>
        </Group>
        <Circle cx={r} cy={r} r={r - 3} color="#e7b15c" style="stroke" strokeWidth={2.5} />
        <Group transform={pointer}>
          <Path path={shapes.arrow} color="#fff9e9" />
          <Path path={shapes.arrow} color={INK} style="stroke" strokeWidth={2} />
        </Group>
      </Canvas>
    </View>
  )
}

const styles = StyleSheet.create({ frame: { width: MINIMAP_SIZE, height: MINIMAP_SIZE } })
