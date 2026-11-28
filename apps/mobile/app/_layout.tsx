import { Anton_400Regular } from '@expo-google-fonts/anton/400Regular'
import { Oswald_400Regular } from '@expo-google-fonts/oswald/400Regular'
import { Oswald_600SemiBold } from '@expo-google-fonts/oswald/600SemiBold'
import { Oswald_700Bold } from '@expo-google-fonts/oswald/700Bold'
import { MobileWalletProvider } from '@wallet-ui/react-native-web3js'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { ActivityIndicator, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SoundProvider } from '@/src/audio/sound'
import { CHAIN, IDENTITY, RPC_URL } from '@/src/config'
import { AppStateProvider, useAppState } from '@/src/state/app-state'
import { colors } from '@/src/ui/theme'

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Anton_400Regular,
    Oswald_400Regular,
    Oswald_600SemiBold,
    Oswald_700Bold,
  })
  const loading = (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
      <ActivityIndicator size="large" color={colors.teal} />
    </View>
  )
  // A font that fails to load falls back to the system face; never block the game on it.
  if (!fontsLoaded && !fontError) return loading

  return (
    <SafeAreaProvider>
      <MobileWalletProvider chain={CHAIN} endpoint={RPC_URL} identity={IDENTITY}>
        <AppStateProvider fallback={loading}>
          <Audio>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
            <StatusBar style="light" />
          </Audio>
        </AppStateProvider>
      </MobileWalletProvider>
    </SafeAreaProvider>
  )
}

function Audio({ children }: React.PropsWithChildren) {
  const { preferences } = useAppState()
  return <SoundProvider muted={preferences.muted}>{children}</SoundProvider>
}
