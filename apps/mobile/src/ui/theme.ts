import type { BuildingId } from '@/src/contracts/api'

// Golden-hour neighbourhood: asphalt browns, cream paper, mustard gold.
export const colors = {
  ink: '#17110b',
  bg: '#29251e',
  panel: '#2f2920',
  panelRaised: '#3d352a',
  line: '#75633f',
  paper: '#f6e8c4',
  text: '#fff9e9',
  muted: '#d3c29c',
  orange: '#e0813c',
  teal: '#7fc0b0',
  gold: '#e7b15c',
  money: '#8fbe4a',
  danger: '#e35a3f',
}

export const fonts = {
  display: 'Anton_400Regular',
  heading: 'Oswald_700Bold',
  body: 'Oswald_400Regular',
  bold: 'Oswald_600SemiBold',
}

/** Hard offset shadow under lettering, as on a printed poster. */
export const stamp = (offset = 3) => ({
  textShadowColor: colors.ink,
  textShadowOffset: { width: offset, height: offset },
  textShadowRadius: 1,
})

/** Solid block shadow under cards and buttons. */
export const slab = (offset = 4) => ({ boxShadow: `${offset}px ${offset}px 0px ${colors.ink}` })

export const buildingTheme: Record<BuildingId, { name: string; accent: string; tagline: string }> = {
  design_studio: { name: 'Design Studio', accent: colors.orange, tagline: 'Two designs. One winner. You call it.' },
  byte_studio: { name: 'Byte Studio', accent: colors.teal, tagline: 'Byte wants a human opinion.' },
  vc_arena: { name: 'VC Arena', accent: colors.gold, tagline: 'Two pitches. Back one.' },
  product_lab: { name: 'Product Lab', accent: '#b4b98a', tagline: 'Boarded up until a later season.' },
  office: { name: 'Office', accent: '#c0a690', tagline: 'Boarded up until a later season.' },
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
