// Collecting a reward: build, one wallet signature, submit, coins.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, Linking, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated'
import { useSound } from '@/src/audio/sound'
import { useAppState } from '@/src/state/app-state'
import { Ballot, dropBallot, saveBallot } from '@/src/state/ballots'
import { Body, Chip, NeonButton, Title } from '@/src/ui/components'
import { addEarnings } from '@/src/state/earnings'
import { colors, fonts, formatUsdc, slab, stamp } from '@/src/ui/theme'
import { useWallet } from '@/src/wallet/use-wallet'
import { CoinBurst } from './coin-burst'
import { ClaimOutcome, ClaimStage, runClaim } from './run-claim'

const STAGES: Record<ClaimStage, { title: string; detail: string }> = {
  building: { title: 'Preparing your reward', detail: 'The server builds and co-signs the transaction.' },
  signing: { title: 'Approve in your wallet', detail: 'One signature. You pay no network fee.' },
  submitting: { title: 'Sending to devnet', detail: 'Waiting for confirmation.' },
}

export function ClaimOverlay({ ballot, owner, onClose }: { ballot: Ballot; owner: string; onClose: (paid: boolean) => void }) {
  const { api } = useAppState()
  const { signClaim, signTestMessage } = useWallet()
  const sound = useSound()
  const [stage, setStage] = useState<ClaimStage>('building')
  const [outcome, setOutcome] = useState<ClaimOutcome | null>(null)
  const signedTx = useRef(ballot.signedTx)
  const running = useRef(false)

  const claim = useCallback(async () => {
    if (running.current) return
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
      // Only money that really moved goes on the counter.
      if (!result.practice) await addEarnings(owner, ballot.reward)
      sound.play('coins')
      if (!result.practice) sound.announce('paid')
    } else {
      sound.play('error')
    }
    running.current = false
    setOutcome(result)
  }, [api, ballot, owner, signClaim, signTestMessage, sound])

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
            <Title style={styles.center}>{api.mode === 'demo' ? 'Recording practice result' : STAGES[stage].title}</Title>
            {api.mode !== 'demo' ? <Body style={styles.center}>{STAGES[stage].detail}</Body> : null}
          </>
        ) : outcome.status === 'paid' ? (
          <>
            {outcome.practice ? <Chip color={colors.gold} label={api.mode === 'demo' ? 'DEMO · NOTHING PAID' : 'MOCK CHAIN · NOTHING PAID'} style={{ alignSelf: 'center' }} /> : null}
            <Animated.View entering={ZoomIn.springify().damping(8)} style={styles.payday}>
              <Text style={styles.paydayTitle} adjustsFontSizeToFit numberOfLines={1}>
                {outcome.practice ? 'PRACTICE RUN' : 'PAYDAY!'}
              </Text>
              <Text style={styles.amount}>+ ${reward}</Text>
              <Text style={styles.unit}>{outcome.practice ? 'WOULD HAVE BEEN DEVNET USDC' : 'DEVNET USDC IN YOUR WALLET'}</Text>
            </Animated.View>
            {outcome.explorerUrl ? (
              <NeonButton
                accent={colors.teal}
                label="View on Solana Explorer ↗"
                onPress={() => Linking.openURL(outcome.explorerUrl).catch(console.warn)}
              />
            ) : null}
            <NeonButton accent={colors.gold} label="Continue" onPress={() => onClose(true)} />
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
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: '#100e1be8', justifyContent: 'center', padding: 22, zIndex: 40 },
  card: {
    gap: 14,
    alignItems: 'stretch',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 14,
    padding: 22,
    ...slab(8),
  },
  center: { textAlign: 'center' },
  payday: { alignItems: 'center', marginHorizontal: -22, paddingVertical: 10, backgroundColor: colors.ink },
  paydayTitle: { color: colors.gold, fontFamily: fonts.display, fontSize: 68, lineHeight: 86, textAlign: 'center', paddingHorizontal: 12, ...stamp(5) },
  amount: { color: colors.money, fontFamily: fonts.display, fontSize: 52, lineHeight: 66, textAlign: 'center' },
  unit: { color: colors.text, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 2.5, textAlign: 'center' },
})
