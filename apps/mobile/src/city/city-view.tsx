// The city on one screen: tap a walkway to stroll, tap a building to walk in.
import { Canvas, Group, Image, Path, Skia, useFont, useImage } from '@shopify/react-native-skia'
import { Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Easing,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useSound } from '@/src/audio/sound'
import type { BuildingId } from '@/src/contracts/api'
import { buildingTheme, colors } from '@/src/ui/theme'
import { BannerPlane, Birds, Doors, Dust, Sun, Target } from './ambience'
import { Avatar } from './avatar'
import map from './map.json'
import { Minimap } from './minimap'
import { coverTransform, findPath, Point } from './path'

const nodes = map.nodes as Record<string, Point>
const WALK_SPEED = 0.82 // painting pixels per millisecond
const HOME = { ...nodes[map.spawn]!, zoom: 1.5 }
const TILE_HEIGHT = 3000
const EASE = Easing.inOut(Easing.cubic)
const TOUR: BuildingId[] = ['vc_arena', 'design_studio', 'byte_studio', 'product_lab', 'office']
const TOUR_HOLD = 1700
const TOUR_MOVE = 1100

export interface CityHandle {
  /** Walks to a building's door, then reports arrival through `onArrive`. */
  visit(building: BuildingId): void
  cancel(): void
  /** Camera flyover of every building. `onStop` names the one in frame, null at the end. */
  tour(onStop: (building: BuildingId | null) => void): void
}

interface Props {
  ref?: Ref<CityHandle>
  /** True while a panel covers the city; animation stops to save battery. */
  paused: boolean
  inputDisabled: boolean
  /** Building the camera should lean into. Null shows the whole city. */
  focus: BuildingId | null
  /** Distance of the round map from the bottom edge, or null to hide it. */
  minimapBottom: number | null
  onArrive(building: BuildingId): void
  onDestination(building: BuildingId | null): void
}

