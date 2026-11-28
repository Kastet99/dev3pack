import { WebView } from 'react-native-webview'

// YouTube refuses to play without a referrer ("error 153"), and a WebView sends none for a bare
// embed URL. Loading our own page gives the player one: the app id, as YouTube asks of native apps.
const ORIGIN = 'https://xyz.founderarena.app'

const page = (videoId: string) => `<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}iframe{width:100%;height:100%;border:0}</style>
<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?playsinline=1"
  referrerpolicy="strict-origin-when-cross-origin" title="Founder pitch video"
  allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`

export function PitchVideo({ videoId }: { videoId: string }) {
  return <WebView source={{ html: page(videoId), baseUrl: ORIGIN }} style={{ height: 220, backgroundColor: '#000' }} allowsFullscreenVideo javaScriptEnabled />
}
