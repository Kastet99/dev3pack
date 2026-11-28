// Only explicitly reviewed candidates whose owners opted in may be published.
import { createHash, randomUUID } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const manifest = process.argv[2]
if (!manifest || !process.argv.includes('--confirm-owner-consent')) throw new Error('Usage: node --env-file=.env.local scripts/publish-slide-candidates.mjs <candidates.json> --confirm-owner-consent')
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Supabase service credentials are required')
const root = await realpath(resolve('.data/colosseum-decks'))
const manifestPath = await realpath(resolve(manifest))
if (!manifestPath.startsWith(root + sep)) throw new Error('Manifest must be under .data/colosseum-decks')
const candidates = JSON.parse(await readFile(manifestPath, 'utf8'))
if (!Array.isArray(candidates)) throw new Error('Invalid manifest')
const approved = candidates.filter(c => c.review === 'approved' && c.ownerConsent === true && ['team', 'gtm', 'product', 'traction'].includes(c.label))
if (!approved.length) throw new Error('No approved slides with ownerConsent=true and a valid lowercase category')
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
for (const c of approved) {
  const imagePath = await realpath(resolve(c.image))
  if (!imagePath.startsWith(root + sep) || !imagePath.endsWith('.jpg')) throw new Error('Invalid candidate image path')
  const source = new URL(c.projectUrl)
  if (source.protocol !== 'https:' || source.hostname !== 'colosseum.com' || !source.pathname.startsWith('/arena/projects/explore/')) throw new Error('Invalid Colosseum source')
  if (!Number.isSafeInteger(c.projectId) || !Number.isSafeInteger(c.page) || c.page < 1 || typeof c.project !== 'string' || !c.project.trim()) throw new Error('Invalid candidate metadata')
  const sourceKey = `colosseum:${c.hackathonId}:${c.projectId}:${c.page}`
  const path = `slides/${createHash('sha256').update(sourceKey).digest('hex')}.jpg`
  const bytes = await readFile(imagePath)
  const { error: uploadError } = await supabase.storage.from('cards').upload(path, bytes, { contentType: 'image/jpeg', upsert: true })
  if (uploadError) throw uploadError
  const imageUrl = supabase.storage.from('cards').getPublicUrl(path).data.publicUrl
  const { data: existing, error: findError } = await supabase.from('slide_entries').select('id').eq('source_key', sourceKey).maybeSingle()
  if (findError) throw findError
  const row = { id: existing?.id || randomUUID(), project_name: c.project.trim().slice(0, 100), category: c.label, image_url: imageUrl, source_url: source.toString(), source_key: sourceKey, created_at: new Date().toISOString() }
  const { error } = await supabase.from('slide_entries').upsert(row, { onConflict: 'source_key' })
  if (error) throw error
  console.log(`Published ${c.project}, page ${c.page} (${c.label})`)
}
