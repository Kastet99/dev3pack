// The city's overlay: title, wallet, sound, and quick travel for the open buildings.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ChainMode } from '@/src/api/types'
import { useSound } from '@/src/audio/sound'
import { BuildingId, OPEN_BUILDINGS } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { useConnect } from '@/src/wallet/use-connect'
import { Chip } from './components'
import { buildingTheme, colors, fonts, shortAddress } from './theme'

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
  /** Short message in the middle of the screen: locked door, flyover caption. */
  banner: { title: string; detail: string; color: string } | null
  /** What the server reports; null until it has answered. */
  chain: ChainMode | 'offline' | null
  onSettings: () => void
  onTravel: (building: BuildingId) => void
}) {
  const insets = useSafeAreaInsets()
  const sound = useSound()
  const { preferences, update, api } = useAppState()
  const { connect, busy, error } = useConnect()

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {intro ? (
        <Animated.View entering={FadeIn.delay(900).duration(900)} exiting={FadeOut.duration(500)} style={styles.intro} pointerEvents="none">
          <Text style={styles.introTop}>FOUNDER</Text>
          <Text style={styles.introBottom}>ARENA</Text>
          <Text style={styles.introTag}>HUMAN TASTE, ON DEMAND</Text>
        </Animated.View>
      ) : (
        <Animated.View entering={FadeIn.duration(500)} style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={{ flex: 1, gap: 6 }} pointerEvents="box-none">
            <Text style={styles.logo}>
              FOUNDER <Text style={{ color: colors.magenta }}>ARENA</Text>
            </Text>
            <View style={styles.chips}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={wallet ? 'Open player card' : 'Connect wallet'}
                onPress={wallet ? onSettings : connect}
                hitSlop={8}
              >
                <Chip
                  color={wallet ? colors.lime : colors.gold}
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
                <Chip label={chain === 'devnet' ? 'DEVNET' : 'CONNECTING…'} />
              )}
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
          <IconButton
            label={preferences.muted ? 'Unmute' : 'Mute'}
            icon={preferences.muted ? '🔇' : '🔊'}
            onPress={() => update({ muted: !preferences.muted })}
          />
          <IconButton
            label="Settings"
            icon="⚙︎"
            onPress={() => {
              sound.play('tap')
              onSettings()
            }}
          />
        </Animated.View>
      )}

      {banner ? (
        <Animated.View key={banner.title} entering={ZoomIn.springify()} exiting={FadeOut} style={styles.bannerWrap} pointerEvents="none">
          <View style={[styles.banner, { borderColor: banner.color }]}>
            <Text style={[styles.bannerTitle, { color: banner.color }]}>{banner.title}</Text>
            <Text style={styles.bannerDetail}>{banner.detail}</Text>
          </View>
        </Animated.View>
      ) : null}

      {intro ? null : (
        <Animated.View entering={FadeIn.delay(200)} style={[styles.dock, { bottom: insets.bottom + 10 }]} pointerEvents="box-none">
          {OPEN_BUILDINGS.map((id) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={`Walk to ${buildingTheme[id].name}`}
              onPress={() => {
                sound.play('tap')
                onTravel(id)
              }}
              style={({ pressed }) => [styles.travel, { borderColor: buildingTheme[id].accent }, pressed && { opacity: 0.6 }]}
            >
              <Text style={[styles.travelText, { color: buildingTheme[id].accent }]}>{buildingTheme[id].name}</Text>
            </Pressable>
          ))}
        </Animated.View>
      )}
    </View>
  )
}

function IconButton({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.icon}>
      <Text style={styles.iconText}>{icon}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  intro: { position: 'absolute', top: '9%', left: 0, right: 0, alignItems: 'center' },
  introTop: { color: colors.text, fontFamily: fonts.display, fontSize: 30, letterSpacing: 14, textShadowColor: colors.cyan, textShadowRadius: 18 },
  introBottom: { color: colors.magenta, fontFamily: fonts.display, fontSize: 54, letterSpacing: 8, textShadowColor: colors.magenta, textShadowRadius: 26 },
  introTag: { color: colors.cyan, fontFamily: fonts.heading, fontSize: 11, letterSpacing: 4, marginTop: 6 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 14 },
  logo: { color: colors.text, fontFamily: fonts.display, fontSize: 18, letterSpacing: 2, textShadowColor: colors.cyan, textShadowRadius: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  error: { color: colors.danger, fontFamily: fonts.bold, fontSize: 12 },
  icon: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: colors.line, backgroundColor: '#0b0724cc', alignItems: 'center', justifyContent: 'center' },
  iconText: { color: colors.text, fontSize: 18 },
  bannerWrap: { position: 'absolute', left: 24, right: 24, top: '44%', alignItems: 'center' },
  banner: { borderWidth: 2, borderRadius: 18, paddingHorizontal: 22, paddingVertical: 14, backgroundColor: '#080519ee', alignItems: 'center', gap: 4 },
  bannerTitle: { fontFamily: fonts.display, fontSize: 17, letterSpacing: 2, textAlign: 'center' },
  bannerDetail: { color: colors.text, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' },
  dock: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', gap: 8 },
  travel: { flex: 1, borderWidth: 1.5, borderRadius: 14, paddingVertical: 10, backgroundColor: '#080519d9', alignItems: 'center' },
  travelText: { fontFamily: fonts.heading, fontSize: 10, letterSpacing: 0.5, textAlign: 'center' },
})
