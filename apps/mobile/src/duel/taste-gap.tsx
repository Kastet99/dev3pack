// What the crowd said, and how far Byte is from it. Shown only after voting.
import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, ZoomIn } from 'react-native-reanimated'
import { useSound } from '@/src/audio/sound'
import type { QuestResult, Side } from '@/src/contracts/api'
import { colors, fonts, slab, stamp } from '@/src/ui/theme'
import { sideColor } from './fighter-card'

export function TasteGap({ result, choice }: { result: QuestResult; choice: Side }) {
  const sound = useSound()
  const shareA = result.total ? Math.round((result.votesA / result.total) * 100) : 0
  const grow = useSharedValue(0)
  const gap = useSharedValue(0)
  const hasGap = result.byteLean !== null && result.tasteGap !== null && result.total > 0

  useEffect(() => {
    grow.value = withTiming(1, { duration: 800 })
    if (hasGap) {
      gap.value = withDelay(700, withSpring((result.tasteGap ?? 0) / 100, { damping: 9, stiffness: 90 }))
      const timer = setTimeout(() => {
        sound.play('slam')
        sound.announce('gap')
      }, 700)
      return () => clearTimeout(timer)
    }
  }, [gap, grow, hasGap, result.tasteGap, sound])

  const barA = useAnimatedStyle(() => ({ width: `${Math.max(0, shareA * grow.value)}%` }))
  const meter = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(100, gap.value * 100))}%` }))

  return (
    <View style={styles.box}>
      <Text style={styles.heading}>HUMANS · {result.total} {result.total === 1 ? 'VOTE' : 'VOTES'}</Text>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, { backgroundColor: sideColor.a }, barA]} />
        <View style={{ flex: 1, backgroundColor: result.total ? sideColor.b : colors.line }} />
      </View>
      <View style={styles.row}>
        <Text style={[styles.share, { color: sideColor.a }]}>
          A {shareA}%{choice === 'a' ? ' · you' : ''}
        </Text>
        <Text style={[styles.share, { color: sideColor.b }]}>
          {choice === 'b' ? 'you · ' : ''}B {result.total ? 100 - shareA : 0}%
        </Text>
      </View>
      {hasGap ? (
        <Animated.View entering={ZoomIn.delay(700).springify()} style={styles.gapBox}>
          <Text style={styles.heading}>TASTE GAP</Text>
          <Text style={styles.gapNumber}>{result.tasteGap}%</Text>
          <View style={styles.meter}>
            <Animated.View style={[styles.fill, { backgroundColor: colors.gold }, meter]} />
          </View>
          <Text style={styles.note}>
            Byte leaned {result.byteLean!.toUpperCase()}. {result.tasteGap}% of {result.total} human{' '}
            {result.total === 1 ? 'vote' : 'votes'} went the other way.
          </Text>
        </Animated.View>
      ) : (
        <Text style={styles.note}>Byte’s pick stays hidden until this duel settles.</Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { gap: 10, borderWidth: 3, borderColor: colors.ink, borderRadius: 4, padding: 16, backgroundColor: colors.panelRaised, ...slab(5) },
  heading: { color: colors.muted, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 2, textAlign: 'center' },
  track: { height: 22, borderWidth: 3, borderColor: colors.ink, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.line },
  fill: { height: '100%' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  share: { fontFamily: fonts.bold, fontSize: 15 },
  gapBox: { gap: 8, alignItems: 'stretch', marginTop: 6 },
  gapNumber: { color: colors.gold, fontFamily: fonts.display, fontSize: 68, textAlign: 'center', ...stamp(5) },
  meter: { height: 18, borderWidth: 3, borderColor: colors.ink, overflow: 'hidden', backgroundColor: colors.line },
  note: { color: colors.text, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' },
})
