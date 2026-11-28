import { createElement } from 'react'

export function PitchVideo({ videoId }: { videoId: string }) {
  return createElement('iframe', { src: `https://www.youtube-nocookie.com/embed/${videoId}`, title: 'Founder pitch video', referrerPolicy: 'strict-origin-when-cross-origin', allow: 'accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen', style: { width: '100%', height: 220, border: 0 } })
}
