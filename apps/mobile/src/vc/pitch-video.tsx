import { WebView } from 'react-native-webview'

export function PitchVideo({ videoId }: { videoId: string }) {
  return <WebView source={{ uri: `https://www.youtube-nocookie.com/embed/${videoId}?playsinline=1` }} style={{ height: 220, backgroundColor: '#000' }} allowsFullscreenVideo javaScriptEnabled />
}
