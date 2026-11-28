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
import { colors, fonts } from '@/src/ui/theme'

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
      <NeonButton accent={colors.gold} kind={backed ? 'solid' : 'ghost'} disabled={disabled} label={backed ? '★ Backed' : 'Back this pitch'} onPress={onBack} />
      <Pressable accessibilityRole="button" onPress={onOther} hitSlop={8}>
        <Text style={styles.swipe}>{number === 1 ? 'See the other pitch →' : '← See the other pitch'}</Text>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, borderWidth: 1, borderColor: colors.gold, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 8 },
  tabActive: { backgroundColor: colors.gold },
  tabText: { color: colors.gold, fontFamily: fonts.bold, fontSize: 13, textAlign: 'center' },
  card: { borderWidth: 2, borderColor: '#6d5320', borderRadius: 22, padding: 18, gap: 10, backgroundColor: '#1c1330' },
  backed: { borderColor: colors.gold, boxShadow: `0px 0px 26px ${colors.gold}88` },
  kicker: { color: colors.gold, fontFamily: fonts.heading, fontSize: 11, letterSpacing: 3 },
  name: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  oneLiner: { color: colors.text, fontFamily: fonts.body, fontSize: 17, lineHeight: 23 },
  rule: { height: 1, backgroundColor: '#6d5320' },
  claimRow: { flexDirection: 'row', gap: 12, alignItems: 'baseline' },
  claimIndex: { color: colors.gold, fontFamily: fonts.display, fontSize: 13 },
  claim: { flex: 1, color: colors.text, fontFamily: fonts.bold, fontSize: 15 },
  description: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  swipe: { color: colors.muted, fontFamily: fonts.bold, fontSize: 12, textAlign: 'center' },
})
