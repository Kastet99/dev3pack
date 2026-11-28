// Hold to talk: record while pressed, send for transcription, delete the file.
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio'
import { File } from 'expo-file-system'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useSound } from '@/src/audio/sound'
import { useAppState } from '@/src/state/app-state'
import { Body, NeonButton } from '@/src/ui/components'
import { colors, fonts } from '@/src/ui/theme'

// The server accepts 15 s; stop just short of it.
const MAX_MS = 14_500
const MIN_MS = 600
const OPTIONS = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000 }

type Phase = 'idle' | 'recording' | 'transcribing'

export function HoldToTalk({ onTranscript, disabled }: { onTranscript: (text: string) => void; disabled?: boolean }) {
  const { api, preferences, update } = useAppState()
  const sound = useSound()
  const recorder = useAudioRecorder(OPTIONS)
  const [phase, setPhase] = useState<Phase>('idle')
  const [hint, setHint] = useState('')
  const [asking, setAsking] = useState(false)
  const holding = useRef(false)
  const startedAt = useRef(0)
  const limit = useRef<ReturnType<typeof setTimeout>>(undefined)
  const mounted = useRef(true)

  const pulse = useSharedValue(0)
  const halo = useAnimatedStyle(() => ({ opacity: 1 - pulse.value, transform: [{ scale: 1 + pulse.value * 0.35 }] }))

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      holding.current = false
      clearTimeout(limit.current)
      sound.hush(false)
    }
  }, [sound])

  async function start() {
    if (phase !== 'idle' || disabled) return
    if (!preferences.voiceConsent) {
      setAsking(true)
      return
    }
    holding.current = true
    setHint('')
    try {
      const permission = await requestRecordingPermissionsAsync()
      if (!permission.granted) {
        setHint('Microphone access is off. Allow it in Android settings, or type your reason.')
        return
      }
      // The permission dialog swallows the touch: ask the player to hold again.
      if (!holding.current) {
        setHint('Ready. Hold the button and talk.')
        return
      }
      sound.hush(true)
      await setAudioModeAsync({ allowsRecording: true })
      await recorder.prepareToRecordAsync()
      if (!holding.current || !mounted.current) {
        // Release the prepared recorder, or the next hold cannot start.
        await recorder.stop().catch(() => {})
        sound.hush(false)
        setHint('Hold the button while you talk.')
        return
      }
      recorder.record()
      startedAt.current = Date.now()
      setPhase('recording')
      pulse.value = 0
      pulse.value = withRepeat(withTiming(1, { duration: 900 }), -1)
      limit.current = setTimeout(() => void stop(), MAX_MS)
    } catch (error) {
      console.warn('[voice]', error)
      sound.hush(false)
      setHint('Could not start recording. Type your reason instead.')
    }
  }

  async function stop() {
    holding.current = false
    if (!startedAt.current) return
    const duration = Date.now() - startedAt.current
    startedAt.current = 0
    clearTimeout(limit.current)
    cancelAnimation(pulse)
    setPhase('transcribing')
    let file: File | null = null
    try {
      await recorder.stop()
      file = recorder.uri ? new File(recorder.uri) : null
      await setAudioModeAsync({ allowsRecording: false })
      sound.hush(false)
      if (duration < MIN_MS) {
        setHint('Too short. Hold the button while you talk.')
        return
      }
      if (!file) throw new Error('Nothing was recorded.')
      const text = await api.transcribe(file as unknown as Blob)
      if (!mounted.current) return
      if (text) onTranscript(text)
      else setHint('We heard nothing. Try again, or type.')
    } catch (error) {
      sound.hush(false)
      if (mounted.current) setHint(error instanceof Error ? error.message : 'Transcription failed. Type instead.')
    } finally {
      // The audio never stays on the phone.
      try {
        file?.delete()
      } catch (error) {
        console.warn('[voice] could not delete recording', error)
      }
      if (mounted.current) setPhase('idle')
    }
  }

  if (asking) {
    return (
      <View style={styles.consent}>
        <Text style={styles.consentTitle}>RECORD A HOT TAKE?</Text>
        <Body>
          While you hold the button we record up to 15 seconds. The audio goes to our server, ElevenLabs turns it into
          text, and the recording is deleted. We keep only the text with your vote.
        </Body>
        <NeonButton
          accent={colors.cyan}
          label="I agree"
          onPress={() => {
            update({ voiceConsent: true })
            setAsking(false)
            setHint('Hold the button and talk.')
          }}
        />
        <NeonButton accent={colors.muted} kind="ghost" label="No thanks" onPress={() => setAsking(false)} />
      </View>
    )
  }

  const recording = phase === 'recording'
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hold to record your reason"
        disabled={disabled || phase === 'transcribing'}
        // Keep the press alive if the finger drifts while talking.
        pressRetentionOffset={{ top: 160, bottom: 160, left: 160, right: 160 }}
        delayLongPress={MAX_MS + 2000}
        onPressIn={() => void start()}
        onPressOut={() => void stop()}
        style={[styles.mic, recording && styles.micLive, disabled && { opacity: 0.4 }]}
      >
        {recording ? <Animated.View style={[styles.halo, halo]} /> : null}
        {phase === 'transcribing' ? <ActivityIndicator color={colors.cyan} /> : null}
        <Text style={[styles.micText, recording && { color: colors.bg }]}>
          {recording ? '● LISTENING, RELEASE TO SEND' : phase === 'transcribing' ? 'TRANSCRIBING' : '🎙  HOLD TO TALK'}
        </Text>
      </Pressable>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  mic: {
    minHeight: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: colors.cyan,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  micLive: { backgroundColor: colors.cyan },
  halo: { ...StyleSheet.absoluteFill, borderRadius: 25, borderWidth: 3, borderColor: colors.cyan },
  micText: { color: colors.cyan, fontFamily: fonts.heading, fontSize: 12, letterSpacing: 1 },
  hint: { color: colors.muted, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' },
  consent: { gap: 10, borderWidth: 1, borderColor: colors.cyan, borderRadius: 18, padding: 16 },
  consentTitle: { color: colors.cyan, fontFamily: fonts.heading, fontSize: 14 },
})
