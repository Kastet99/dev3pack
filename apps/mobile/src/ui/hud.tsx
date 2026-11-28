import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ChainMode } from '@/src/api/types'
import { useSound } from '@/src/audio/sound'
import { BuildingId, OPEN_BUILDINGS } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { useEarnings } from '@/src/state/earnings'
import { useConnect } from '@/src/wallet/use-connect'
import { Chip, NeonButton } from './components'
import { buildingTheme, colors, fonts, formatUsdc, shortAddress, slab, stamp } from './theme'

type Banner = { title: string; detail: string; color: string }

export function Hud({
  wallet,
  intro,
  banner,
  chain,
  destination,
  onStart,
  onSettings,
  onTravel,
  onCancel,
  onDockHeight,
}: {
  wallet: string | null
  intro: boolean
  banner: Banner | null
  chain: ChainMode | 'offline' | null
  destination: BuildingId | null
  onDockHeight: (height: number) => void
  onStart: () => void
  onSettings: () => void
  onTravel: (building: BuildingId) => void
  onCancel: () => void
}) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const landscape = width > height
  const sound = useSound()
  const { preferences, update, api } = useAppState()
  const { connect, busy, error } = useConnect()
  const earned = useEarnings(wallet)
  const [selected, setSelected] = useState<BuildingId>('design_studio')
  const venue = buildingTheme[destination ?? selected]
  const mode =
    api.mode === 'demo'
      ? { label: 'PRACTICE', color: colors.gold }
      : chain === 'devnet'
        ? { label: 'DEVNET', color: colors.teal }
        : chain === 'mock'
          ? { label: 'MOCK CHAIN', color: colors.gold }
          : chain === 'offline'
            ? { label: 'OFFLINE', color: colors.danger }
            : { label: 'CONNECTING', color: colors.muted }

  if (intro) {
    return (
      <Animated.View exiting={FadeOut.duration(320)} style={styles.intro}>
        <Image
          source={require('@/assets/city/waterfront.jpg')}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition="right"
        />
        <View style={[StyleSheet.absoluteFill, styles.coverTint]} />
        <View
          style={[
            styles.coverContent,
            {
              paddingTop: insets.top + 18,
              paddingLeft: insets.left + 26,
              paddingRight: insets.right + 26,
              paddingBottom: insets.bottom + 24,
            },
          ]}
        >
          <Chip label="WATERFRONT DISTRICT" color={colors.gold} style={{ alignSelf: 'flex-start' }} />
          <View style={styles.coverTitle} accessibilityRole="header" accessibilityLabel="Founder Arena">
            <Text
              accessible={false}
              style={[styles.introTop, landscape && styles.introTopWide]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              FOUNDER
            </Text>
            <Text
              accessible={false}
              style={[styles.introBottom, landscape && styles.introBottomWide]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              ARENA
            </Text>
          </View>
          <Text style={styles.coverCopy}>
            Walk the district. Judge real products. See where human taste and AI disagree.
          </Text>
          <View style={styles.coverActions}>
            <NeonButton label="Enter the district  →" onPress={onStart} accent={colors.orange} />
            {api.mode === 'live' ? (
              <NeonButton
                label="Play practice"
                kind="ghost"
                accent={colors.text}
                onPress={() => {
                  update({ demo: true })
                  onStart()
                }}
              />
            ) : null}
          </View>
        </View>
      </Animated.View>
    )
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View
        entering={FadeIn.duration(350)}
        style={[styles.top, { top: insets.top + 8, left: insets.left + 12, right: insets.right + 12 }]}
        pointerEvents="box-none"
      >
        <View style={styles.brand}>
          <Text style={styles.brandText} numberOfLines={1} adjustsFontSizeToFit>
            FOUNDER <Text style={styles.brandAccent}>ARENA</Text>
          </Text>
          <View style={styles.mode}>
            <View style={[styles.dot, { backgroundColor: mode.color }]} />
            <Text style={[styles.label, { color: mode.color }]}>{mode.label}</Text>
          </View>
        </View>
        <View style={styles.tools}>
          {api.mode !== 'demo' && (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={wallet ? 'Open player card' : 'Connect wallet'}
                accessibilityState={{ busy }}
                disabled={busy}
                onPress={wallet ? onSettings : connect}
                style={styles.wallet}
              >
                <Text style={styles.walletText} numberOfLines={1}>
                  {wallet ? shortAddress(wallet) : busy ? 'Opening…' : 'Connect'}
                </Text>
                {wallet ? (
                  <Text style={styles.earnings} numberOfLines={1} adjustsFontSizeToFit>
                    {formatUsdc(earned)} USDC
                  </Text>
                ) : null}
              </Pressable>
              {error ? (
                <Text accessibilityLiveRegion="polite" style={styles.error}>
                  {error}
                </Text>
              ) : null}
            </>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={preferences.muted ? 'Unmute' : 'Mute'}
            onPress={() => update({ muted: !preferences.muted })}
            style={styles.utility}
          >
            <Text style={[styles.utilityIcon, preferences.muted && { color: colors.muted }]}>
              {preferences.muted ? '×' : '♪'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => {
              sound.play('tap')
              onSettings()
            }}
            style={styles.utility}
          >
            <Text style={styles.utilityIcon}>≡</Text>
          </Pressable>
        </View>
      </Animated.View>

      {banner ? (
        <Animated.View
          key={banner.title}
          entering={FadeIn.duration(170)}
          exiting={FadeOut.duration(170)}
          style={styles.bannerWrap}
          pointerEvents="none"
        >
          <View style={[styles.banner, { borderColor: banner.color }]}>
            <Text style={[styles.bannerTitle, { color: banner.color }]}>{banner.title}</Text>
            <Text style={styles.bannerDetail}>{banner.detail}</Text>
          </View>
        </Animated.View>
      ) : null}

      <Animated.View
        entering={FadeIn.duration(350)}
        onLayout={(event) => onDockHeight(event.nativeEvent.layout.height)}
        style={[
          styles.dock,
          landscape && styles.dockLandscape,
          { bottom: insets.bottom + 10, right: insets.right + 12 },
          !landscape && { left: insets.left + 12 },
        ]}
      >
        <View style={styles.tabs} accessibilityRole="tablist">
          {OPEN_BUILDINGS.map((id) => {
            const item = buildingTheme[id]
            const active = (destination ?? selected) === id
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityLabel={item.name}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  sound.play('tap')
                  if (destination && destination !== id) onCancel()
                  setSelected(id)
                }}
                style={[styles.tab, active && { backgroundColor: colors.panelRaised, borderColor: item.accent }]}
              >
                <Text style={[styles.tabIcon, { color: item.accent }]}>{item.glyph}</Text>
                <Text style={styles.tabText} numberOfLines={1} adjustsFontSizeToFit>
                  {item.name}
                </Text>
              </Pressable>
            )
          })}
        </View>
        <View style={styles.mission}>
          <View style={styles.missionText} accessibilityLiveRegion="polite">
            <Text style={[styles.label, { color: venue.accent }]}>
              {destination ? 'EN ROUTE' : venue.activity.toUpperCase()}
            </Text>
            <Text style={styles.missionDetail}>{destination ? venue.name : venue.tagline}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={destination ? 'Cancel route' : `Walk to ${venue.name}`}
            onPress={() => {
              sound.play('tap')
              if (destination) onCancel()
              else onTravel(selected)
            }}
            style={({ pressed }) => [styles.travel, { backgroundColor: venue.accent }, pressed && { opacity: 0.75 }]}
          >
            <Text style={styles.travelText}>{destination ? 'Cancel' : 'Go  ↗'}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg },
  coverTint: { backgroundColor: '#11121f55' },
  coverContent: { flex: 1, gap: 12, justifyContent: 'center', alignSelf: 'center', width: '100%', maxWidth: 780 },
  coverTitle: { alignItems: 'flex-start' },
  introTop: { color: colors.text, fontFamily: fonts.display, fontSize: 76, lineHeight: 90, ...stamp(8) },
  introTopWide: { fontSize: 54, lineHeight: 62 },
  introBottom: {
    color: colors.orange,
    fontFamily: fonts.display,
    fontSize: 108,
    lineHeight: 120,
    marginTop: -18,
    ...stamp(8),
  },
  introBottomWide: { fontSize: 75, lineHeight: 84, marginTop: -14 },
  coverCopy: { color: colors.text, fontSize: 15, lineHeight: 22, maxWidth: 290, ...stamp(5) },
  coverActions: { alignSelf: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 5 },
  top: {
    position: 'absolute',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 5,
    alignItems: 'flex-start',
  },
  brand: {
    flexShrink: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    backgroundColor: '#121322eb',
    borderRadius: 9,
    borderColor: colors.line,
    borderWidth: 1,
  },
  brandText: { color: colors.text, fontFamily: fonts.display, fontSize: 18 },
  brandAccent: { color: colors.orange },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  label: { color: colors.muted, fontFamily: fonts.heading, fontSize: 10, letterSpacing: 1.1 },
  tools: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  wallet: {
    minHeight: 44,
    maxWidth: 120,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#121322eb',
    borderRadius: 8,
    borderColor: colors.line,
    borderWidth: 1,
  },
  walletText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  earnings: { color: colors.money, fontSize: 10, fontVariant: ['tabular-nums'] },
  error: {
    position: 'absolute',
    top: 49,
    right: 0,
    width: 180,
    backgroundColor: colors.bg,
    color: colors.danger,
    padding: 8,
    fontSize: 12,
    borderRadius: 6,
  },
  utility: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#121322eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilityIcon: { color: colors.text, fontSize: 23, lineHeight: 28 },
  bannerWrap: { position: 'absolute', left: 16, right: 16, top: '37%', alignItems: 'center' },
  banner: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: '#151625f5',
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    gap: 3,
  },
  bannerTitle: { fontFamily: fonts.display, fontSize: 24, textAlign: 'center' },
  bannerDetail: { color: colors.text, fontSize: 13, textAlign: 'center' },
  dock: {
    position: 'absolute',
    padding: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#141525f7',
    gap: 8,
    ...slab(4),
  },
  dockLandscape: { width: '44%', maxWidth: 430 },
  tabs: { flexDirection: 'row', gap: 5 },
  tab: {
    flex: 1,
    minHeight: 54,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 1,
    paddingHorizontal: 3,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#ffffff13',
    borderRadius: 8,
  },
  tabIcon: { fontSize: 18, lineHeight: 21 },
  tabText: { color: colors.text, fontFamily: fonts.bold, fontSize: 12 },
  mission: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 5, paddingHorizontal: 7 },
  missionText: { flex: 1, gap: 2 },
  missionDetail: { color: colors.text, fontSize: 12, lineHeight: 17 },
  travel: {
    minWidth: 64,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  travelText: { color: colors.ink, fontFamily: fonts.heading, fontSize: 15 },
})
