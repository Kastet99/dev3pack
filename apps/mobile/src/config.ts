// Build-time configuration. All values here are public: they ship inside the APK.

/** The public deployment. A build or the settings panel can point elsewhere. */
export const PRODUCTION_URL = 'https://founder-arena-eta.vercel.app'

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || PRODUCTION_URL).replace(/\/+$/, '')

export const RPC_URL = process.env.EXPO_PUBLIC_RPC_URL || 'https://api.devnet.solana.com'

export const CHAIN = 'solana:devnet' as const

/** Shown by the wallet on every Mobile Wallet Adapter request. */
export const IDENTITY = {
  name: 'Founder Arena',
  uri: process.env.EXPO_PUBLIC_APP_URL || PRODUCTION_URL,
  // Relative to `uri`, as Mobile Wallet Adapter requires.
  icon: 'favicon.ico',
}
