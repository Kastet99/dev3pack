// A vote counts as signed only after its claim landed with the matching memo.
//   pnpm exec jiti scripts/signed-votes.test.ts      (uses a throwaway local store, mock chain)
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";

process.env.DATA_FILE = ".data/signed-votes-test.json";
process.env.CHAIN_MOCK = "1";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
rmSync(process.env.DATA_FILE, { force: true });

async function main() {
  const { buildClaim, submitClaim } = await import("../src/server/claims");
  const { campaignResults, createCampaign } = await import("../src/server/campaigns");
  const { castVote } = await import("../src/server/quests");
  const { voteProof } = await import("../src/server/signed-votes");
  const { db } = await import("../src/server/db");

  const [quest] = await db().find("quests", { eq: { active: true } });
  const wallet = "81pGHhnhardSZSsmEgDnqNoDwzFZjWBbBnSihAf2wWE1";
  const { campaignAddress } = await createCampaign({
    creator: wallet,
    reward: "100000",
    maxClaims: 5,
    endsAt: Math.floor(Date.now() / 1000) + 3600,
    questIds: [quest.id],
  });
  const duel = async () => (await campaignResults(campaignAddress)).duels[0];
  const before = (await duel()).signedVotes;

  const vote = await castVote({ questId: quest.id, wallet, choice: "a", reason: "clearer  promise" });
  await assert.rejects(voteProof(vote.id), /no on-chain signature/);
  const { txBase64 } = await buildClaim(vote.id);
  assert.equal((await duel()).signedVotes, before, "building a claim signs nothing");
  await submitClaim(vote.id, txBase64);
  await submitClaim(vote.id, txBase64); // a retry must not count twice
  assert.equal((await duel()).signedVotes, before + 1);

  const proof = await voteProof(vote.id);
  assert.equal(createHash("sha256").update(proof.preimage).digest("hex"), proof.hash);
  assert.ok(proof.memo.endsWith(proof.hash));
  assert.deepEqual(JSON.parse(proof.preimage).slice(1, 5), [quest.id, wallet, "a", "clearer promise"]);
  const exported = JSON.stringify(await campaignResults(campaignAddress));
  for (const secret of [vote.id, wallet + '","', proof.hash, proof.signature]) {
    assert.ok(!exported.includes(secret), "the export links no reason to a wallet");
  }

  // Rewriting a stored vote breaks the match.
  await db().update("votes", { id: vote.id }, { choice: "b" });
  assert.equal((await duel()).signedVotes, before);
  await assert.rejects(voteProof(vote.id), /no on-chain signature/);

  rmSync(process.env.DATA_FILE!, { force: true });
  console.log("signed votes: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
