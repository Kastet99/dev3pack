// Player preferences and the API they point at. Persisted on the device.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { createDemoApi } from '@/src/api/demo'
import { createLiveApi } from '@/src/api/live'
import type { Api } from '@/src/api/types'
import { API_URL } from '@/src/config'

export interface Preferences {
  muted: boolean
  /** Show bundled demo data even though a server is configured. */
  demo: boolean
  /** Overrides the built-in API URL, so a tester can repoint the app without a new build. */
  apiUrl: string
  /** The player agreed to have recordings transcribed. */
  voiceConsent: boolean
  /** Built-in URL of the app that saved these, to spot a newly installed build. */
  builtFor: string
}

const DEFAULTS: Preferences = { muted: false, demo: false, apiUrl: '', voiceConsent: false, builtFor: API_URL }
const KEY = 'fa:preferences'
const DEMO_VOTES = 'fa:demo-votes'
const demoApi = createDemoApi({
  async read() {
    const raw = await AsyncStorage.getItem(DEMO_VOTES)
    return raw ? JSON.parse(raw) : []
  },
  write: (votes) => AsyncStorage.setItem(DEMO_VOTES, JSON.stringify(votes)),
})

interface AppState {
  preferences: Preferences
  update(patch: Partial<Preferences>): void
  api: Api
  /** The URL in use, empty in demo mode. */
  serverUrl: string
}

const Context = createContext<AppState | null>(null)

export function useAppState(): AppState {
  const value = useContext(Context)
  if (!value) throw new Error('AppStateProvider is missing')
  return value
}

export function AppStateProvider({ children, fallback }: PropsWithChildren<{ fallback: React.ReactNode }>) {
  const [preferences, setPreferences] = useState<Preferences | null>(null)

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Partial<Preferences>) : {}
        // A build with a different server drops overrides left by the previous one.
        const stale = saved.builtFor !== API_URL ? { apiUrl: '', demo: false, builtFor: API_URL } : {}
        const next = { ...DEFAULTS, ...saved, ...stale }
        if (raw) AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(console.warn)
        setPreferences(next)
      })
      .catch(() => setPreferences(DEFAULTS))
  }, [])

  const update = useCallback((patch: Partial<Preferences>) => {
    setPreferences((current) => {
      const next = { ...(current ?? DEFAULTS), ...patch }
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(console.warn)
      return next
    })
  }, [])

  const demo = preferences?.demo ?? false
  const serverUrl = demo ? '' : (preferences?.apiUrl || API_URL).replace(/\/+$/, '')
  const api = useMemo(() => (serverUrl ? createLiveApi(serverUrl) : demoApi), [serverUrl])

  const value = useMemo(
    () => (preferences ? { preferences, update, api, serverUrl } : null),
    [preferences, update, api, serverUrl],
  )
  return value ? <Context.Provider value={value}>{children}</Context.Provider> : <>{fallback}</>
}
