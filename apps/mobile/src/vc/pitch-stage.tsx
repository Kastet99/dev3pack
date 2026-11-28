// VC Arena: two pitch cards on stage. Swipe between them, then back one.
import { useRef, useState } from 'react'
import {
  Image,
  LayoutChangeEvent,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import Animated, { FadeInRight, useReducedMotion } from 'react-native-reanimated'
import type { Card, Quest, Side } from '@/src/contracts/api'
import { NeonButton } from '@/src/ui/components'
import { colors, fonts, slab } from '@/src/ui/theme'

const SIDES: Side[] = ['a', 'b']
const GAP = 12

export function PitchStage({
  quest,
  choice,
  disabled,
  onPick,
}: {
  quest: Quest
  choice: Side | null
  disabled: boolean
  onPick: (side: Side) => void
}) {
  const reducedMotion = useReducedMotion()
  const [width, setWidth] = useState(0)
  const [page, setPage] = useState(0)
  const scroller = useRef<ScrollViewInstance>(null)

  const show = (index: number) => scroller.current?.scrollTo({ x: index * (width + GAP), animated: !reducedMotion })

  return (
    <View style={{ gap: 10 }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {SIDES.map((side, i) => (
          <Pressable
            key={side}
            accessibilityRole="tab"
            accessibilityState={{ selected: page === i }}
            onPress={() => show(i)}
            style={[styles.tab, page === i && styles.tabActive]}
          >
            <Text style={[styles.tabText, page === i && { color: colors.bg }]} numberOfLines={1}>
              {choice === side ? '★ ' : ''}
              {quest[side].name}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView
        ref={scroller}
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={width + GAP}
        decelerationRate="fast"
        contentContainerStyle={{ gap: GAP }}
        disableIntervalMomentum
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          if (width) setPage(Math.round(e.nativeEvent.contentOffset.x / (width + GAP)))
        }}
        scrollEventThrottle={32}
      >
        {width
          ? SIDES.map((side, i) => (
              <Pitch
                key={side}
                card={quest[side]}
                number={i + 1}
                width={width}
                backed={choice === side}
                disabled={disabled}
                onBack={() => onPick(side)}
                onOther={() => show(1 - i)}
              />
            ))
          : null}
      </ScrollView>
    </View>
  )
}

function Pitch({
  card,
  number,
  width,
  backed,
  disabled,
  onBack,
  onOther,
}: {
  card: Card
  number: number
  width: number
  backed: boolean
  disabled: boolean
  onBack: () => void
  onOther: () => void
}) {
  const [imageFailed, setImageFailed] = useState(false)
  const { width: screenWidth, height: screenHeight } = useWindowDimensions()
  const landscape = screenWidth > screenHeight
  return (
    <Animated.View
      entering={FadeInRight.delay(number * 120)}
      style={[styles.card, { width }, landscape && styles.cardWide, backed && styles.backed]}
    >
      {card.imageUrl && !imageFailed ? (
        <Image
          source={{ uri: card.imageUrl }}
          style={[styles.art, landscape && styles.artWide]}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        />
      ) : null}
      <View style={styles.pitchBody}>
        <Text style={styles.kicker}>PITCH {number} OF 2</Text>
        <Text style={[styles.name, landscape && styles.nameWide]}>{card.name}</Text>
        <Text style={styles.oneLiner}>{card.oneLiner}</Text>
        <View style={styles.rule} />
        {card.claims.slice(0, 3).map((claim, i) => (
          <Text key={i} style={styles.claim}>
            • {claim}
          </Text>
        ))}
        <Text style={styles.description}>{card.description}</Text>
      </View>
      <View style={[styles.pitchActions, landscape && styles.actionsWide]}>
        <NeonButton
          accent={backed ? colors.gold : colors.teal}
          disabled={disabled}
          label={backed ? '✓ Pitch picked' : 'Back this pitch'}
          onPress={onBack}
        />
        <View style={styles.pitchLinks}>
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              if (/^https?:\/\//i.test(card.sourceUrl)) Linking.openURL(card.sourceUrl).catch(console.warn)
            }}
            style={styles.pitchLink}
          >
            <Text style={styles.swipe}>Open site ↗</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onOther} style={styles.pitchLink}>
            <Text style={styles.swipe}>{number === 1 ? 'Next pitch →' : '← First pitch'}</Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tabActive: { backgroundColor: colors.gold, borderColor: colors.ink },
  tabText: { color: colors.gold, fontFamily: fonts.heading, fontSize: 14, textAlign: 'center' },
  card: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 18,
    gap: 8,
    backgroundColor: colors.panel,
    overflow: 'hidden',
  },
  backed: { borderColor: colors.gold, ...slab(6) },
  cardWide: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 14 },
  art: { height: 120, borderRadius: 8 },
  artWide: { width: '22%', maxWidth: 165, height: 124 },
  pitchBody: { flexShrink: 1, flexGrow: 1, gap: 3 },
  pitchActions: { gap: 4 },
  actionsWide: { maxWidth: '32%' },
  nameWide: { fontSize: 25, lineHeight: 31 },
  kicker: { color: colors.gold, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 3 },
  name: { color: colors.text, fontFamily: fonts.display, fontSize: 32, lineHeight: 42 },
  oneLiner: { color: colors.text, fontFamily: fonts.bold, fontSize: 18, lineHeight: 25 },
  rule: { height: 1, backgroundColor: colors.line },
  claim: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  description: { color: colors.muted, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  pitchLinks: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
  pitchLink: { minHeight: 44, justifyContent: 'center' },
  swipe: { color: colors.muted, fontFamily: fonts.heading, fontSize: 13, textAlign: 'center' },
})
