// The street overlay: brand, wallet, clock, money counter and quick travel.
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ChainMode } from '@/src/api/types'
import { useSound } from '@/src/audio/sound'
import { BuildingId, OPEN_BUILDINGS } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { useEarnings } from '@/src/state/earnings'
import { useConnect } from '@/src/wallet/use-connect'
import { Chip } from './components'
import { buildingTheme, colors, fonts, formatUsdc, shortAddress, slab, stamp } from './theme'

/** Height of the travel buttons, so the round map can sit above them. */
export const DOCK_HEIGHT = 56

export function Hud({
  wallet,
  intro,
  banner,
  chain,
  onSettings,
  onTravel,
}: {
  wallet: string | null
  /** True while the opening camera sweep shows the big title. */
  intro: boolean
  /** Short message in the middle of the screen: closed door, flyover caption. */
  banner: { title: string; detail: string; color: string } | null
  /** What the server reports; null until it has answered. */
  chain: ChainMode | 'offline' | null
  onSettings: () => void
  onTravel: (building: BuildingId) => void
}) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const compact = width < 360
  const landscape = width > height
  const sound = useSound()
  const { preferences, update, api } = useAppState()
  const { connect, busy, error } = useConnect()
  const earned = useEarnings(wallet)

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {intro ? (
        <Animated.View entering={FadeIn.delay(700).duration(700)} exiting={FadeOut.duration(400)} style={[styles.intro, landscape && styles.introLandscape]} pointerEvents="none">
          <Text style={[styles.eyebrow, compact && styles.eyebrowCompact]}>✦ WELCOME TO THE NEIGHBOURHOOD ✦</Text>
          <Text style={[styles.introTop, (compact || landscape) && styles.introTopCompact]}>FOUNDER</Text>
          <Text style={[styles.introBottom, (compact || landscape) && styles.introBottomCompact]}>ARENA</Text>
          <Text style={styles.introTag}>YOUR TASTE GETS PAID HERE</Text>
        </Animated.View>
      ) : (
        <Animated.View entering={FadeIn.duration(500)} style={[styles.top, { paddingTop: insets.top + 6, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]} pointerEvents="box-none">
          <View style={{ flex: 1, alignItems: 'flex-start', gap: 6 }} pointerEvents="box-none">
            <View>
              <Text style={styles.logo}>FOUNDER</Text>
              <Text style={[styles.logo, styles.logoGold]}>ARENA</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={wallet ? 'Open player card' : 'Connect wallet'}
              onPress={wallet ? onSettings : connect}
              hitSlop={10}
            >
              <Chip
                color={wallet ? colors.money : colors.gold}
                label={wallet ? `● ${shortAddress(wallet)}` : busy ? 'OPENING WALLET…' : 'CONNECT WALLET'}
              />
            </Pressable>
            {api.mode === 'demo' ? (
              <Chip color={colors.gold} label="DEMO DATA" />
            ) : chain === 'mock' ? (
              <Chip color={colors.gold} label="MOCK CHAIN" />
            ) : chain === 'offline' ? (
              <Chip color={colors.danger} label="SERVER OFFLINE" />
            ) : (
              <Chip color={colors.text} label={chain === 'devnet' ? 'DEVNET' : 'CONNECTING…'} />
            )}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
          <View style={styles.counter} pointerEvents="box-none">
            <Clock />
            <Text style={styles.money} accessibilityLabel={`Earned ${formatUsdc(earned)} devnet USDC`}>
              {moneyCounter(earned)}
            </Text>
            <Text style={styles.moneyUnit}>DEVNET USDC</Text>
            <View style={styles.buttons}>
              <SquareButton
                label={preferences.muted ? 'Unmute' : 'Mute'}
                icon={preferences.muted ? 'OFF' : '♪'}
                onPress={() => update({ muted: !preferences.muted })}
              />
              <SquareButton
                label="Settings"
                icon="≡"
                onPress={() => {
                  sound.play('tap')
                  onSettings()
                }}
              />
            </View>
          </View>
        </Animated.View>
      )}

      {banner ? (
        <Animated.View key={banner.title} entering={ZoomIn.springify()} exiting={FadeOut} style={styles.bannerWrap} pointerEvents="none">
          <View style={styles.banner}>
            <Text style={[styles.bannerTitle, { color: banner.color }]}>{banner.title}</Text>
            <Text style={styles.bannerDetail}>{banner.detail}</Text>
          </View>
        </Animated.View>
      ) : null}

      {intro ? null : (
        <Animated.View entering={FadeIn.delay(200)} style={[styles.dock, landscape && styles.dockLandscape, { bottom: insets.bottom + 8 }]} pointerEvents="box-none">
          {OPEN_BUILDINGS.map((id) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={`Walk to ${buildingTheme[id].name}`}
              onPress={() => {
                sound.play('tap')
                onTravel(id)
              }}
              style={({ pressed }) => [
                styles.travel,
                { backgroundColor: buildingTheme[id].accent },
                pressed && { transform: [{ translateY: 4 }], borderBottomWidth: 3 },
              ]}
            >
              <Text style={[styles.travelText, compact && styles.travelTextCompact]} numberOfLines={1} adjustsFontSizeToFit>
                {buildingTheme[id].name.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </Animated.View>
      )}
    </View>
  )
}

function moneyCounter(baseUnits: string): string {
  const [whole = '0', fraction = '00'] = formatUsdc(baseUnits).split('.')
  return `$${whole.padStart(6, '0')}.${fraction.slice(0, 2)}`
}

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5_000)
    return () => clearInterval(timer)
  }, [])
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    <Text style={styles.clock}>
      {pad(now.getHours())}:{pad(now.getMinutes())}
    </Text>
  )
}

