// The player's on-chain record: reward receipts, read by the server from Solana devnet.
import { useEffect, useState } from 'react'
import { Linking, StyleSheet, Text } from 'react-native'
import { Body, NeonButton } from '@/src/ui/components'
import { colors, fonts } from '@/src/ui/theme'

interface Passport {
  rank: string
  judgments: number
  earned: string
  seeker: boolean
}

export function PassportDetails({ serverUrl, wallet }: { serverUrl: string; wallet: string }) {
  const [state, setState] = useState<{ key: string; passport?: Passport; failed?: boolean } | null>(null)
  const key = `${serverUrl}/api/passport/${wallet}`

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    fetch(key, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status))
        setState({ key, passport: (await response.json()) as Passport })
      })
      .catch(() => setState({ key, failed: true }))
      .finally(() => clearTimeout(timer))
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key])

  // An answer for another wallet or server is not shown.
  const current = state?.key === key ? state : null
  if (!current) return <Body style={styles.small}>Reading your receipts…</Body>
  if (!current.passport) return <Body style={styles.small}>The passport is unavailable right now.</Body>
  const { rank, judgments, earned, seeker } = current.passport

  return (
    <>
      <Text style={styles.rank}>{rank.toUpperCase()}</Text>
      <Body style={styles.small}>
        {judgments} paid {judgments === 1 ? 'judgment' : 'judgments'} · {(Number(earned) / 1_000_000).toFixed(2)} USDC
        {seeker ? ' · Seeker holder' : ''}
      </Body>
      <NeonButton
        accent={colors.muted}
        kind="ghost"
        label="Open judge passport ↗"
        onPress={() => Linking.openURL(`${serverUrl}/judge/${wallet}`).catch(console.warn)}
      />
    </>
  )
}

const styles = StyleSheet.create({
  rank: { color: colors.gold, fontFamily: fonts.heading, fontSize: 24, letterSpacing: 2 },
  small: { color: colors.muted, fontSize: 13 },
})
