// Announcer script, recorded with ElevenLabs into assets/voice (see voice-manifest.ts).
export const ANNOUNCER = {
  welcome: 'Welcome to Founder Arena.',
  design_studio: 'Design Studio. Pick your fighter.',
  byte_studio: 'Byte Studio. Byte needs a human.',
  vc_arena: 'VC Arena. Who gets your backing?',
  locked: 'Locked. Coming soon.',
  vote: 'Vote locked in.',
  paid: 'Paid! Your taste is worth money.',
  bounty: 'New bounty! Byte is asking humans.',
  gap: 'Here is the taste gap.',
} as const

export type VoiceLine = keyof typeof ANNOUNCER