function SquareButton({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.square}>
      <Text style={[styles.squareText, icon.length > 1 && { fontSize: 13 }]}>{icon}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  intro: { position: 'absolute', top: '8%', left: 0, right: 0, alignItems: 'center' },
  introLandscape: { top: '2%' },
  eyebrow: { color: colors.gold, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 3, ...stamp(2) },
  eyebrowCompact: { fontSize: 10, letterSpacing: 2 },
  introTop: { color: colors.text, fontFamily: fonts.display, fontSize: 70, lineHeight: 86, ...stamp(6) },
  introTopCompact: { fontSize: 60, lineHeight: 76 },
  introBottom: { color: colors.gold, fontFamily: fonts.display, fontSize: 108, lineHeight: 126, marginTop: -26, ...stamp(7) },
  introBottomCompact: { fontSize: 90, lineHeight: 108 },
  introTag: { color: colors.text, fontFamily: fonts.heading, fontSize: 14, letterSpacing: 3, ...stamp(2) },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 12 },
  logo: { color: colors.text, fontFamily: fonts.display, fontSize: 28, lineHeight: 34, ...stamp(3) },
  logoGold: { color: colors.gold, marginTop: -9 },
  error: { color: colors.text, backgroundColor: colors.danger, fontFamily: fonts.bold, fontSize: 12, paddingHorizontal: 6 },
  counter: { alignItems: 'flex-end' },
  clock: { color: colors.text, fontFamily: fonts.display, fontSize: 28, lineHeight: 36, ...stamp(3) },
  money: { color: colors.money, fontFamily: fonts.display, fontSize: 30, lineHeight: 38, letterSpacing: 1, ...stamp(3) },
  moneyUnit: { color: colors.text, fontFamily: fonts.heading, fontSize: 10, letterSpacing: 2, marginTop: -4, ...stamp(1) },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 8, paddingRight: 3 },
  square: { width: 40, height: 40, borderRadius: 10, borderWidth: 3, borderBottomWidth: 7, borderColor: colors.ink, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', ...slab(3) },
  squareText: { color: colors.ink, fontFamily: fonts.display, fontSize: 21, lineHeight: 28 },
  bannerWrap: { position: 'absolute', left: 0, right: 0, top: '42%' },
  banner: { paddingVertical: 12, backgroundColor: '#17110bd9', borderTopWidth: 3, borderBottomWidth: 3, borderColor: colors.gold, alignItems: 'center', gap: 2 },
  bannerTitle: { fontFamily: fonts.display, fontSize: 34, lineHeight: 44, textAlign: 'center', ...stamp(4) },
  bannerDetail: { color: colors.text, fontFamily: fonts.bold, fontSize: 15, textAlign: 'center' },
  dock: { position: 'absolute', left: 10, right: 12, flexDirection: 'row', gap: 10 },
  dockLandscape: { left: '27%', right: '27%' },
  travel: { flex: 1, height: DOCK_HEIGHT, borderRadius: 10, borderWidth: 3, borderBottomWidth: 8, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', ...slab(4) },
  travelText: { color: colors.ink, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 0.5 },
  travelTextCompact: { fontSize: 10, letterSpacing: 0 },
})
