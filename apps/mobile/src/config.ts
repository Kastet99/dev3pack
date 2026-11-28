// Build-time configuration. All values here are public: they ship inside the APK.

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '')

export const RPC_URL = process.env.EXPO_PUBLIC_RPC_URL || 'https://api.devnet.solana.com'

export const CHAIN = 'solana:devnet' as const

/** Shown by the wallet on every Mobile Wallet Adapter request. */
export const IDENTITY = {
  name: 'Founder Arena',
  uri: process.env.EXPO_PUBLIC_APP_URL || 'https://founderarena.example.com',
}