export function CityView({ ref, paused, inputDisabled, focus, minimapBottom, onArrive, onDestination }: Props) {
  const sound = useSound()
  const reducedMotion = useReducedMotion()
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
  const manualX = useSharedValue(0)
  const manualY = useSharedValue(0)
  const [stick, setStick] = useState({ x: 0, y: 0 })
  const targetX = useSharedValue(spawn.x)
  const targetY = useSharedValue(spawn.y)
  const targetVisible = useSharedValue(0)
  const camera = useSharedValue(HOME)
  const travelId = useSharedValue(0)
  const routeId = useRef(0)
  const [routeColor, setRouteColor] = useState<string>(colors.teal)
  const routeLine = useDerivedValue(() => {
    const builder = Skia.PathBuilder.Make().moveTo(x.get(), y.get())
    for (const point of route.get()) builder.lineTo(point.x, point.y)
    return builder.build()
  })

  const destination = useRef<BuildingId | null>(null)
  const latestArrive = useRef(onArrive)
  useEffect(() => {
    latestArrive.current = onArrive
  }, [onArrive])

  const arrived = useCallback(
    (id: number) => {
      if (id !== routeId.current) return
      const building = destination.current
      destination.current = null
      onDestination(null)
      if (building) latestArrive.current(building)
    },
    [onDestination],
  )
  const footstep = useCallback(() => sound.play('step'), [sound])

  const frame = useFrameCallback((info) => {
    'worklet'
    const dt = Math.min(48, info.timeSincePreviousFrame ?? 16)
    clock.set(clock.get() + dt)
    const path = route.get()
    const mx = manualX.get()
    const my = manualY.get()
    const manual = mx !== 0 || my !== 0
    const moving = manual || path.length > 0
    walking.set(walking.get() + ((moving ? 1 : 0) - walking.get()) * Math.min(1, dt / 90))
    if (!moving) return
    const before = Math.floor(stride.get() / Math.PI)
    stride.set(stride.get() + dt * 0.0145)
    if (Math.floor(stride.get() / Math.PI) !== before) scheduleOnRN(footstep)

    if (manual) {
      const px = Math.max(0, Math.min(map.width, x.get() + mx * WALK_SPEED * dt))
      const py = Math.max(0, Math.min(map.height, y.get() + my * WALK_SPEED * dt))
      x.set(px)
      y.set(py)
      if (Math.abs(mx) > 0.05) facing.set(mx > 0 ? 1 : -1)
      if (!focus) camera.set({ x: px, y: py, zoom: 1.5 })
      return
    }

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
      scheduleOnRN(arrived, travelId.get())
    }
  })

  useEffect(() => {
    frame.setActive(!paused)
  }, [frame, paused])

  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const stop = useCallback(() => {
    routeId.current++
    destination.current = null
    timers.current.forEach(clearTimeout)
    timers.current = []
    route.set([])
    targetVisible.set(0)
    camera.set({ x: x.get(), y: y.get(), zoom: HOME.zoom })
  }, [camera, route, targetVisible, x, y])

  const cancel = useCallback(() => {
    stop()
    onDestination(null)
  }, [onDestination, stop])

  const move = useCallback(
    (dx: number, dy: number) => {
      const length = Math.hypot(dx, dy)
      if (length && !manualX.get() && !manualY.get()) cancel()
      manualX.set(length > 1 ? dx / length : dx)
      manualY.set(length > 1 ? dy / length : dy)
    },
    [cancel, manualX, manualY],
  )

  useEffect(() => {
    if (inputDisabled) {
      move(0, 0)
    }
  }, [inputDisabled, move])

  useEffect(() => {
    if (Platform.OS !== 'web' || inputDisabled) return
    const keys = new Set<string>()
    const update = () =>
      move(
        Number(keys.has('arrowright') || keys.has('d')) - Number(keys.has('arrowleft') || keys.has('a')),
        Number(keys.has('arrowdown') || keys.has('s')) - Number(keys.has('arrowup') || keys.has('w')),
      )
    const down = (event: KeyboardEvent) => {
      if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(event.key.toLowerCase()))
        return
      const target = event.target as HTMLElement | null
      if (target?.isContentEditable || target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return
      event.preventDefault()
      keys.add(event.key.toLowerCase())
      update()
    }
    const up = (event: KeyboardEvent) => {
      keys.delete(event.key.toLowerCase())
      update()
    }
    const blur = () => {
      keys.clear()
      move(0, 0)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      move(0, 0)
    }
  }, [inputDisabled, move])

  const joystick = useMemo(
    () =>
      // PanResponder stores callbacks; shared values are read only when gestures fire.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_, gesture) => {
          const distance = Math.hypot(gesture.dx, gesture.dy)
          const scale = distance > 38 ? 38 / distance : 1
          const sx = gesture.dx * scale
          const sy = gesture.dy * scale
          setStick({ x: sx, y: sy })
          move(sx / 38, sy / 38)
        },
        onPanResponderRelease: () => {
          setStick({ x: 0, y: 0 })
          move(0, 0)
        },
        onPanResponderTerminate: () => {
          setStick({ x: 0, y: 0 })
          move(0, 0)
        },
      }),
    [move],
  )

  const walkTo = useCallback(
    (goal: Point, building: BuildingId | null) => {
      manualX.set(0)
      manualY.set(0)
      setStick({ x: 0, y: 0 })
      stop()
      travelId.set(routeId.current)
      const path = findPath(map, { x: x.get(), y: y.get() }, goal)
      const last = path[path.length - 1]!
      destination.current = building
      onDestination(building)
      setRouteColor(building ? buildingTheme[building].accent : colors.teal)
      targetX.set(last.x)
      targetY.set(last.y)
      if (path.length < 2) {
        route.set([])
        targetVisible.set(0)
        arrived(routeId.current)
      } else {
        targetVisible.set(1)
        route.set(path.slice(1))
      }
    },
    [arrived, manualX, manualY, onDestination, route, stop, targetVisible, targetX, targetY, travelId, x, y],
  )

  const visit = useCallback(
    (id: BuildingId) => {
      const building = map.buildings.find((b) => b.id === id)
      if (building) walkTo(nodes[building.door]!, id)
    },
    [walkTo],
  )

  const ready = !!painting && !!district && view.width > 0
  useEffect(() => {
    if (!ready || !focus) return
    const building = map.buildings.find((b) => b.id === focus)
    if (!building) return
    camera.set(
      withTiming(
        { x: building.center.x, y: building.center.y + 60, zoom: 1.85 },
        { duration: reducedMotion ? 0 : 500, easing: EASE },
      ),
    )
    return () => camera.set({ x: x.get(), y: y.get(), zoom: HOME.zoom })
  }, [camera, focus, ready, reducedMotion, x, y])

  useImperativeHandle(
    ref,
    () => ({
      visit,
      cancel,
      tour(onStop) {
        cancel()
        const moves = TOUR.map((id) => {
          const b = map.buildings.find((item) => item.id === id)!
          return withDelay(
            TOUR_HOLD,
            withTiming({ x: b.center.x, y: b.center.y + 40, zoom: 1.9 }, { duration: TOUR_MOVE, easing: EASE }),
          )
        })
        camera.set(
          withSequence(
            ...moves,
            withDelay(TOUR_HOLD, withTiming({ x: x.get(), y: y.get(), zoom: 1.5 }, { duration: 1600, easing: EASE })),
          ),
        )
        timers.current.forEach(clearTimeout)
        const step = TOUR_HOLD + TOUR_MOVE
        timers.current = [
          ...TOUR.map((id, i) => setTimeout(() => onStop(id), i * step + TOUR_HOLD + TOUR_MOVE * 0.6)),
          setTimeout(() => onStop(null), TOUR.length * step + TOUR_HOLD),
        ]
      },
    }),
    [camera, cancel, visit, x, y],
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
    // Keep more street visible ahead of the player while the dock occupies the bottom.
    const lookAhead = focus ? 0 : Math.min(155, halfH * 0.32)
    const fy = Math.max(halfH, Math.min(map.height - halfH, cam.y - lookAhead))
    return [
      { translateX: view.width / 2 },
      { translateY: view.height / 2 },
      { scale: s },
      { translateX: -fx },
      { translateY: -fy },
    ]
  })

  function onPress(event: GestureResponderEvent) {
    if (!ready || inputDisabled) return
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
          {district
            ? Array.from({ length: map.height / TILE_HEIGHT - 1 }, (_, i) => (
                <Image
                  key={i}
                  image={district}
                  x={0}
                  y={(i + 1) * TILE_HEIGHT}
                  width={map.width}
                  height={TILE_HEIGHT}
                />
              ))
            : null}
          <Sun clock={clock} />
          <BannerPlane clock={clock} font={bannerFont} />
          <Birds clock={clock} />
          <Doors clock={clock} font={signFont} />
          <Path path={routeLine} color="#111222" style="stroke" strokeWidth={13} strokeCap="round" strokeJoin="round" />
          <Path
            path={routeLine}
            color={routeColor}
            style="stroke"
            strokeWidth={6}
            strokeCap="round"
            strokeJoin="round"
          />
          <Target clock={clock} x={targetX} y={targetY} visible={targetVisible} />
          <Avatar x={x} y={y} facing={facing} stride={stride} walking={walking} clock={clock} />
          <Dust clock={clock} />
        </Group>
      </Canvas>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onPress}
        disabled={inputDisabled}
        accessibilityLabel="City map. Use the venue buttons to travel."
      />
      {ready && minimapBottom !== null && !inputDisabled && Platform.OS !== 'web' ? (
        <View
          {...joystick.panHandlers}
          accessibilityLabel="Movement joystick"
          style={[styles.joystick, { right: insets.right + 18, bottom: minimapBottom }]}
        >
          <View style={[styles.knob, { transform: [{ translateX: stick.x }, { translateY: stick.y }] }]} />
        </View>
      ) : null}
      {ready && minimapBottom !== null ? (
        <View style={{ position: 'absolute', left: insets.left + 12, bottom: minimapBottom }} pointerEvents="none">
          <Minimap x={x} y={y} facing={facing} route={routeLine} routeColor={routeColor} />
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  joystick: {
    position: 'absolute',
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: '#121322aa',
    borderWidth: 2,
    borderColor: '#ffffff70',
    alignItems: 'center',
    justifyContent: 'center',
  },
  knob: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.teal,
    borderWidth: 2,
    borderColor: colors.text,
  },
})
