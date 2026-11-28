// The city on one screen: tap a walkway to stroll, tap a building to walk in.
import { Canvas, Group, Image, useFont, useImage } from '@shopify/react-native-skia'
import { Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { GestureResponderEvent, LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Easing,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useSound } from '@/src/audio/sound'
import type { BuildingId } from '@/src/contracts/api'
import { BannerPlane, Birds, Doors, Dust, Sun, Target } from './ambience'
import { Avatar } from './avatar'
import map from './map.json'
import { Minimap } from './minimap'
import { coverTransform, findPath, Point } from './path'

const nodes = map.nodes as Record<string, Point>
const WALK_SPEED = 0.56 // painting pixels per millisecond
const HOME = { ...nodes[map.spawn]!, zoom: 1.5 }
const TILE_HEIGHT = 3000
const EASE = Easing.inOut(Easing.cubic)
const TOUR: BuildingId[] = ['vc_arena', 'design_studio', 'byte_studio', 'product_lab', 'office']
const TOUR_HOLD = 1700
const TOUR_MOVE = 1100

export interface CityHandle {
  /** Walks to a building's door, then reports arrival through `onArrive`. */
  visit(building: BuildingId): void
  /** Camera flyover of every building. `onStop` names the one in frame, null at the end. */
  tour(onStop: (building: BuildingId | null) => void): void
}

interface Props {
  ref?: Ref<CityHandle>
  /** True while a panel covers the city; animation stops to save battery. */
  paused: boolean
  /** Building the camera should lean into. Null shows the whole city. */
  focus: BuildingId | null
  /** Distance of the round map from the bottom edge, or null to hide it. */
  minimapBottom: number | null
  onArrive(building: BuildingId): void
  onReady(): void
}

export function CityView({ ref, paused, focus, minimapBottom, onArrive, onReady }: Props) {
  const sound = useSound()
  const insets = useSafeAreaInsets()
  const painting = useImage(require('@/assets/city/city.jpg'))
  const district = useImage(require('@/assets/city/district.jpg'))
  const signFont = useFont(require('@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf'), 36)
  const bannerFont = useFont(require('@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf'), 38)
  const [view, setView] = useState({ width: 0, height: 0 })
  const spawn = nodes[map.spawn]!

  const clock = useSharedValue(0)
  const x = useSharedValue(spawn.x)
  const y = useSharedValue(spawn.y)
  const facing = useSharedValue(-1)
  const stride = useSharedValue(0)
  const walking = useSharedValue(0)
  const route = useSharedValue<Point[]>([])
  const targetX = useSharedValue(spawn.x)
  const targetY = useSharedValue(spawn.y)
  const targetVisible = useSharedValue(0)
  const camera = useSharedValue({ x: 540, y: 620, zoom: 2.1 })

  const destination = useRef<BuildingId | null>(null)
  const latestArrive = useRef(onArrive)
  useEffect(() => {
    latestArrive.current = onArrive
  }, [onArrive])

  const arrived = useCallback(() => {
    const building = destination.current
    destination.current = null
    if (building) latestArrive.current(building)
  }, [])
  const footstep = useCallback(() => sound.play('step'), [sound])

  const frame = useFrameCallback((info) => {
    'worklet'
    const dt = Math.min(48, info.timeSincePreviousFrame ?? 16)
    clock.set(clock.get() + dt)
    const path = route.get()
    const moving = path.length > 0
    walking.set(walking.get() + ((moving ? 1 : 0) - walking.get()) * Math.min(1, dt / 90))
    if (!moving) return
    const before = Math.floor(stride.get() / Math.PI)
    stride.set(stride.get() + dt * 0.0145)
    if (Math.floor(stride.get() / Math.PI) !== before) scheduleOnRN(footstep)

    let step = WALK_SPEED * dt
    let px = x.get()
    let py = y.get()
    let next = 0
    while (next < path.length && step > 0) {
      const goal = path[next]!
      const dx = goal.x - px
      const dy = goal.y - py
      const left = Math.hypot(dx, dy)
      if (Math.abs(dx) > 2) facing.set(dx > 0 ? 1 : -1)
      if (left <= step) {
        px = goal.x
        py = goal.y
        step -= left
        next++
      } else {
        px += (dx / left) * step
        py += (dy / left) * step
        step = 0
      }
    }
    x.set(px)
    y.set(py)
    if (!focus) camera.set({ x: px, y: py, zoom: 1.5 })
    if (next > 0) route.set(path.slice(next))
    if (next >= path.length) {
      targetVisible.set(0)
      scheduleOnRN(arrived)
    }
  })

  useEffect(() => {
    frame.setActive(!paused)
  }, [frame, paused])

  const walkTo = useCallback(
    (goal: Point, building: BuildingId | null) => {
      const path = findPath(map, { x: x.get(), y: y.get() }, goal)
      const last = path[path.length - 1]!
      destination.current = building
      targetX.set(last.x)
      targetY.set(last.y)
      if (path.length < 2) {
        route.set([])
        targetVisible.set(0)
        arrived()
      } else {
        targetVisible.set(1)
        route.set(path.slice(1))
      }
    },
    [arrived, route, targetVisible, targetX, targetY, x, y],
  )

  const visit = useCallback(
    (id: BuildingId) => {
      const building = map.buildings.find((b) => b.id === id)
      if (building) walkTo(nodes[building.door]!, id)
    },
    [walkTo],
  )

  // Camera: sweep in on first sight, then follow the focused building.
  const introDone = useRef(false)
  const ready = !!painting && !!district && view.width > 0
  useEffect(() => {
    if (!ready) return
    if (!introDone.current) {
      introDone.current = true
      onReady()
      camera.set(withDelay(350, withTiming(HOME, { duration: 3200, easing: EASE })))
      return
    }
    const building = map.buildings.find((b) => b.id === focus)
    const goal = building ? { x: building.center.x, y: building.center.y + 60, zoom: 1.85 } : { x: x.get(), y: y.get(), zoom: 1.5 }
    camera.set(withTiming(goal, { duration: building ? 650 : 800, easing: EASE }))
  }, [camera, focus, onReady, ready, x, y])

  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  useImperativeHandle(
    ref,
    () => ({
      visit,
      tour(onStop) {
        const moves = TOUR.map((id) => {
          const b = map.buildings.find((item) => item.id === id)!
          return withDelay(
            TOUR_HOLD,
            withTiming({ x: b.center.x, y: b.center.y + 40, zoom: 1.9 }, { duration: TOUR_MOVE, easing: EASE }),
          )
        })
        camera.set(withSequence(...moves, withDelay(TOUR_HOLD, withTiming({ x: x.get(), y: y.get(), zoom: 1.5 }, { duration: 1600, easing: EASE }))))
        timers.current.forEach(clearTimeout)
        const step = TOUR_HOLD + TOUR_MOVE
        timers.current = [
          ...TOUR.map((id, i) => setTimeout(() => onStop(id), i * step + TOUR_HOLD + TOUR_MOVE * 0.6)),
          setTimeout(() => onStop(null), TOUR.length * step + TOUR_HOLD),
        ]
      },
    }),
    [camera, visit, x, y],
  )

  const world = useDerivedValue(() => {
    const { scale } = coverTransform(view, map.width, map.height)
    const cam = camera.get()
    // A landscape screen already fills the map width; ease back the zoom so
    // buildings and nearby streets remain visible around the player.
    const zoom = view.width > view.height ? Math.max(1, cam.zoom * 0.72) : cam.zoom
    const s = scale * zoom || 1
    // Keep the painting covering the screen while zoomed.
    const halfW = view.width / 2 / s
    const halfH = view.height / 2 / s
    const fx = Math.max(halfW, Math.min(map.width - halfW, cam.x))
    const fy = Math.max(halfH, Math.min(map.height - halfH, cam.y))
    return [
      { translateX: view.width / 2 },
      { translateY: view.height / 2 },
      { scale: s },
      { translateX: -fx },
      { translateY: -fy },
    ]
  })

  function onPress(event: GestureResponderEvent) {
    if (!ready) return
    // Invert the camera transform to find the tapped spot on the painting.
    const [tx, ty, zoom, ox, oy] = world.get() as [
      { translateX: number },
      { translateY: number },
      { scale: number },
      { translateX: number },
      { translateY: number },
    ]
    const point = {
      x: (event.nativeEvent.locationX - tx.translateX) / zoom.scale - ox.translateX,
      y: (event.nativeEvent.locationY - ty.translateY) / zoom.scale - oy.translateY,
    }
    const building = map.buildings.find(
      ({ hit }) => point.x >= hit.x && point.x <= hit.x + hit.w && point.y >= hit.y && point.y <= hit.y + hit.h,
    )
    sound.play('tap')
    if (building) visit(building.id as BuildingId)
    else walkTo(point, null)
  }

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout
        setView({ width, height })
      }}
    >
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={world}>
          {painting ? <Image image={painting} x={0} y={0} width={map.width} height={TILE_HEIGHT} /> : null}
          {district ? Array.from({ length: map.height / TILE_HEIGHT - 1 }, (_, i) => (
            <Image key={i} image={district} x={0} y={(i + 1) * TILE_HEIGHT} width={map.width} height={TILE_HEIGHT} />
          )) : null}
          <Sun clock={clock} />
          <BannerPlane clock={clock} font={bannerFont} />
          <Birds clock={clock} />
          <Doors clock={clock} font={signFont} />
          <Target clock={clock} x={targetX} y={targetY} visible={targetVisible} />
          <Avatar x={x} y={y} facing={facing} stride={stride} walking={walking} clock={clock} />
          <Dust clock={clock} />
        </Group>
      </Canvas>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onPress}
        accessibilityLabel="City map. Use the building buttons below to travel."
      />
      {painting && minimapBottom !== null ? (
        <View style={{ position: 'absolute', left: insets.left + 12, bottom: minimapBottom }} pointerEvents="none">
          <Minimap image={painting} district={district} x={x} y={y} facing={facing} />
        </View>
      ) : null}
    </View>
  )
}
