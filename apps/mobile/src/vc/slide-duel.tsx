import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useState } from 'react'
import { Image, Linking, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { useAppState } from '@/src/state/app-state'
import { Body, NeonButton, Notice, Title } from '@/src/ui/components'
import { colors } from '@/src/ui/theme'

type Category = 'team' | 'gtm' | 'product' | 'traction'
type Slide = { id: string; name: string; imageUrl: string; sourceUrl: string }
type Ranking = Slide & { wins: number; total: number; percentile: number | null }
const categories: Category[] = ['team', 'gtm', 'product', 'traction']
const voterKey = 'fa:slide-voter-id'
async function voterId() {
  const existing = await AsyncStorage.getItem(voterKey)
  if (existing) return existing
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  await AsyncStorage.setItem(voterKey, id)
  return id
}
export function SlideDuel() {
  const { serverUrl, api } = useAppState()
  const { width, height } = useWindowDimensions()
  const compact = width > height && height < 500
  const [category, setCategory] = useState<Category>('team')
  const [duel, setDuel] = useState<{ a: Slide; b: Slide } | null>(null)
  const [ranking, setRanking] = useState<Ranking[]>([])
  const [view, setView] = useState<'duel' | 'ranking'>('duel')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const [voted, setVoted] = useState(false)
  const [busy, setBusy] = useState(false)
  const base = serverUrl
  const load = useCallback(async () => {
    setLoading(true); setError(''); setVoted(false); setReason('')
    if (!base) { setLoading(false); return }
    try {
      const voter = await voterId()
      const [duelResponse, rankingResponse] = await Promise.all([
        fetch(`${base}/api/slides/duel?${new URLSearchParams({ voter, category })}`),
        fetch(`${base}/api/slides/ranking?${new URLSearchParams({ category })}`),
      ])
      if (!duelResponse.ok || !rankingResponse.ok) throw new Error('Could not load slide duels.')
      setDuel((await duelResponse.json()).duel)
      setRanking((await rankingResponse.json()).ranking)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load slide duels.') }
    finally { setLoading(false) }
  }, [base, category])
  useEffect(() => {
    // Fetch whenever the selected category changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])
  const vote = async (winner: string) => {
    if (!duel || busy) return
    setBusy(true); setError('')
    try {
      const response = await fetch(`${base}/api/slides/vote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ voter: await voterId(), a: duel.a.id, b: duel.b.id, winner, reason }) })
      if (!response.ok) { const data = await response.json(); throw new Error(data.error || 'Vote failed.') }
      setVoted(true)
    } catch (e) { setError(e instanceof Error ? e.message : 'Vote failed.') }
    finally { setBusy(false) }
  }
  if (api.mode === 'demo') return <View style={{ padding: 18 }}><Notice accent={colors.gold} title="Slide duels need live mode" message="Switch to live mode in settings to compare community slides." /></View>
  return <ScrollView contentContainerStyle={{ padding: compact ? 10 : 18, gap: compact ? 6 : 12, paddingBottom: 40 }}>
    {!compact ? <><Title>Slide duels</Title><Body>Compare the same part of two pitches. Which is more convincing?</Body></> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {categories.map((item) => <NeonButton key={item} label={item.toUpperCase()} accent={item === category ? colors.gold : colors.muted} onPress={() => setCategory(item)} />)}
      <NeonButton label="Compare" accent={view === 'duel' ? colors.teal : colors.muted} onPress={() => setView('duel')} />
      <NeonButton label="Ranking" accent={view === 'ranking' ? colors.teal : colors.muted} onPress={() => { setView('ranking'); void load() }} />
    </View>
    {loading ? <Body>Loading slides…</Body> : error ? <Notice accent={colors.danger} title="Could not load" message={error} actions={[{ label: 'Retry', onPress: () => { void load() } }]} /> : view === 'ranking' ? (
      ranking.length ? ranking.map((entry, i) => <View key={entry.id} style={{ padding: 12, borderWidth: 1, borderColor: colors.line, gap: 4 }}><Body>{i + 1}. {entry.name} · {entry.wins}/{entry.total} votes won</Body><Body>{entry.percentile === null ? 'Not enough comparisons for a percentile' : `Above ${entry.percentile}% of eligible ${category.toUpperCase()} slides`}</Body></View>) : <Body>No approved slides yet.</Body>
    ) : !duel ? <Body>No more approved slide pairs in this category yet.</Body> : <>
      <View style={{ flexDirection: width >= 720 ? 'row' : 'column', gap: 12 }}>
        {([duel.a, duel.b] as const).map((slide) => <View key={slide.id} style={{ flex: 1, minWidth: 0, gap: 8 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: 'bold' }}>{slide.name}</Text>
          <Image source={{ uri: slide.imageUrl }} style={[{ width: '100%', backgroundColor: '#181818' }, compact ? { height: Math.max(80, height - 310) } : { aspectRatio: 16 / 9 }]} resizeMode="contain" />
          <NeonButton label={`Choose ${slide.name}`} accent={colors.gold} disabled={busy || voted} onPress={() => { void vote(slide.id) }} />
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(slide.sourceUrl) }}><Body>View project ↗</Body></Pressable>
        </View>)}
      </View>
      <TextInput value={reason} onChangeText={setReason} maxLength={500} placeholder="Why? (optional, add before voting)" placeholderTextColor={colors.muted} style={{ color: colors.text, borderColor: colors.line, borderWidth: 1, padding: 10 }} />
      {voted ? <><Body>Vote saved. Thanks for the feedback.</Body><NeonButton label="Next pair" accent={colors.teal} onPress={() => { void load() }} /></> : null}
    </>}
  </ScrollView>
}
