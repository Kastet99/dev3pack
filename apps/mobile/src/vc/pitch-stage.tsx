// VC Arena: two pitch cards on stage. Swipe between them, then back one.
import { useRef, useState } from 'react'
import {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import Animated, { FadeInRight } from 'react-native-reanimated'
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
  const [width, setWidth] = useState(0)
  const [page, setPage] = useState(0)
  const scroller = useRef<ScrollViewInstance>(null)

  const show = (index: number) => scroller.current?.scrollTo({ x: index * (width + GAP), animated: true })

  return (
    <View style={{ gap: 10 }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.tabs}>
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
  return (
    <Animated.View entering={FadeInRight.delay(number * 120)} style={[styles.card, { width }, backed && styles.backed]}>
      <Text style={styles.kicker}>PITCH {number} OF 2</Text>
      <Text style={styles.name}>{card.name}</Text>
      <Text style={styles.oneLiner}>{card.oneLiner}</Text>
      <View style={styles.rule} />
      {card.claims.slice(0, 3).map((claim, i) => (
        <View key={claim} style={styles.claimRow}>
          <Text style={styles.claimIndex}>0{i + 1}</Text>
          <Text style={styles.claim}>{claim}</Text>
        </View>
      ))}
      <Text style={styles.description}>{card.description}</Text>
      <NeonButton accent={backed ? colors.gold : colors.teal} disabled={disabled} label={backed ? '★ Backed' : 'Back this pitch'} onPress={onBack} />
      <Pressable accessibilityRole="button" onPress={onOther} hitSlop={8}>
        <Text style={styles.swipe}>{number === 1 ? 'See the other pitch →' : '← See the other pitch'}</Text>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, borderWidth: 3, borderColor: colors.gold, borderRadius: 4, paddingVertical: 6, paddingHorizontal: 8 },
  tabActive: { backgroundColor: colors.gold, borderColor: colors.ink },
  tabText: { color: colors.gold, fontFamily: fonts.heading, fontSize: 14, textAlign: 'center' },
  card: { borderWidth: 4, borderColor: colors.ink, borderRadius: 4, padding: 18, gap: 10, backgroundColor: colors.paper },
  backed: { borderColor: colors.gold, ...slab(6) },
  kicker: { color: '#a4482f', fontFamily: fonts.heading, fontSize: 12, letterSpacing: 3 },
  name: { color: colors.ink, fontFamily: fonts.display, fontSize: 32, lineHeight: 42 },
  oneLiner: { color: colors.ink, fontFamily: fonts.bold, fontSize: 18, lineHeight: 25 },
  rule: { height: 3, backgroundColor: colors.ink },
  claimRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  claimIndex: { color: '#a4482f', fontFamily: fonts.display, fontSize: 17 },
  claim: { flex: 1, color: colors.ink, fontFamily: fonts.bold, fontSize: 16 },
  description: { color: '#5a4a31', fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  swipe: { color: '#5a4a31', fontFamily: fonts.heading, fontSize: 13, textAlign: 'center' },
})
