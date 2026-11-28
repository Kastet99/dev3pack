// One contender. Without an image, the card paints a poster from the project's name.
import { useState } from 'react'
import { Image, Linking, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import type { Card, Side } from '@/src/contracts/api'
import { colors, fonts } from '@/src/ui/theme'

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
  const { width, height } = useWindowDimensions()
  const landscape = width > height
  const [broken, setBroken] = useState(false)
  const image = card.imageUrl && !broken ? card.imageUrl : null
  const [zoomed, setZoomed] = useState(false)

  return (
    <Animated.View entering={FadeInDown.delay(side === 'a' ? 80 : 200).springify()} style={styles.column}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${side.toUpperCase()}: ${card.name}. ${card.oneLiner}. ${card.description}`}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.card,
          selected && { borderColor: accent },
          dimmed && { opacity: 0.74 },
          pressed && { opacity: 0.84 },
        ]}
      >
        <View style={[styles.poster, landscape && styles.posterLandscape, image !== null && styles.posterImage, { backgroundColor: side === 'a' ? '#61354f' : '#244a59' }]}>
          {image ? (
            <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="contain" onError={() => setBroken(true)} />
          ) : (
            <>
              <Text style={[styles.initial, landscape && styles.initialLandscape]}>{card.name.slice(0, 1).toUpperCase()}</Text>
            </>
          )}
          <View style={[styles.topStripe, { backgroundColor: accent }]} />
          <View style={[styles.badge, { backgroundColor: accent }]}>
            <Text style={styles.badgeText}>{side.toUpperCase()}</Text>
          </View>
        </View>
        <View style={[styles.info, landscape && styles.infoLandscape]}>
          <Text style={styles.name} numberOfLines={2}>
            {card.name}
          </Text>
          {card.oneLiner ? (
            <Text style={styles.line} numberOfLines={3}>
              {card.oneLiner}
            </Text>
          ) : null}
          {card.description ? <Text style={styles.description} numberOfLines={4}>{card.description}</Text> : null}
          {card.claims.slice(0, 3).map((claim) => (
            <Text key={claim} style={styles.claim} numberOfLines={2}>
              • {claim}
            </Text>
          ))}
        </View>
        <View style={[styles.pickBar, selected && { backgroundColor: accent }]}>
          <Text style={[styles.pickText, selected && { color: '#171923' }]}>{selected ? '✓  PICKED' : 'TAP TO PICK'}</Text>
        </View>
      </Pressable>
      {image ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setZoomed(true)}>
          <Text style={[styles.link, { color: accent }]}>View full size ⤢</Text>
        </Pressable>
      ) : null}
      {image && zoomed ? (
        <Modal transparent animationType="fade" supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setZoomed(false)}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close the full size image" style={styles.zoom} onPress={() => setZoomed(false)}>
            <Image source={{ uri: image }} style={styles.zoomImage} resizeMode="contain" />
          </Pressable>
        </Modal>
      ) : null}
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
  card: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', backgroundColor: colors.panel },
  poster: { height: 120, alignItems: 'center', justifyContent: 'center', padding: 10, backgroundColor: '#30333d' },
  posterLandscape: { height: 52, padding: 0 },
  // Slides are wide and full of text: show all of it, never a crop.
  posterImage: { height: 'auto', aspectRatio: 16 / 9 },
  zoom: { flex: 1, backgroundColor: 'rgba(8,9,14,0.96)', padding: 12 },
  zoomImage: { flex: 1, width: '100%' },
  topStripe: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  initial: { color: colors.text, fontFamily: fonts.display, fontSize: 54 },
  initialLandscape: { fontSize: 32 },
  description: { color: '#aeb2bd', fontSize: 12, lineHeight: 18 },
  badge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 32,
    height: 32,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#171923', fontFamily: fonts.display, fontSize: 18 },
  info: { padding: 14, gap: 8 },
  infoLandscape: { padding: 10, gap: 4 },
  name: { color: '#fff', fontFamily: fonts.heading, fontSize: 18 },
  line: { color: '#c8cbd2', fontSize: 14, lineHeight: 20 },
  claim: { color: '#aeb2bd', fontSize: 12, lineHeight: 18 },
  pickBar: { marginTop: 'auto', padding: 10, backgroundColor: colors.panelRaised, alignItems: 'center' },
  pickText: { color: '#e6e6ec', fontFamily: fonts.heading, fontSize: 11, letterSpacing: 1 },
  link: { color: '#b8bdc8', fontSize: 12, textAlign: 'center' },
})
