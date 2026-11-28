import { MobileWalletProvider } from '@wallet-ui/react-native-web3js'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { CHAIN, IDENTITY, RPC_URL } from '@/src/config'

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MobileWalletProvider chain={CHAIN} endpoint={RPC_URL} identity={IDENTITY}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#07051a' } }} />
        <StatusBar style="light" />
      </MobileWalletProvider>
    </SafeAreaProvider>
  )
}
