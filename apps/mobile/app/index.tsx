import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { API_URL } from '@/src/config'
import { describeWalletError } from '@/src/wallet/errors'
import { useWallet } from '@/src/wallet/use-wallet'

// Gate G0 screen: connect and sign over Mobile Wallet Adapter.
export default function Home() {
  const wallet = useWallet()
  const [status, setStatus] = useState('')

  async function run(label: string, action: () => Promise<unknown>) {
    setStatus(`${label}...`)
    try {
      const result = await action()
      setStatus(`${label} OK${typeof result === 'string' ? `\n${result}` : ''}`)
    } catch (error) {
      setStatus(`${label} failed: ${describeWalletError(error).message}`)
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>FOUNDER ARENA</Text>
      <Text style={styles.text}>{wallet.address ?? 'No wallet connected'}</Text>
      <View style={styles.stack}>
        {wallet.address ? (
          <>
            <Button label="Sign a message" onPress={() => run('Message', wallet.signTestMessage)} />
            <Button label="Sign a test transaction" onPress={() => run('Transaction', wallet.signTestTransaction)} />
            <Button label="Disconnect" onPress={() => run('Disconnect', wallet.disconnect)} />
          </>
        ) : (
          <Button label="Connect wallet" onPress={() => run('Connect', async () => void (await wallet.connect()))} />
        )}
      </View>
      <Button
        label="Check server"
        onPress={() =>
          run('Server', async () => {
            if (!API_URL) return 'No server configured (demo data).'
            return `${API_URL}\n${await (await fetch(`${API_URL}/api/health`)).text()}`
          })
        }
      />
      <Text style={styles.text} selectable>
        {status}
      </Text>
    </SafeAreaView>
  )
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.button}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 20, backgroundColor: '#07051a' },
  title: { color: '#7ef9ff', fontSize: 28, fontWeight: '900', letterSpacing: 3 },
  stack: { gap: 12 },
  text: { color: '#e9e6ff', fontSize: 14 },
  button: { backgroundColor: '#ff2bd6', borderRadius: 14, padding: 16, alignItems: 'center' },
  buttonText: { color: '#07051a', fontWeight: '800', fontSize: 16 },
})
