import type { BuildingId } from '@/src/contracts/api'

// Waterfront at dusk. Coral, mint and gold identify the three venues.
export const colors = {
  ink: '#100e1b',
  bg: '#11121f',
  panel: '#191a2b',
  panelRaised: '#242538',
  line: '#424359',
  paper: '#fff1e9',
  text: '#fff6f1',
  muted: '#bbb9cf',
  orange: '#ffa08b',
  teal: '#86ead5',
  gold: '#ffcf87',
  money: '#aee9b9',
  danger: '#ff8b9d',
}

export const fonts = {
  display: 'Anton_400Regular',
  heading: 'Oswald_700Bold',
  body: 'Oswald_400Regular',
  bold: 'Oswald_600SemiBold',
}

/** Soft contrast under lettering over the city. */
export const stamp = (offset = 3) => ({
  textShadowColor: colors.ink,
  textShadowOffset: { width: 0, height: offset / 2 },
  textShadowRadius: offset * 2,
})

/** Depth under elevated surfaces. */
export const slab = (offset = 4) => ({ boxShadow: `0px ${offset}px ${offset * 4}px #08091475` })

export const buildingTheme: Record<BuildingId, { name: string; accent: string; tagline: string; activity: string; glyph: string }> = {
  design_studio: { name: 'Design Studio', accent: colors.orange, tagline: 'Compare two products and pick the stronger design.', activity: 'Design duels', glyph: '◇' },
  byte_studio: { name: 'Byte Studio', accent: colors.teal, tagline: 'Judge the products Byte brings to the table.', activity: 'Human judgment', glyph: '✳' },
  vc_arena: { name: 'VC Arena', accent: colors.gold, tagline: 'Review two pitches and decide which one you would back.', activity: 'Pitch battles', glyph: '△' },
  product_lab: { name: 'Product Lab', accent: '#b4b98a', tagline: 'Boarded up until a later season.', activity: 'Closed', glyph: '×' },
  office: { name: 'Office', accent: '#c0a690', tagline: 'Boarded up until a later season.', activity: 'Closed', glyph: '×' },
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
