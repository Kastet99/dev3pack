import { randomInt, randomUUID } from "node:crypto";
import { db, UniqueViolation, type SlideEntryRow, type SlideVoteRow } from "./db";
import { HttpError } from "./http";

export type Category = SlideEntryRow["category"];
const card = (slide: SlideEntryRow) => ({ id: slide.id, name: slide.project_name, category: slide.category, imageUrl: slide.image_url, sourceUrl: slide.source_url });

export async function nextSlideDuel(voter: string, category: Category) {
  const slides = await db().find("slide_entries", { eq: { category } });
  const voted = await db().find("slide_votes", { eq: { voter_id: voter } });
  const seen = new Set(voted.map((v) => `${v.slide_a}:${v.slide_b}`));
  let chosen: [SlideEntryRow, SlideEntryRow] | null = null;
  let count = 0;
  for (let i = 0; i < slides.length; i++) for (let j = i + 1; j < slides.length; j++) {
    const a = slides[i], b = slides[j];
    if (a.project_name === b.project_name) continue;
    const sorted = [a, b].sort((x, y) => x.id.localeCompare(y.id));
    if (!seen.has(`${sorted[0].id}:${sorted[1].id}`)) {
      count++;
      if (randomInt(count) === 0) chosen = [sorted[0], sorted[1]];
    }
  }
  if (!chosen) return null;
  const [a, b] = chosen;
  return randomInt(2) ? { a: card(a), b: card(b) } : { a: card(b), b: card(a) };
}

export async function voteOnSlides(input: { voter: string; a: string; b: string; winner: string; reason?: string }) {
  if (input.a === input.b || ![input.a, input.b].includes(input.winner)) throw new HttpError(400, "invalid choice");
  const entries = await db().find("slide_entries", { in: { column: "id", values: [input.a, input.b] } });
  if (entries.length !== 2 || entries[0].category !== entries[1].category || entries[0].project_name === entries[1].project_name) throw new HttpError(400, "slides must be from different projects in the same category");
  const [a, b] = [input.a, input.b].sort();
  try {
    await db().insert("slide_votes", { id: randomUUID(), voter_id: input.voter, slide_a: a, slide_b: b, winner: input.winner, reason: input.reason?.trim().slice(0, 500) || null, created_at: new Date().toISOString() });
  } catch (error) {
    if (error instanceof UniqueViolation) throw new HttpError(409, "you already voted on this pair");
    throw error;
  }
}

/** Wilson lower confidence bound avoids ranking an unbeaten one-vote slide above established slides. */
export function score(wins: number, total: number): number {
  if (!total) return 0;
  const z = 1.96, p = wins / total, z2 = z * z;
  return (p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / (1 + z2 / total);
}

export function rankSlides(slides: SlideEntryRow[], votes: SlideVoteRow[]) {
  const counts = new Map(slides.map((s) => [s.id, { wins: 0, total: 0 }]));
  for (const vote of votes) for (const id of [vote.slide_a, vote.slide_b]) {
    const count = counts.get(id);
    if (count) { count.total++; if (vote.winner === id) count.wins++; }
  }
  const ranked = slides.map((slide) => { const tally = counts.get(slide.id)!; return { ...card(slide), ...tally, score: score(tally.wins, tally.total) }; });
  return ranked.map((entry) => {
    const peers = ranked.filter((p) => p.category === entry.category && p.id !== entry.id && p.total >= 5);
    return { ...entry, percentile: entry.total >= 5 && peers.length >= 2 ? Math.round(100 * peers.filter((p) => p.score < entry.score).length / peers.length) : null };
  }).sort((a, b) => b.score - a.score);
}
