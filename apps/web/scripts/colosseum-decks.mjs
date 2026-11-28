// Collect public Google Slides as local review candidates; never publishes them.
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'

const hackathon = Number(process.argv[2] || 2)
const limit = Number(process.argv[3] || 5)
if (![2, 3, 4, 5, 6].includes(hackathon) || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Usage: node scripts/colosseum-decks.mjs <hackathon 2–6> [max decks 1–50]')
for (const cmd of ['pdfinfo', 'pdftoppm']) {
  try { execFileSync(cmd, ['-v'], { stdio: 'ignore' }) } catch { throw new Error(`${cmd} is required on PATH`) }
}
const root = resolve('.data/colosseum-decks')
await mkdir(root, { recursive: true })
const output = await mkdtemp(resolve(root, `${new Date().toISOString().replace(/[:.]/g, '-')}-`))
const list = new URL('https://api.colosseum.com/api/projects')
for (const [key, value] of [['sort', 'NAME'], ['hackathonIds', String(hackathon)], ['hackathonIds', String(hackathon)], ['limit', '50']]) list.searchParams.append(key, value)
const decks = []
for (let offset = 0; decks.length < limit && offset < 10000; offset += 50) {
  list.searchParams.set('offset', String(offset))
  const response = await fetch(list, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`Colosseum returned ${response.status}`)
  const page = await response.json()
  if (!Array.isArray(page.projects)) throw new Error('Unexpected Colosseum response')
  for (const project of page.projects) {
    if (project.hackathonId !== hackathon || !Number.isSafeInteger(project.id) || typeof project.presentationLink !== 'string') continue
    let link
    try { link = new URL(project.presentationLink) } catch { continue }
    const match = link.protocol === 'https:' && link.hostname === 'docs.google.com' && link.pathname.match(/^\/presentation\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/)
    if (match) decks.push({ project, documentId: match[1] })
  }
  if (!page.hasMore) break
}
const candidates = []
for (const { project, documentId } of decks.slice(0, limit)) {
  const folder = resolve(output, String(project.id))
  await mkdir(folder, { recursive: true })
  const pdf = resolve(folder, 'deck.pdf')
  try {
    console.log(`Processing ${project.id}: ${project.name}`)
    const response = await fetch(`https://docs.google.com/presentation/d/${documentId}/export/pdf`, { signal: AbortSignal.timeout(45000) })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf')) throw new Error('deck not publicly accessible as PDF')
    const reader = response.body?.getReader()
    if (!reader) throw new Error('empty deck')
    const chunks = []; let bytes = 0
    for (;;) {
      const part = await reader.read(); if (part.done) break
      bytes += part.value.length
      if (bytes > 20 * 1024 * 1024) { await reader.cancel(); throw new Error('deck exceeds 20 MB') }
      chunks.push(part.value)
    }
    await writeFile(pdf, Buffer.concat(chunks))
    const info = execFileSync('pdfinfo', [pdf], { encoding: 'utf8', timeout: 15000 })
    const pages = Number(info.match(/^Pages:\s+(\d+)/m)?.[1])
    if (!pages || pages > 50) throw new Error('invalid or oversized deck')
    for (let page = 1; page <= pages; page++) {
      const prefix = resolve(folder, `slide-${page}`)
      execFileSync('pdftoppm', ['-f', String(page), '-l', String(page), '-scale-to', '1280', '-jpeg', '-singlefile', pdf, prefix], { timeout: 30000, stdio: 'ignore' })
      candidates.push({ projectId: project.id, hackathonId: hackathon, project: project.name, projectUrl: `https://colosseum.com/arena/projects/explore/${encodeURIComponent(project.slug)}`, presentationUrl: project.presentationLink, page, label: 'UNCLASSIFIED', image: `${prefix}.jpg`, review: 'pending' })
      await writeFile(resolve(output, 'candidates.json'), JSON.stringify(candidates, null, 2))
    }
  } catch (error) { console.error(`Skipped ${project.id}: ${error instanceof Error ? error.message : error}`) }
  finally { await rm(pdf, { force: true }) }
}
await writeFile(resolve(output, 'candidates.json'), JSON.stringify(candidates, null, 2))
console.log(`Saved ${candidates.length} slide candidates to ${output}/candidates.json; review before use.`)
