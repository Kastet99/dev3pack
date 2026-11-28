import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web'
import { ActivityIndicator, View } from 'react-native'
import { colors } from './ui/theme'

const loading = (
  <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}>
    <ActivityIndicator size="large" color={colors.teal} />
  </View>
)

export default function Home() {
  return (
    <WithSkiaWeb
      getComponent={() => import('./home.native')}
      fallback={loading}
      opts={{ locateFile: () => 'https://cdn.jsdelivr.net/npm/canvaskit-wasm@0.41.0/bin/full/canvaskit.wasm' }}
    />
  )
}
