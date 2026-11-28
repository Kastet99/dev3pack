// One contender. Without an image, the card paints a poster from the project's name.
import { useState } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import type { Card, Side } from '@/src/contracts/api'
import { colors, fonts } from '@/src/ui/theme'

export const sideColor: Record<Side, string> = { a: colors.magenta, b: colors.cyan }

export function FighterCard({
  card,
  side,
  selected,
  dimmed,
  disabled,
  onPress,
}: {
  card: Card
  side: Side
  selected: boolean
  dimmed: boolean
  disabled: boolean
  onPress: () => void
}) {
  const accent = sideColor[side]
  const [broken, setBroken] = useState(false)
  const image = card.imageUrl && !broken ? card.imageUrl : null

  return (
    <Animated.View entering={FadeInDown.delay(side === 'a' ? 80 : 200).springify()} style={styles.column}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${side.toUpperCase()}: ${card.name}. ${card.oneLiner}. ${card.description}`}
        disabled={disabled}
        onPress={onPress}
        style={[
          styles.card,
          { borderColor: selected ? accent : colors.line },
          selected && { boxShadow: `0px 0px 24px ${accent}aa`, transform: [{ scale: 1.02 }] },
          dimmed && { opacity: 0.55 },
        ]}
      >
        <View style={[styles.poster, { backgroundColor: `${accent}22` }]}>
          {image ? (
            <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setBroken(true)} />
          ) : (
            <>
              <Text style={[styles.initial, { color: accent }]}>{card.name.slice(0, 1).toUpperCase()}</Text>
              <Text style={styles.description} numberOfLines={4}>
                {card.description}
              </Text>
            </>
          )}
          <View style={[styles.badge, { backgroundColor: accent }]}>
            <Text style={styles.badgeText}>{side.toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={2}>
            {card.name}
          </Text>
          <Text style={styles.line} numberOfLines={3}>
            {card.oneLiner}
          </Text>
          {card.claims.slice(0, 3).map((claim) => (
            <Text key={claim} style={[styles.claim, { borderColor: `${accent}66` }]} numberOfLines={2}>
              {claim}
            </Text>
          ))}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="link"
        hitSlop={8}
        onPress={() => {
          if (/^https?:\/\//i.test(card.sourceUrl)) Linking.openURL(card.sourceUrl).catch(console.warn)
        }}
      >
        <Text style={[styles.link, { color: accent }]}>Open site ↗</Text>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  column: { flex: 1, gap: 8 },
  card: { flex: 1, borderRadius: 18, borderWidth: 2, overflow: 'hidden', backgroundColor: colors.panelRaised },
  poster: { height: 150, alignItems: 'center', justifyContent: 'center', padding: 10 },
  initial: { fontFamily: fonts.display, fontSize: 44 },
  description: { color: colors.text, fontFamily: fonts.body, fontSize: 11, textAlign: 'center', opacity: 0.85 },
  badge: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.bg, fontFamily: fonts.display, fontSize: 13 },
  info: { padding: 10, gap: 6 },
  name: { color: colors.text, fontFamily: fonts.heading, fontSize: 14 },
  line: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 17 },
  claim: {
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 11,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  link: { fontFamily: fonts.bold, fontSize: 12, textAlign: 'center' },
})
