// What happens inside a building: pick a winner, say why, collect the reward.
import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn, SlideInDown, SlideOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PRACTICE_PLAYER } from '@/src/api/demo'
import { useSound } from '@/src/audio/sound'
import { ClaimOverlay } from '@/src/claim/claim-overlay'
import type { BuildingId, Quest, Side } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { Ballot } from '@/src/state/ballots'
import { Body, Chip, NeonButton, Notice, Shimmer, Title } from '@/src/ui/components'
import { buildingTheme, colors, fonts, formatUsdc } from '@/src/ui/theme'
import { PitchStage } from '@/src/vc/pitch-stage'
import { PartnerSim } from '@/src/vc/partner-sim'
import { SlideDuel } from '@/src/vc/slide-duel'
import { HoldToTalk } from '@/src/voice/hold-to-talk'
import { useConnect } from '@/src/wallet/use-connect'
import { FighterCard, sideColor } from './fighter-card'
import { TasteGap } from './taste-gap'
import { useDuel } from './use-duel'

export function BuildingPanel({
  building,
  questId,
  wallet,
  onClose,
}: {
  building: BuildingId
  /** A specific duel to resume, for example from a bounty alert. */
  questId?: string
  wallet: string | null
  onClose: () => void
}) {
  const theme = buildingTheme[building]
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const landscape = width > height
  const { api, update } = useAppState()
  const player = api.mode === 'demo' ? wallet ?? PRACTICE_PLAYER : wallet
  const [activity, setActivity] = useState<'duel' | 'partner' | 'slides'>('duel')

  return (
    <Animated.View
      entering={SlideInDown.duration(380)}
      exiting={SlideOutDown.duration(260)}
      style={[styles.panel, { paddingTop: insets.top + 8, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      <View style={[styles.header, { borderBottomColor: theme.accent }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionLabel, { color: theme.accent }]}>{theme.activity.toUpperCase()}</Text>
          <Text accessibilityRole="header" style={styles.heading}>{theme.name}</Text>
          {!landscape ? <Body style={styles.tagline}>{theme.tagline}</Body> : null}
        </View>
        {api.mode === 'demo' ? <Chip color={colors.gold} label="PRACTICE" /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Back to the city" hitSlop={12} onPress={onClose} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
      {building === 'vc_arena' && !questId ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 10 }}>
          <NeonButton label="Paid duels" accent={activity === 'duel' ? colors.gold : colors.muted} onPress={() => setActivity('duel')} />
          <NeonButton label="Slide duels" accent={activity === 'slides' ? colors.gold : colors.muted} onPress={() => setActivity('slides')} />
          <NeonButton label="Partner simulator" accent={activity === 'partner' ? colors.gold : colors.muted} onPress={() => setActivity('partner')} />
        </View>
      ) : null}
      {building === 'vc_arena' && !questId && activity === 'partner' ? <PartnerSim /> : building === 'vc_arena' && !questId && activity === 'slides' ? <SlideDuel /> : player ? (
        <Duel key={`${player}:${api.mode}`} building={building} questId={questId} wallet={player} onClose={onClose} bottom={insets.bottom} />
      ) : (
        <ConnectGate accent={theme.accent} onPractice={() => update({ demo: true })} />
      )}
    </Animated.View>
  )
}

function ConnectGate({ accent, onPractice }: { accent: string; onPractice: () => void }) {
  const { connect, busy, error } = useConnect()
  return (
    <View style={styles.content}>
      <Notice
        accent={error ? colors.danger : accent}
        title="Connect your wallet"
        message={error || 'Your devnet wallet is your player card. Rewards land there.'}
        actions={[
          { label: busy ? 'Opening wallet…' : 'Connect wallet', onPress: () => { if (!busy) void connect() } },
          { label: 'Switch to practice mode', onPress: onPractice },
        ]}
      />
    </View>
  )
}

function Duel({
  building,
  questId,
  wallet,
  onClose,
  bottom,
}: {
  building: BuildingId
  questId?: string
  wallet: string
  onClose: () => void
  bottom: number
}) {
  const { api } = useAppState()
  const practice = api.mode === 'demo'
  const { state, vote, next, retry, showResult } = useDuel(wallet, building, questId)
  const theme = buildingTheme[building]
  const [claiming, setClaiming] = useState<Ballot | null>(null)
  const scroll = useRef<ScrollViewInstance>(null)

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false })
  }, [state.phase])

  return (
    <>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          {state.phase === 'loading' ? (
            <View style={{ gap: 14 }} accessibilityLabel="Loading duel">
              <Shimmer style={{ height: 28 }} />
              <View style={styles.cards}>
                <Shimmer style={{ flex: 1, height: 320 }} />
                <Shimmer style={{ flex: 1, height: 320 }} />
              </View>
              <Shimmer style={{ height: 52 }} />
            </View>
          ) : state.phase === 'empty' ? (
            <Notice
              accent={theme.accent}
              title={practice ? 'Venue complete' : 'All judged'}
              message={practice
                ? 'You judged every practice duel at this venue. Explore another venue in the district.'
                : 'No funded duel is waiting for you here. New bounties appear as they are funded.'}
              actions={[
                ...(practice ? [] : [{ label: 'Check again', onPress: next }]),
                { label: 'Back to city', onPress: onClose },
              ]}
            />
          ) : state.phase === 'error' ? (
            <Notice
              accent={colors.danger}
              title="Signal lost"
              message={state.message}
              actions={[
                { label: 'Retry', onPress: retry },
                { label: 'Back to city', onPress: onClose },
              ]}
            />
          ) : state.phase === 'choosing' ? (
            <Choosing key={state.quest.id} practice={practice} quest={state.quest} voting={state.voting} error={state.error} onVote={vote} onSkip={next} />
          ) : (
            <Animated.View entering={FadeIn} style={{ gap: 14 }}>
              <Title style={styles.center}>
                Vote locked: <Text style={{ color: sideColor[state.ballot.choice] }}>{state.ballot.choice.toUpperCase()}</Text>
              </Title>
              <Body style={[styles.center, { color: colors.muted }]}>
                {state.quest ? state.quest[state.ballot.choice].name : state.ballot.prompt}
              </Body>
              <NeonButton
                accent={colors.gold}
                label={practice ? 'Collect practice reward' : `Claim ${formatUsdc(state.ballot.reward)} USDC`}
                onPress={() => setClaiming(state.ballot)}
              />
              {state.result.status === 'ready' ? (
                <TasteGap result={state.result.result} choice={state.ballot.choice} />
              ) : state.result.status === 'loading' ? (
                <Shimmer style={{ height: 150 }} />
              ) : (
                <NeonButton
                  accent={colors.muted}
                  kind="ghost"
                  label="Results did not load. Retry"
                  onPress={() => void showResult(state.ballot, state.quest)}
                />
              )}
              <NeonButton accent={theme.accent} kind="ghost" label="Next duel" onPress={next} />
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {claiming ? <ClaimOverlay ballot={claiming} owner={wallet} onClose={(paid) => (setClaiming(null), paid ? next() : undefined)} /> : null}
    </>
  )
}

function Choosing({
  practice,
  quest,
  voting,
  error,
  onVote,
  onSkip,
}: {
  practice: boolean
  quest: Quest
  voting: boolean
  error?: string
  onVote: (quest: Quest, choice: Side, reason: string) => Promise<boolean>
  onSkip: () => void
}) {
  const sound = useSound()
  const { width, height } = useWindowDimensions()
  const landscape = width > height
  const [choice, setChoice] = useState<Side | null>(null)
  const [reason, setReason] = useState('')
  const [showReason, setShowReason] = useState(false)

  const pick = (side: Side) => {
    sound.play('tap')
    setChoice(side)
  }

  return (
    <View style={{ gap: landscape ? 8 : 14 }}>
      <View style={styles.roundMeta}>
        <Text style={styles.roundLabel}>DUEL BRIEF</Text>
        <Text style={styles.reward}>{practice ? 'PRACTICE REWARD' : `${formatUsdc(quest.reward)} DEVNET USDC`}</Text>
      </View>
      <Text style={[styles.question, landscape && styles.questionLandscape]}>{quest.prompt}</Text>
      {quest.building === 'vc_arena' ? (
        <PitchStage quest={quest} choice={choice} disabled={voting} onPick={pick} />
      ) : (
        <View style={styles.cards}>
          {(['a', 'b'] as const).map((side) => (
            <FighterCard key={side} card={quest[side]} side={side} selected={choice === side} dimmed={choice !== null && choice !== side} disabled={voting} onPress={() => pick(side)} />
          ))}
        </View>
      )}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showReason }} onPress={() => setShowReason(!showReason)} style={styles.reasonToggle}>
        <Text style={styles.reasonLabel}>{showReason ? '−' : '+'}  Add a reason <Text style={styles.optional}>optional</Text></Text>
      </Pressable>
      {showReason ? <View style={{ gap: 10 }}>
        <TextInput accessibilityLabel="Why this one? Optional" value={reason} onChangeText={setReason} placeholder="What stood out to you?" placeholderTextColor="#9298a5" multiline maxLength={500} editable={!voting} style={styles.input} />
        <HoldToTalk disabled={voting} onTranscript={(text) => setReason((current) => (current ? `${current} ${text}` : text).slice(0, 500))} />
      </View> : null}
      {error ? <Body style={[styles.center, { color: colors.danger }]}>{error}</Body> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !choice || voting }}
        disabled={!choice || voting}
        style={[styles.submit, (!choice || voting) && styles.submitDisabled]}
        onPress={() => {
          if (!choice) return
          void onVote(quest, choice, reason).then((ok) => {
            if (ok) {
              sound.play('vote')
              sound.announce('vote')
            } else {
              sound.play('error')
            }
          })
        }}
      ><Text style={[styles.submitText, (!choice || voting) && { color: '#e3e2e7' }]}>{voting ? 'LOCKING IN…' : choice ? 'LOCK IN YOUR PICK  →' : 'PICK YOUR CONTENDER'}</Text></Pressable>

      {error ? <NeonButton accent={colors.muted} kind="ghost" label="Load another duel" onPress={onSkip} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg, zIndex: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingBottom: 9, borderBottomWidth: 1 },
  sectionLabel: { fontFamily: fonts.heading, fontSize: 10, letterSpacing: 1.4 },
  tagline: { color: '#a8adba', fontSize: 13 },
  close: { width: 44, height: 44, borderRadius: 9, backgroundColor: colors.panelRaised, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: colors.text, fontSize: 18 },
  content: { padding: 18, paddingTop: 14, gap: 14, flexGrow: 1, width: '100%', maxWidth: 920, alignSelf: 'center' },
  cards: { flexDirection: 'row', gap: 12 },
  center: { textAlign: 'center' },
  heading: { color: '#fff3d7', fontFamily: fonts.display, fontSize: 22, letterSpacing: 0.5 },
  roundMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  roundLabel: { color: colors.orange, fontFamily: fonts.heading, fontSize: 11, letterSpacing: 1.6 },
  question: { color: '#fff8e9', fontFamily: fonts.display, fontSize: 27, lineHeight: 34, textAlign: 'left' },
  questionLandscape: { fontSize: 20, lineHeight: 26 },
  reasonToggle: { paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#292b3b', borderRadius: 8 },
  reasonLabel: { color: '#f1f2f5', fontSize: 14, fontWeight: '600' },
  optional: { color: '#9298a5', fontWeight: '400' },
  submit: { minHeight: 54, borderRadius: 12, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  submitDisabled: { backgroundColor: colors.panelRaised },
  submitText: { color: '#24212a', fontFamily: fonts.heading, fontSize: 15, letterSpacing: 1 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#454a56',
    borderRadius: 12,
    backgroundColor: '#20232b',
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  reward: { color: '#aeb2bd', fontSize: 12, textAlign: 'center' },
})
