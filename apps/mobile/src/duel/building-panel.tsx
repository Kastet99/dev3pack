// What happens inside a building: pick a winner, say why, collect the reward.
import { useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn, SlideInDown, SlideOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSound } from '@/src/audio/sound'
import { ClaimOverlay } from '@/src/claim/claim-overlay'
import type { BuildingId, Quest, Side } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { Ballot } from '@/src/state/ballots'
import { Body, Chip, NeonButton, Notice, Shimmer, Title } from '@/src/ui/components'
import { buildingTheme, colors, fonts, formatUsdc } from '@/src/ui/theme'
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
  const { api } = useAppState()

  return (
    <Animated.View
      entering={SlideInDown.duration(380)}
      exiting={SlideOutDown.duration(260)}
      style={[styles.panel, { paddingTop: insets.top + 8, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>{theme.name}</Text>
          {!landscape ? <Body style={styles.tagline}>{theme.tagline}</Body> : null}
        </View>
        {api.mode === 'demo' ? <Chip color={colors.gold} label="DEMO DATA" /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Back to the city" hitSlop={12} onPress={onClose} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
      {wallet ? (
        <Duel key={`${wallet}:${api.mode}`} building={building} questId={questId} wallet={wallet} onClose={onClose} bottom={insets.bottom} />
      ) : (
        <ConnectGate accent={theme.accent} />
      )}
    </Animated.View>
  )
}

function ConnectGate({ accent }: { accent: string }) {
  const { connect, busy, error } = useConnect()
  return (
    <View style={styles.content}>
      <Notice
        accent={error ? colors.danger : accent}
        title="Connect your wallet"
        message={error || 'Your devnet wallet is your player card. Rewards land there.'}
        actions={[{ label: busy ? 'Opening wallet…' : 'Connect wallet', onPress: connect }]}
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
  const { state, vote, next, retry, showResult } = useDuel(wallet, building, questId)
  const theme = buildingTheme[building]
  const [claiming, setClaiming] = useState<Ballot | null>(null)

  return (
    <>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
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
              title="All judged"
              message="No funded duel is waiting for you here. New bounties appear as they are funded."
              actions={[
                { label: 'Check again', onPress: next },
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
            <Choosing key={state.quest.id} quest={state.quest} voting={state.voting} error={state.error} onVote={vote} onSkip={next} />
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
                label={`Claim ${formatUsdc(state.ballot.reward)} USDC`}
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
      {claiming ? <ClaimOverlay ballot={claiming} onClose={(paid) => (setClaiming(null), paid ? next() : undefined)} /> : null}
    </>
  )
}

function Choosing({
  quest,
  voting,
  error,
  onVote,
  onSkip,
}: {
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
      {!landscape ? <Text style={styles.roundLabel}>✦  THE CHALLENGE  ✦</Text> : null}
      <Text style={[styles.question, landscape && styles.questionLandscape]}>{quest.prompt}</Text>
      {!landscape ? <Text style={styles.helper}>TAP A CONTENDER TO MAKE YOUR PICK</Text> : null}
      <View style={styles.cards}>
        {(['a', 'b'] as const).map((side) => (
          <FighterCard key={side} card={quest[side]} side={side} selected={choice === side} dimmed={choice !== null && choice !== side} disabled={voting} onPress={() => pick(side)} />
        ))}
      </View>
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
      <Text style={styles.reward}>
        Reward {formatUsdc(quest.reward)} USDC for taking part, whichever you pick.
      </Text>
      {error ? <NeonButton accent={colors.muted} kind="ghost" label="Load another duel" onPress={onSkip} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { ...StyleSheet.absoluteFill, backgroundColor: '#1b1c2a', zIndex: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingBottom: 10 },
  tagline: { color: '#a8adba', fontSize: 13 },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#292c34', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: colors.text, fontSize: 18 },
  content: { padding: 18, paddingTop: 6, gap: 14, flexGrow: 1 },
  cards: { flexDirection: 'row', gap: 12 },
  center: { textAlign: 'center' },
  heading: { color: '#fff3d7', fontFamily: fonts.display, fontSize: 22, letterSpacing: 0.5 },
  roundLabel: { color: '#ffce79', fontFamily: fonts.heading, fontSize: 11, letterSpacing: 2, textAlign: 'center', marginTop: 12 },
  question: { color: '#fff8e9', fontFamily: fonts.display, fontSize: 27, lineHeight: 34, textAlign: 'center' },
  questionLandscape: { fontSize: 20, lineHeight: 26 },
  helper: { color: '#afb1c3', fontFamily: fonts.heading, fontSize: 10, letterSpacing: 1.2, textAlign: 'center', marginTop: -6 },
  reasonToggle: { paddingVertical: 12, paddingHorizontal: 14, backgroundColor: '#292b3b', borderRadius: 8 },
  reasonLabel: { color: '#f1f2f5', fontSize: 14, fontWeight: '600' },
  optional: { color: '#9298a5', fontWeight: '400' },
  submit: { minHeight: 54, borderRadius: 12, backgroundColor: '#ffce79', borderBottomWidth: 5, borderBottomColor: '#a6643c', alignItems: 'center', justifyContent: 'center' },
  submitDisabled: { backgroundColor: '#4a4b58', borderBottomColor: '#30313b' },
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
