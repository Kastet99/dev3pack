import { ChakraPetch_500Medium } from '@expo-google-fonts/chakra-petch/500Medium'
import { ChakraPetch_700Bold } from '@expo-google-fonts/chakra-petch/700Bold'
import { Orbitron_700Bold } from '@expo-google-fonts/orbitron/700Bold'
import { Orbitron_800ExtraBold } from '@expo-google-fonts/orbitron/800ExtraBold'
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
    ChakraPetch_500Medium,
    ChakraPetch_700Bold,
    Orbitron_700Bold,
    Orbitron_800ExtraBold,
  })
  const loading = (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
      <ActivityIndicator size="large" color={colors.cyan} />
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
