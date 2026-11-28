// "Byte needs you": drops from the top when a new bounty is funded.
import * as Haptics from 'expo-haptics'
import { useEffect } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { SlideInUp, SlideOutUp } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSound } from '@/src/audio/sound'
import { NeonButton } from '@/src/ui/components'
import { colors, fonts, formatUsdc } from '@/src/ui/theme'
import type { BountyNews } from './use-bounties'

const VISIBLE_MS = 20_000

export function BountyAlert({ news, onJudge, onDismiss }: { news: BountyNews; onJudge: () => void; onDismiss: () => void }) {
  const insets = useSafeAreaInsets()
  const sound = useSound()
  const { signature, reward } = news.bounty

  useEffect(() => {
    sound.play('bounty')
    sound.announce('bounty')
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
    const timer = setTimeout(onDismiss, VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [onDismiss, signature, sound])

  // A mock chain produces placeholder signatures that no explorer knows.
  const onChain = !signature.startsWith('mock-')

  return (
    <Animated.View
      entering={SlideInUp.springify().damping(14)}
      exiting={SlideOutUp}
      accessibilityLiveRegion="assertive"
      style={[styles.card, { top: insets.top + 8 }]}
    >
      <View style={styles.row}>
        <Text style={styles.bot}>🤖</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>BYTE NEEDS A HUMAN</Text>
          <Text style={styles.text}>New bounty: {formatUsdc(reward)} USDC for your opinion.</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={14} onPress={onDismiss}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <NeonButton accent={colors.cyan} label="Judge now" onPress={onJudge} />
      {onChain ? (
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            Linking.openURL(`https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`).catch(console.warn)
          }
        >
          <Text style={styles.link}>Funding transaction ↗</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    gap: 12,
    padding: 16,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.cyan,
    backgroundColor: '#07203cf5',
    boxShadow: `0px 0px 34px ${colors.cyan}aa`,
    zIndex: 60,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bot: { fontSize: 32 },
  title: { color: colors.cyan, fontFamily: fonts.display, fontSize: 14, letterSpacing: 1 },
  text: { color: colors.text, fontFamily: fonts.body, fontSize: 14 },
  close: { color: colors.muted, fontSize: 18 },
  link: { color: colors.cyan, fontFamily: fonts.bold, fontSize: 12, textAlign: 'center' },
})
