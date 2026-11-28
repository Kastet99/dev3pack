import { useCallback, useEffect, useState } from 'react'
import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { API_URL } from '@/src/config'
import { useAppState } from '@/src/state/app-state'
import { Body, NeonButton, Notice, Title } from '@/src/ui/components'
import { colors } from '@/src/ui/theme'
import { PitchVideo } from './pitch-video'

type Pitch = { id: number; name: string; description: string; videoId: string; projectUrl: string }

export function PartnerSim() {
  const { serverUrl } = useAppState()
  const [pitches, setPitches] = useState<Pitch[]>([])
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [decision, setDecision] = useState<'invest' | 'pass' | null>(null)
  const [counts, setCounts] = useState({ invest: 0, pass: 0 })
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(`${serverUrl || API_URL}/api/colosseum/pitches`, { signal: controller.signal })
      if (!response.ok) throw new Error('Could not load World’s Fair pitches.')
      const data = await response.json() as { pitches: Pitch[] }
      if (!data.pitches?.length) throw new Error('No playable pitches right now. Try again.')
      setPitches(data.pitches)
      setIndex(0)
      setDecision(null)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load pitches.') }
    finally { clearTimeout(timer); setLoading(false) }
  }, [serverUrl])
  useEffect(() => {
    // Load again when the configured server changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])
  const pitch = pitches[index]
  const pick = (choice: 'invest' | 'pass') => {
    if (decision) return
    setDecision(choice)
    setCounts((current) => ({ ...current, [choice]: current[choice] + 1 }))
  }
  return <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
    <Title>Partner Simulator</Title>
    <Body>Watch a Crypto World’s Fair pitch. Would you invest?</Body>
    <Body>Practice · no reward · {counts.invest} invested · {counts.pass} passed</Body>
    {loading ? <Body>Loading pitches…</Body> : error ? <Notice accent={colors.danger} title="Signal lost" message={error} actions={[{ label: 'Try again', onPress: () => { void load() } }]} /> : pitch ? <View style={{ gap: 12 }}>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: 'bold' }}>{pitch.name}</Text>
      <PitchVideo key={pitch.id} videoId={pitch.videoId} />
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(`https://www.youtube.com/watch?v=${pitch.videoId}`) }}><Body>Open video on YouTube ↗</Body></Pressable>
      <Body>{pitch.description}</Body>
      {!decision ? <View style={{ flexDirection: 'row', gap: 12 }}>
        <NeonButton label="Invest" accent={colors.teal} onPress={() => pick('invest')} />
        <NeonButton label="Pass" accent={colors.gold} onPress={() => pick('pass')} />
      </View> : <View style={{ gap: 10 }}>
        <Body>{decision === 'invest' ? 'You chose to invest.' : 'You passed on this pitch.'} This is your judgment; there is no correct answer.</Body>
        <NeonButton label={index + 1 < pitches.length ? 'Next pitch' : 'Load more pitches'} accent={colors.gold} onPress={() => { if (index + 1 < pitches.length) { setIndex(index + 1); setDecision(null) } else void load() }} />
      </View>}
      <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(pitch.projectUrl) }}><Body>View project on Colosseum ↗</Body></Pressable>
    </View> : null}
  </ScrollView>
}
