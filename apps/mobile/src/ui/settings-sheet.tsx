// Player card: wallet, wallet checks, server and sound.
import Constants from 'expo-constants'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { API_URL } from '@/src/config'
import { PassportDetails } from '@/src/passport/passport-section'
import { useAppState } from '@/src/state/app-state'
import { useConnect } from '@/src/wallet/use-connect'
import { describeWalletError } from '@/src/wallet/errors'
import { useWallet } from '@/src/wallet/use-wallet'
import { Body, NeonButton, Title } from './components'
import { colors, fonts } from './theme'

export function SettingsSheet({ onClose, onTour }: { onClose: () => void; onTour: () => void }) {
  const insets = useSafeAreaInsets()
  const { preferences, update, serverUrl } = useAppState()
  const wallet = useWallet()
  const { connect, busy, error } = useConnect()
  const [url, setUrl] = useState(preferences.apiUrl)
  const [check, setCheck] = useState('')

  async function run(label: string, action: () => Promise<string>) {
    setCheck(`${label}: waiting…`)
    try {
      setCheck(`${label}: ${await action()}`)
    } catch (cause) {
      setCheck(`${label} failed: ${describeWalletError(cause).message}`)
    }
  }

  const cleanUrl = url.trim().replace(/\/+$/, '')
  const urlOk = cleanUrl === '' || /^https?:\/\/[^\s/]+/.test(cleanUrl)

  return (
    <Animated.View
      entering={SlideInDown.duration(320)}
      exiting={SlideOutDown}
      style={[styles.sheet, { paddingTop: insets.top + 8, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      <View style={styles.header}>
        <Title style={{ flex: 1 }}>PLAYER CARD</Title>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close player card"
          onPress={onClose}
          style={styles.closeButton}
        >
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Section title="WALLET · SOLANA DEVNET">
            {wallet.address ? (
              <>
                <Text selectable style={styles.mono}>
                  {wallet.address}
                </Text>
                <NeonButton
                  accent={colors.teal}
                  kind="ghost"
                  label="Sign a test message"
                  onPress={() =>
                    void run('Message', async () => `signed ${(await wallet.signTestMessage()).slice(0, 16)}…`)
                  }
                />
                <NeonButton
                  accent={colors.teal}
                  kind="ghost"
                  label="Sign a test transaction"
                  onPress={() => void run('Transaction', wallet.signTestTransaction)}
                />
                <NeonButton
                  accent={colors.muted}
                  kind="ghost"
                  label="View in Explorer ↗"
                  onPress={() =>
                    Linking.openURL(`https://explorer.solana.com/address/${wallet.address}?cluster=devnet`).catch(
                      console.warn,
                    )
                  }
                />
                <NeonButton
                  accent={colors.danger}
                  kind="ghost"
                  label="Disconnect"
                  onPress={() => void wallet.disconnect()}
                />
              </>
            ) : (
              <>
                {error ? <Body style={{ color: colors.danger }}>{error}</Body> : null}
                <NeonButton label="Connect wallet" busy={busy} onPress={connect} />
              </>
            )}
          </Section>

          {wallet.address && serverUrl ? (
            <Section title="JUDGE PASSPORT">
              <PassportDetails serverUrl={serverUrl} wallet={wallet.address} />
            </Section>
          ) : null}

          <Section title="SERVER">
            <Body style={styles.small}>
              {preferences.demo ? 'Practice mode uses bundled duels.' : serverUrl || 'Practice mode is active because no server is set.'}
            </Body>
            <TextInput
              accessibilityLabel="Server address override"
              value={url}
              onChangeText={setUrl}
              placeholder={API_URL || 'https://…'}
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.input}
            />
            {!urlOk ? (
              <Body style={[styles.small, { color: colors.danger }]}>Start with http:// or https://</Body>
            ) : null}
            <NeonButton
              accent={colors.teal}
              label="Save and check"
              disabled={!urlOk}
              onPress={() => {
                update({ apiUrl: cleanUrl, demo: false })
                const target = cleanUrl || API_URL
                void run('Server', async () => {
                  if (!target) return 'none configured'
                  const response = await fetch(`${target}/api/health`)
                  return `${response.status} ${await response.text()}`
                })
              }}
            />
            <Toggle label="Practice mode" value={preferences.demo} onChange={(demo) => update({ demo })} />
          </Section>

          {check ? (
            <Text selectable accessibilityLiveRegion="polite" style={styles.check}>
              {check}
            </Text>
          ) : null}

          <Section title="SOUND AND VOICE">
            <Toggle label="Mute" value={preferences.muted} onChange={(muted) => update({ muted })} />
            <Toggle
              label="Allow voice transcription"
              value={preferences.voiceConsent}
              onChange={(voiceConsent) => update({ voiceConsent })}
            />
          </Section>

          <NeonButton accent={colors.gold} kind="ghost" label="City flyover" onPress={onTour} />
          <Body style={styles.small}>Founder Arena {Constants.expoConfig?.version} · devnet only, no real money.</Body>
        </ScrollView>
      </KeyboardAvoidingView>
    </Animated.View>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Body style={styles.toggleLabel}>{label}</Body>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.teal, false: colors.line }}
        thumbColor="#ffffff"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { ...StyleSheet.absoluteFill, backgroundColor: '#29251efc', zIndex: 30 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 8 },
  close: { color: colors.text, fontSize: 20 },
  closeButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 18, gap: 16 },
  section: {
    gap: 10,
    borderWidth: 3,
    borderColor: colors.line,
    borderRadius: 4,
    padding: 16,
    backgroundColor: colors.panel,
  },
  sectionTitle: { color: colors.muted, fontFamily: fonts.heading, fontSize: 11, letterSpacing: 2 },
  mono: { color: colors.teal, fontFamily: fonts.bold, fontSize: 13 },
  small: { color: colors.muted, fontSize: 13 },
  input: {
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.text,
    fontFamily: fonts.body,
  },
  check: { color: colors.gold, fontFamily: fonts.bold, fontSize: 13 },
  toggle: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  toggleLabel: { flex: 1 },
})
