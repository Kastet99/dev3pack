import { Canvas, Circle, Group, Path, Skia, SkPath } from '@shopify/react-native-skia'
import { StyleSheet, Text, View } from 'react-native'
import { SharedValue, useDerivedValue } from 'react-native-reanimated'
import { buildingTheme, colors, fonts } from '@/src/ui/theme'
import type { BuildingId } from '@/src/contracts/api'
import map from './map.json'

const SIZE = 118
const RADIUS = SIZE / 2
const ZOOM = 0.14
const nodes = map.nodes as Record<string, { x: number; y: number }>
const streets = Skia.PathBuilder.Make()
for (const [from, to] of map.edges) {
  const a = nodes[from!]!
  const b = nodes[to!]!
  streets.moveTo(a.x, a.y).lineTo(b.x, b.y)
}
const streetsPath = streets.build()
const clip = Skia.PathBuilder.Make()
  .addCircle(RADIUS, RADIUS, RADIUS - 3)
  .build()
const arrow = Skia.PathBuilder.Make().moveTo(9, 0).lineTo(-6, -6).lineTo(-3, 0).lineTo(-6, 6).close().build()

export function Minimap({
  x,
  y,
  facing,
  route,
  routeColor,
}: {
  x: SharedValue<number>
  y: SharedValue<number>
  facing: SharedValue<number>
  route: SharedValue<SkPath>
  routeColor: string
}) {
  const world = useDerivedValue(() => [
    { translateX: RADIUS },
    { translateY: RADIUS },
    { scale: ZOOM },
    { translateX: -x.get() },
    { translateY: -y.get() },
  ])
  const pointer = useDerivedValue(() => [{ translateX: RADIUS }, { translateY: RADIUS }, { scaleX: facing.get() }])

  return (
    <View style={styles.frame} accessibilityLabel="District minimap" pointerEvents="none">
      <Canvas style={styles.frame}>
        <Circle cx={RADIUS} cy={RADIUS} r={RADIUS} color="#111321f5" />
        <Group clip={clip}>
          <Group transform={world}>
            <Path path={streetsPath} color="#555772" style="stroke" strokeWidth={83} strokeCap="round" />
            <Path path={streetsPath} color="#303249" style="stroke" strokeWidth={63} strokeCap="round" />
            <Path
              path={route}
              color={routeColor}
              style="stroke"
              strokeWidth={21}
              strokeCap="round"
              strokeJoin="round"
            />
            {map.buildings.map((building) => {
              const door = nodes[building.door]!
              return (
                <Group key={building.id}>
                  <Circle cx={door.x} cy={door.y} r={34} color={colors.ink} />
                  <Circle
                    cx={door.x}
                    cy={door.y}
                    r={24}
                    color={building.locked ? '#77768e' : buildingTheme[building.id as BuildingId].accent}
                  />
                </Group>
              )
            })}
          </Group>
        </Group>
        <Circle cx={RADIUS} cy={RADIUS} r={RADIUS - 1} color="#777795" style="stroke" strokeWidth={1.5} />
        <Group transform={pointer}>
          <Path path={arrow} color={colors.text} />
          <Path path={arrow} color={colors.ink} style="stroke" strokeWidth={1.4} />
        </Group>
      </Canvas>
      <Text style={styles.north}>N</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { width: SIZE, height: SIZE },
  north: {
    position: 'absolute',
    top: 4,
    alignSelf: 'center',
    color: colors.text,
    fontFamily: fonts.heading,
    fontSize: 10,
  },
})
