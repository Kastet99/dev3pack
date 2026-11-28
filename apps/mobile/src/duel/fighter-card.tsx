// One contender. Without an image, the card paints a poster from the project's name.
import { useState } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import type { Card, Side } from '@/src/contracts/api'
import { colors, fonts, slab, stamp } from '@/src/ui/theme'

export const sideColor: Record<Side, string> = { a: colors.orange, b: colors.teal }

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
          { borderColor: colors.ink, ...slab(selected ? 7 : 4) },
          selected && { borderColor: accent, transform: [{ scale: 1.02 }] },
          dimmed && { opacity: 0.55 },
        ]}
      >
        <View style={[styles.poster, { backgroundColor: accent }]}>
          {image ? (
            <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setBroken(true)} />
          ) : (
            <>
              <Text style={styles.initial}>{card.name.slice(0, 1).toUpperCase()}</Text>
              <Text style={styles.description} numberOfLines={4}>
                {card.description}
              </Text>
            </>
          )}
          <View style={styles.badge}>
            <Text style={[styles.badgeText, { color: accent }]}>{side.toUpperCase()}</Text>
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
            <Text key={claim} style={styles.claim} numberOfLines={2}>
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
  column: { flex: 1, gap: 10 },
  card: { flex: 1, borderRadius: 4, borderWidth: 4, overflow: 'hidden', backgroundColor: colors.paper },
  poster: { height: 150, alignItems: 'center', justifyContent: 'center', padding: 10, borderBottomWidth: 4, borderColor: colors.ink },
  initial: { color: colors.text, fontFamily: fonts.display, fontSize: 58, lineHeight: 74, ...stamp(4) },
  description: { color: colors.ink, fontFamily: fonts.bold, fontSize: 11, textAlign: 'center' },
  badge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 32,
    height: 32,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.display, fontSize: 18 },
  info: { padding: 9, gap: 6 },
  name: { color: colors.ink, fontFamily: fonts.display, fontSize: 19 },
  line: { color: '#4a3b26', fontFamily: fonts.body, fontSize: 14, lineHeight: 19 },
  claim: {
    color: colors.ink,
    fontFamily: fonts.bold,
    fontSize: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 6,
    paddingVertical: 1,
    backgroundColor: '#ecd9a8',
  },
  link: { fontFamily: fonts.heading, fontSize: 13, textAlign: 'center' },
})
