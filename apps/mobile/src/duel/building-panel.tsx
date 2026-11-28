// What happens inside a building: pick a winner, say why, collect the reward.
import { useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { FadeIn, SlideInDown, SlideOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSound } from '@/src/audio/sound'
import { ClaimOverlay } from '@/src/claim/claim-overlay'
import type { BuildingId, Quest, Side } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { Ballot } from '@/src/state/ballots'
import { Body, Chip, NeonButton, Notice, Shimmer, Title } from '@/src/ui/components'
import { buildingTheme, colors, fonts, formatUsdc, stamp } from '@/src/ui/theme'
import { PitchStage } from '@/src/vc/pitch-stage'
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
  const { api } = useAppState()

  return (
    <Animated.View
      entering={SlideInDown.duration(380)}
      exiting={SlideOutDown.duration(260)}
      style={[styles.panel, { paddingTop: insets.top + 8, borderColor: theme.accent }]}
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Title style={[styles.heading, { color: theme.accent }]}>{theme.name.toUpperCase()}</Title>
          <Body style={styles.tagline}>{theme.tagline}</Body>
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
  const [choice, setChoice] = useState<Side | null>(null)
  const [reason, setReason] = useState('')

  const pick = (side: Side) => {
    sound.play('tap')
    setChoice(side)
  }

  return (
    <View style={{ gap: 14 }}>
      <Title style={styles.center}>{quest.prompt}</Title>
      {quest.building === 'vc_arena' ? (
        <PitchStage quest={quest} choice={choice} disabled={voting} onPick={pick} />
      ) : (
        <View style={styles.cards}>
          {(['a', 'b'] as const).map((side) => (
            <FighterCard
              key={side}
              card={quest[side]}
              side={side}
              selected={choice === side}
              dimmed={choice !== null && choice !== side}
              disabled={voting}
              onPress={() => pick(side)}
            />
          ))}
        </View>
      )}
      <HoldToTalk
        disabled={voting}
        onTranscript={(text) => setReason((current) => (current ? `${current} ${text}` : text).slice(0, 500))}
      />
      <TextInput
        accessibilityLabel="Why this one? Optional"
        value={reason}
        onChangeText={setReason}
        placeholder="Why? Talk or type (optional)"
        placeholderTextColor={colors.muted}
        multiline
        maxLength={500}
        editable={!voting}
        style={styles.input}
      />
      {error ? <Body style={[styles.center, { color: colors.danger }]}>{error}</Body> : null}
      <NeonButton
        accent={choice ? sideColor[choice] : colors.muted}
        busy={voting}
        disabled={!choice}
        label={choice ? `Lock in ${choice.toUpperCase()}` : 'Pick a winner'}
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
      />
      <Text style={styles.reward}>
        Reward {formatUsdc(quest.reward)} USDC for taking part, whichever you pick.
      </Text>
      {error ? <NeonButton accent={colors.muted} kind="ghost" label="Load another duel" onPress={onSkip} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { ...StyleSheet.absoluteFill, backgroundColor: '#29251ef7', borderTopWidth: 6, zIndex: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingBottom: 10 },
  tagline: { color: colors.muted, fontSize: 13 },
  close: { width: 42, height: 42, borderRadius: 4, borderWidth: 3, borderColor: colors.ink, backgroundColor: colors.panelRaised, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: colors.text, fontSize: 18 },
  content: { padding: 18, paddingTop: 6, gap: 14, flexGrow: 1 },
  cards: { flexDirection: 'row', gap: 12 },
  center: { textAlign: 'center' },
  heading: { fontSize: 32, lineHeight: 42, ...stamp(4) },
  input: {
    minHeight: 52,
    borderWidth: 3,
    borderColor: colors.line,
    borderRadius: 4,
    backgroundColor: '#17110b66',
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  reward: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, textAlign: 'center' },
})
