import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio'
import * as Speech from 'expo-speech'
import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useRef } from 'react'
import { AppState } from 'react-native'
import { ANNOUNCER, VoiceLine } from './announcer'
import { VOICE_FILES } from './voice-manifest'

const EFFECTS = {
  tap: require('@/assets/audio/tap.wav'),
  step: require('@/assets/audio/step.wav'),
  door: require('@/assets/audio/door.wav'),
  locked: require('@/assets/audio/locked.wav'),
  vote: require('@/assets/audio/vote.wav'),
  coins: require('@/assets/audio/coins.wav'),
  error: require('@/assets/audio/error.wav'),
  bounty: require('@/assets/audio/bounty.wav'),
  slam: require('@/assets/audio/slam.wav'),
  whoosh: require('@/assets/audio/whoosh.wav'),
  sting: require('@/assets/audio/sting.wav'),
} as const

export type Effect = keyof typeof EFFECTS

const MUSIC = require('@/assets/audio/music.wav')
const MUSIC_VOLUME = 0.32
const DUCKED_VOLUME = 0.1

export interface Sound {
  play(effect: Effect): void
  announce(line: VoiceLine): void
  /** Silence everything while the microphone is open. */
  hush(hushed: boolean): void
}

const SoundContext = createContext<Sound>({ play() {}, announce() {}, hush() {} })

export const useSound = () => useContext(SoundContext)

// Audio is decoration: a player that fails to load must never break the game.
const attempt = (action: () => void) => {
  try {
    action()
  } catch (error) {
    console.warn('[sound]', error)
  }
}

export function SoundProvider({ muted, children }: PropsWithChildren<{ muted: boolean }>) {
  const players = useRef(new Map<string, AudioPlayer>())
  const music = useRef<AudioPlayer | null>(null)
  const state = useRef({ muted, hushed: false, duck: undefined as ReturnType<typeof setTimeout> | undefined })

  const sound = useMemo<Sound>(() => {
    function player(key: string, source: number): AudioPlayer {
      let existing = players.current.get(key)
      if (!existing) {
        existing = createAudioPlayer(source)
        players.current.set(key, existing)
      }
      return existing
    }
    function start(key: string, source: number, volume: number) {
      attempt(() => {
        const p = player(key, source)
        p.volume = volume
        void p.seekTo(0)
        p.play()
      })
    }
    const silent = () => state.current.muted || state.current.hushed

    function duckFor(ms: number) {
      attempt(() => {
        if (music.current) music.current.volume = DUCKED_VOLUME
        clearTimeout(state.current.duck)
        state.current.duck = setTimeout(() => {
          attempt(() => {
            if (music.current) music.current.volume = MUSIC_VOLUME
          })
        }, ms)
      })
    }

    return {
      play(effect) {
        if (silent()) return
        start(effect, EFFECTS[effect], effect === 'step' ? 0.35 : 0.8)
      },
      announce(line) {
        if (silent()) return
        duckFor(3200)
        const file = VOICE_FILES[line]
        if (file) {
          start(`voice:${line}`, file, 1)
        } else {
          // No recorded announcer yet: the device speech engine stands in.
          attempt(() => {
            void Speech.stop()
            Speech.speak(ANNOUNCER[line], { language: 'en-US', rate: 1.04, pitch: 0.82 })
          })
        }
      },
      hush(hushed) {
        state.current.hushed = hushed
        attempt(() => {
          if (hushed) {
            void Speech.stop()
            players.current.forEach((p) => p.pause())
            music.current?.pause()
          } else if (!state.current.muted) {
            music.current?.play()
          }
        })
      },
    }
  }, [])

  useEffect(() => {
    const cache = players.current
    setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false }).catch(console.warn)
    attempt(() => {
      const loop = createAudioPlayer(MUSIC)
      loop.loop = true
      loop.volume = MUSIC_VOLUME
      music.current = loop
    })
    const subscription = AppState.addEventListener('change', (next) => {
      attempt(() => {
        if (next !== 'active') music.current?.pause()
        else if (!state.current.muted && !state.current.hushed) music.current?.play()
      })
    })
    return () => {
      subscription.remove()
      attempt(() => {
        music.current?.remove()
        music.current = null
        cache.forEach((p) => p.remove())
        cache.clear()
      })
    }
  }, [])

  useEffect(() => {
    state.current.muted = muted
    attempt(() => {
      if (muted) {
        void Speech.stop()
        players.current.forEach((p) => p.pause())
        music.current?.pause()
      } else if (AppState.currentState === 'active') {
        music.current?.play()
      }
    })
  }, [muted])

  return <SoundContext.Provider value={sound}>{children}</SoundContext.Provider>
}
