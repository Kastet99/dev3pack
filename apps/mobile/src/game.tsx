// The one screen: the city, with buildings, alerts and panels layered on top.
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Api, ChainMode } from './api/types'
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

const DOOR_MS = 520

interface Visit {
  building: BuildingId
  questId?: string
}

type Banner = { title: string; detail: string; color: string }

export function Game() {
  const sound = useSound()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const landscape = width > height
  const { api } = useAppState()
  const { address } = useWallet()
  const city = useRef<CityHandle>(null)
  const [inside, setInside] = useState<Visit | null>(null)
  const [focus, setFocus] = useState<BuildingId | null>(null)
  const [settings, setSettings] = useState(false)
  const [intro, setIntro] = useState(true)
  const [dockHeight, setDockHeight] = useState(132)
  const [destination, setDestination] = useState<BuildingId | null>(null)
  const [banner, setBanner] = useState<Banner | null>(null)
  // Tagged with the server that answered, so switching servers resets the label by itself.
  const [health, setHealth] = useState<{ api: Api; chain: ChainMode | 'offline' } | null>(null)
  const { news, dismiss } = useBounties(address)
  const timers = useRef<{ banner?: ReturnType<typeof setTimeout>; door?: ReturnType<typeof setTimeout>; tour?: ReturnType<typeof setTimeout> }>({})

  useEffect(() => {
    if (api.mode !== 'live') return
    let current = true
    let retry: ReturnType<typeof setTimeout>
    // Never claim devnet before the server says so; keep asking while it is unreachable.
    const ask = () =>
      api
        .chainMode()
        .then((chain) => current && setHealth({ api, chain }))
        .catch(() => {
          if (!current) return
          setHealth({ api, chain: 'offline' })
          retry = setTimeout(ask, 5_000)
        })
    void ask()
    return () => {
      current = false
      clearTimeout(retry)
    }
  }, [api])

  useEffect(() => {
    const pending = timers.current
    return () => {
      clearTimeout(pending.banner)
      clearTimeout(pending.door)
      clearTimeout(pending.tour)
    }
  }, [])

  const flash = useCallback((next: Banner | null, ms = 2200) => {
    clearTimeout(timers.current.banner)
    setBanner(next)
    if (next) timers.current.banner = setTimeout(() => setBanner(null), ms)
  }, [])

  const start = () => {
    setIntro(false)
    sound.play('whoosh')
    sound.announce('welcome')
  }

  const cancelRoute = useCallback(() => {
    city.current?.cancel()
    clearTimeout(timers.current.door)
    clearTimeout(timers.current.tour)
    setFocus(null)
  }, [])

  const onArrive = useCallback(
    (building: BuildingId) => {
      if (!OPEN_BUILDINGS.includes(building)) {
        sound.play('locked')
        sound.announce('locked')
        flash({ title: `${buildingTheme[building].name.toUpperCase()}: CLOSED`, detail: buildingTheme[building].tagline, color: colors.gold })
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
    timers.current.tour = setTimeout(() => {
      city.current?.tour((building) => {
        if (!building) return flash(null)
        const open = OPEN_BUILDINGS.includes(building)
        flash(
          {
            title: buildingTheme[building].name.toUpperCase(),
            detail: open ? 'OPEN' : 'CLOSED',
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
    cancelRoute()
    setSettings(false)
    setFocus(news.building)
    // Byte is calling: skip the walk.
    setIntro(false)
    setInside({ building: news.building, questId: news.bounty.questId })
  }

  return (
    <View style={styles.screen}>
      <CityView
        ref={city}
        paused={intro || !!inside || settings}
        inputDisabled={intro || !!inside || settings || !!focus}
        focus={focus}
        minimapBottom={intro || inside || settings ? null : insets.bottom + (landscape ? 12 : dockHeight + 22)}
        onArrive={onArrive}
        onDestination={setDestination}
      />
      {inside || settings ? null : (
        <Hud
          wallet={address}
          intro={intro}
          destination={destination}
          onStart={start}
          onDockHeight={setDockHeight}
          onCancel={cancelRoute}
          banner={banner}
          chain={health?.api === api ? health.chain : null}
          onSettings={() => {
            cancelRoute()
            setSettings(true)
          }}
          onTravel={(building) => {
            if (!focus) city.current?.visit(building)
          }}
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
      {news && api.mode === 'live' && !intro && !inside && !settings ? <BountyAlert news={news} onJudge={judgeBounty} onDismiss={dismiss} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.bg } })
