import type { BuildingId } from '@/src/contracts/api'

export const colors = {
  bg: '#07051a',
  panel: '#120c30',
  panelRaised: '#1b1344',
  line: '#352a72',
  text: '#f1eeff',
  muted: '#aaa3d8',
  cyan: '#35e8ff',
  magenta: '#ff3fd0',
  gold: '#ffb938',
  lime: '#9dff6a',
  danger: '#ff5470',
}

export const fonts = {
  display: 'Orbitron_800ExtraBold',
  heading: 'Orbitron_700Bold',
  body: 'ChakraPetch_500Medium',
  bold: 'ChakraPetch_700Bold',
}

export const buildingTheme: Record<BuildingId, { name: string; accent: string; tagline: string }> = {
  design_studio: { name: 'Design Studio', accent: colors.magenta, tagline: 'Two designs. One winner. You call it.' },
  byte_studio: { name: 'Byte Studio', accent: colors.cyan, tagline: 'Byte wants a human opinion.' },
  vc_arena: { name: 'VC Arena', accent: colors.gold, tagline: 'Two pitches. Back one.' },
  product_lab: { name: 'Product Lab', accent: colors.lime, tagline: 'Opens in a later season.' },
  office: { name: 'Office', accent: '#8f9bff', tagline: 'Opens in a later season.' },
}

/** USDC base units (6 decimals) as a short display string. */
export function formatUsdc(baseUnits: string): string {
  if (!/^\d+$/.test(baseUnits)) return '?'
  const value = BigInt(baseUnits)
  const whole = value / 1_000_000n
  const fraction = (value % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction.padEnd(2, '0')}` : `${whole}.00`
}

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`
