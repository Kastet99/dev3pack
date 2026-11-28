// Announcer lines, recorded with ElevenLabs (voice "David - Sports Arena Announcer", model eleven_v4).
// tools/generate-voice.mjs rewrites this file when the lines are recorded again.
import type { VoiceLine } from './announcer'

export const VOICE_FILES: Record<VoiceLine, number> = {
  welcome: require('@/assets/voice/welcome.mp3'),
  design_studio: require('@/assets/voice/design_studio.mp3'),
  byte_studio: require('@/assets/voice/byte_studio.mp3'),
  vc_arena: require('@/assets/voice/vc_arena.mp3'),
  locked: require('@/assets/voice/locked.mp3'),
  vote: require('@/assets/voice/vote.mp3'),
  paid: require('@/assets/voice/paid.mp3'),
  bounty: require('@/assets/voice/bounty.mp3'),
  gap: require('@/assets/voice/gap.mp3'),
}
