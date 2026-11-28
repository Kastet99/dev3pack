// Collecting a reward: build, one wallet signature, submit, coins.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, Linking, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated'
import { useSound } from '@/src/audio/sound'
import { useAppState } from '@/src/state/app-state'
import { Ballot, dropBallot, saveBallot } from '@/src/state/ballots'
import { Body, Chip, NeonButton, Title } from '@/src/ui/components'
import { colors, fonts, formatUsdc } from '@/src/ui/theme'
import { useWallet } from '@/src/wallet/use-wallet'
import { CoinBurst } from './coin-burst'
import { ClaimOutcome, ClaimStage, runClaim } from './run-claim'

const STAGES: Record<ClaimStage, { title: string; detail: string }> = {
  building: { title: 'Preparing your reward', detail: 'The server builds and co-signs the transaction.' },
  signing: { title: 'Approve in your wallet', detail: 'One signature. You pay no network fee.' },
  submitting: { title: 'Sending to devnet', detail: 'Waiting for confirmation.' },
}

export function ClaimOverlay({ ballot, onClose }: { ballot: Ballot; onClose: (paid: boolean) => void }) {
  const { api } = useAppState()
  const { address, signClaim, signTestMessage } = useWallet()
  const sound = useSound()
  const [stage, setStage] = useState<ClaimStage>('building')
  const [outcome, setOutcome] = useState<ClaimOutcome | null>(null)
  const signedTx = useRef(ballot.signedTx)
  const running = useRef(false)
  const wallet = useRef(address)

  const claim = useCallback(async () => {
    const owner = wallet.current
    if (running.current || !owner) return
    running.current = true
    setOutcome(null)
    let result: ClaimOutcome
    try {
      result = await runClaim(
        {
          api,
          chainMode: await api.chainMode(),
          sign: signClaim,
          practiceSign: signTestMessage,
          onStage: setStage,
        },
        ballot.voteId,
        signedTx.current,
      )
    } catch (error) {
      result = {
        status: 'failed',
        title: 'Could not start the claim',
        message: error instanceof Error ? error.message : 'Something went wrong.',
        retry: 'rebuild',
      }
    }
    signedTx.current = result.status === 'failed' ? result.signedTx : undefined
    if (result.status === 'paid' || (result.status === 'failed' && result.title === 'Already claimed')) {
      await dropBallot(owner, ballot.voteId)
    } else {
      await saveBallot(owner, { ...ballot, signedTx: signedTx.current })
    }
    if (result.status === 'paid') {
      sound.play('coins')
      sound.announce('paid')
    } else {
      sound.play('error')
    }
    running.current = false
    setOutcome(result)
  }, [api, ballot, signClaim, signTestMessage, sound])

  // Start once. The wallet hooks get new identities after each authorization,
  // which must not start a second claim.
  const start = useRef(claim)
  useEffect(() => {
    void start.current()
  }, [])

  // Paid or paid before: there is nothing left to collect for this vote.
  const settled = outcome?.status === 'paid' || (outcome?.status === 'failed' && outcome.title === 'Already claimed')

  // Back must not abandon a claim that is in flight.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (outcome) onClose(settled)
      return true
    })
    return () => subscription.remove()
  }, [onClose, outcome, settled])

  const reward = formatUsdc(ballot.reward)

  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.scrim}>
      {outcome?.status === 'paid' ? <CoinBurst /> : null}
      <View style={styles.card}>
        {!outcome ? (
          <>
            <ActivityIndicator size="large" color={colors.gold} />
            <Title style={styles.center}>{STAGES[stage].title}</Title>
            <Body style={styles.center}>{STAGES[stage].detail}</Body>
          </>
        ) : outcome.status === 'paid' ? (
          <>
            {outcome.practice ? <Chip color={colors.gold} label={api.mode === 'demo' ? 'DEMO · NOTHING PAID' : 'MOCK CHAIN · NOTHING PAID'} /> : null}
            <Animated.Text entering={ZoomIn.springify().damping(9)} style={styles.amount}>
              +{reward}
            </Animated.Text>
            <Text style={styles.unit}>{outcome.practice ? 'PRACTICE USDC' : 'DEVNET USDC'}</Text>
            <Title style={styles.center}>{outcome.practice ? 'Practice run complete' : 'Paid!'}</Title>
            {outcome.explorerUrl ? (
              <NeonButton
                accent={colors.cyan}
                kind="ghost"
                label="View on Solana Explorer ↗"
                onPress={() => Linking.openURL(outcome.explorerUrl).catch(console.warn)}
              />
            ) : null}
            <NeonButton accent={colors.gold} label="Nice" onPress={() => onClose(true)} />
          </>
        ) : (
          <>
            <Title style={[styles.center, { color: colors.danger }]}>{outcome.title}</Title>
            <Body style={styles.center}>{outcome.message}</Body>
            {outcome.retry !== 'none' ? (
              <NeonButton
                accent={colors.gold}
                label={outcome.retry === 'resubmit' ? 'Send again' : 'Sign again'}
                onPress={() => void claim()}
              />
            ) : null}
            <NeonButton accent={colors.muted} kind="ghost" label="Close" onPress={() => onClose(settled)} />
          </>
        )}
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: '#05030fe8', justifyContent: 'center', padding: 24, zIndex: 40 },
  card: {
    gap: 14,
    alignItems: 'stretch',
    backgroundColor: colors.panel,
    borderWidth: 2,
    borderColor: colors.gold,
    borderRadius: 26,
    padding: 24,
    boxShadow: `0px 0px 40px ${colors.gold}66`,
  },
  center: { textAlign: 'center' },
  amount: {
    color: colors.gold,
    fontFamily: fonts.display,
    fontSize: 56,
    textAlign: 'center',
    textShadowColor: colors.gold,
    textShadowRadius: 24,
  },
  unit: { color: colors.muted, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 3, textAlign: 'center' },
})
