// The one screen: the city, with buildings, alerts and panels layered on top.
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import type { Api } from './api/types'
import { useSound } from './audio/sound'
import { BountyAlert } from './bounty/bounty-alert'
import { useBounties } from './bounty/use-bounties'
import { CityHandle, CityView } from './city/city-view'
import { BuildingId, OPEN_BUILDINGS } from './contracts/api'
import { BuildingPanel } from './duel/building-panel'
import { useAppState } from './state/app-state'
import { Hud } from './ui/hud'
import { SettingsSheet } from './ui/settings-sheet'
import { buildingTheme, colors } from './ui/theme'
import { useWallet } from './wallet/use-wallet'

const INTRO_MS = 3600
const DOOR_MS = 520

interface Visit {
  building: BuildingId
  questId?: string
}

type Banner = { title: string; detail: string; color: string }

export function Game() {
  const sound = useSound()
  const { api } = useAppState()
  const { address } = useWallet()
  const city = useRef<CityHandle>(null)
  const [inside, setInside] = useState<Visit | null>(null)
  const [focus, setFocus] = useState<BuildingId | null>(null)
  const [settings, setSettings] = useState(false)
  const [intro, setIntro] = useState(true)
  const [banner, setBanner] = useState<Banner | null>(null)
  // Remembers which server answered, so switching servers clears the label by itself.
  const [mockServer, setMockServer] = useState<Api | null>(null)
  const { news, dismiss } = useBounties(address)
  const timers = useRef<{ banner?: ReturnType<typeof setTimeout>; door?: ReturnType<typeof setTimeout>; intro?: ReturnType<typeof setTimeout> }>({})

  useEffect(() => {
    if (api.mode !== 'live') return
    let current = true
    api
      .chainMode()
      .then((mode) => current && mode === 'mock' && setMockServer(api))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [api])

  useEffect(() => {
    const pending = timers.current
    return () => {
      clearTimeout(pending.banner)
      clearTimeout(pending.door)
      clearTimeout(pending.intro)
    }
  }, [])

  const flash = useCallback((next: Banner | null, ms = 2200) => {
    clearTimeout(timers.current.banner)
    setBanner(next)
    if (next) timers.current.banner = setTimeout(() => setBanner(null), ms)
  }, [])

  const onReady = useCallback(() => {
    sound.play('whoosh')
    sound.announce('welcome')
    timers.current.intro = setTimeout(() => setIntro(false), INTRO_MS)
  }, [sound])

  const onArrive = useCallback(
    (building: BuildingId) => {
      if (!OPEN_BUILDINGS.includes(building)) {
        sound.play('locked')
        sound.announce('locked')
        flash({ title: `🔒 ${buildingTheme[building].name.toUpperCase()}`, detail: buildingTheme[building].tagline, color: colors.muted })
        return
      }
      sound.play('door')
      sound.announce(building as 'design_studio' | 'byte_studio' | 'vc_arena')
      setFocus(building)
      clearTimeout(timers.current.door)
      timers.current.door = setTimeout(() => setInside({ building }), DOOR_MS)
    },
    [flash, sound],
  )

  const leave = useCallback(() => {
    setInside(null)
    setFocus(null)
  }, [])

  const tour = useCallback(() => {
    setSettings(false)
    // Let the sheet leave before the camera moves.
    setTimeout(() => {
      city.current?.tour((building) => {
        if (!building) return flash(null)
        const open = OPEN_BUILDINGS.includes(building)
        flash(
          {
            title: buildingTheme[building].name.toUpperCase(),
            detail: open ? 'OPEN' : '🔒 LOCKED',
            color: open ? buildingTheme[building].accent : colors.muted,
          },
          2400,
        )
      })
    }, 450)
  }, [flash])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (settings) {
        setSettings(false)
        return true
      }
      if (inside) {
        leave()
        return true
      }
      return false
    })
    return () => subscription.remove()
  }, [inside, leave, settings])

  const judgeBounty = () => {
    if (!news) return
    dismiss()
    setSettings(false)
    setFocus(news.building)
    // Byte is calling: skip the walk.
    setInside({ building: news.building, questId: news.bounty.questId })
  }

  return (
    <View style={styles.screen}>
      <CityView ref={city} paused={!!inside || settings} focus={focus} onArrive={onArrive} onReady={onReady} />
      {inside || settings ? null : (
        <Hud
          wallet={address}
          intro={intro}
          banner={banner}
          mockChain={mockServer === api}
          onSettings={() => setSettings(true)}
          onTravel={(building) => city.current?.visit(building)}
        />
      )}
      {inside ? (
        <BuildingPanel
          key={`${inside.building}:${inside.questId ?? ''}`}
          building={inside.building}
          questId={inside.questId}
          wallet={address}
          onClose={leave}
        />
      ) : null}
      {settings ? <SettingsSheet onClose={() => setSettings(false)} onTour={tour} /> : null}
      {news ? <BountyAlert news={news} onJudge={judgeBounty} onDismiss={dismiss} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } })
