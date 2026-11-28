import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'arena-slides-'));
  process.env.DATA_FILE = join(dir, 'store.json');
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  Object.assign(process.env, { NODE_ENV: 'production' });
  process.env.ALLOW_MEMORY_STORE = '1';
  try {
    const { db } = await import('../src/server/db');
    const { nextSlideDuel, voteOnSlides, rankSlides, score } = await import('../src/server/slide-duels');
    const make = (name: string, category: 'team' | 'gtm' = 'team') => ({ id: randomUUID(), project_name: name, category, image_url: 'https://example.org/image.jpg', source_url: 'https://example.org', source_key: randomUUID(), created_at: new Date().toISOString() });
    const a = make('A'), b = make('B'), c = make('C', 'gtm');
    for (const slide of [a, b, c]) await db().insert('slide_entries', slide);
    const voter = randomUUID();
    assert.ok(await nextSlideDuel(voter, 'team'));
    await assert.rejects(() => voteOnSlides({ voter, a: a.id, b: c.id, winner: a.id }), /same category/);
    await voteOnSlides({ voter, a: b.id, b: a.id, winner: a.id, reason: 'clear team' });
    await assert.rejects(() => voteOnSlides({ voter, a: a.id, b: b.id, winner: b.id }), /already voted/);
    assert.equal(await nextSlideDuel(voter, 'team'), null);
    const result = rankSlides([a, b, c], await db().find('slide_votes'));
    assert.equal(result.find((r) => r.id === a.id)?.wins, 1);
    assert.equal(result.find((r) => r.id === a.id)?.percentile, null);
    assert.ok(score(8, 10) > score(1, 1));
    const d = make('D');
    const base = { id: randomUUID(), voter_id: randomUUID(), reason: null, created_at: new Date().toISOString() };
    const comparisons = [
      ...Array.from({ length: 5 }, () => ({ ...base, slide_a: a.id, slide_b: b.id, winner: a.id })),
      ...Array.from({ length: 5 }, () => ({ ...base, slide_a: a.id, slide_b: d.id, winner: a.id })),
      ...Array.from({ length: 5 }, () => ({ ...base, slide_a: b.id, slide_b: d.id, winner: b.id })),
    ];
    const ranked = rankSlides([a, b, d], comparisons);
    assert.equal(ranked.find((r) => r.id === a.id)?.percentile, 100);
    assert.equal(ranked.find((r) => r.id === d.id)?.percentile, 0);
    console.log('slide duel, duplicate vote, category and ranking checks passed');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
