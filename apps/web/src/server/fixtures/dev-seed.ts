// DEVELOPMENT FIXTURES ONLY. Loaded by the local memory store when NODE_ENV is not
// "production". Every row is flagged is_fixture or lives only in the local file.
// Fixture votes are added only when DEV_FIXTURE_VOTES=1 and are never written to Supabase.
import type { Dump } from "../db/memory";
import type { BuildingId, Side } from "@/contracts/api";

const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;

const CARDS: [name: string, oneLiner: string, claims: string[], description: string][] = [
  ["Ledgerly", "Invoices that settle themselves", ["Pays in USDC", "No bank forms", "One link"], "Dark page, large lime headline, a single invoice card with a green Paid stamp."],
  ["Splitwave", "Split any bill in one tap", ["Group tabs", "Instant payback", "No signup"], "White page, big phone screenshot of a dinner bill, two blue buttons."],
  ["Orbit Notes", "Notes that link themselves", ["Offline first", "Local files", "Fast search"], "Deep purple page with a star-map graph of connected notes."],
  ["Papertrail", "A calm notebook for teams", ["Shared pages", "Simple history", "Free to start"], "Cream page, serif headline, a plain two-column document preview."],
  ["Mintpass", "Event tickets you actually own", ["Wallet entry", "No scalper fees", "Resale cap"], "Black page, neon pink ticket stub with a large QR square."],
  ["Doorlist", "Guest lists without spreadsheets", ["Scan to enter", "Live count", "Co-hosts"], "Light grey dashboard showing a checklist of guests and a big counter."],
  ["Pulsefit", "Workouts that adapt daily", ["10 minute plans", "No equipment", "Streaks"], "Orange gradient, runner silhouette, a circular progress ring."],
  ["Restday", "Training plans that protect sleep", ["Recovery score", "Gentle pace", "Private"], "Soft blue page with a moon icon and a weekly sleep chart."],
  ["Shipyard", "Deploy side projects in a minute", ["Git push", "Free preview", "Logs"], "Terminal window on black with a green success line and one button."],
  ["Harbor", "Hosting your whole team understands", ["Visual deploys", "Rollbacks", "Roles"], "White page with a pipeline diagram of three rounded boxes."],
  ["Tipjar", "Fans pay creators directly", ["Zero setup", "USDC tips", "Public goal"], "Yellow page, a huge glass jar illustration filling with coins."],
  ["Backstage", "Memberships for small creators", ["Monthly tiers", "Member posts", "Export fans"], "Dark red page with three pricing cards side by side."],
];

const DUELS: [building: BuildingId, prompt: string][] = [
  ["design_studio", "Which landing page would you try first?"],
  ["vc_arena", "Which pitch is clearer?"],
  ["byte_studio", "Which design looks more trustworthy?"],
  ["design_studio", "Which would you show a friend?"],
  ["vc_arena", "Which one would you fund?"],
  ["byte_studio", "Which headline wins?"],
];

/** Fixture vote split per duel. Duel 2 has none on purpose. */
const SPLITS: [a: number, b: number][] = [[4, 1], [0, 0], [1, 4], [3, 2], [2, 3], [5, 1]];

export function devSeed(): Dump {
  const now = new Date().toISOString();
  const projects = CARDS.map(([name, one_liner, claims, description], i) => ({
    id: uuid("f1000000", i + 1),
    name: `${name} (fixture)`,
    one_liner,
    claims,
    image_url: null,
    description,
    source_url: `https://example.com/fixture/${i + 1}`,
    opt_in: true,
    is_fixture: true,
    created_at: now,
  }));
  const campaign = "11111111111111111111111111111111";
  const quests = DUELS.map(([building, prompt], i) => ({
    id: uuid("00000000", i + 1),
    building,
    prompt,
    project_a: projects[i * 2].id,
    project_b: projects[i * 2 + 1].id,
    campaign_address: campaign,
    reward: "100000",
    bounty_signature: null,
    bounty_at: null,
    active: true,
    is_fixture: true,
    created_at: new Date(Date.now() + i).toISOString(),
  }));
  const votes: Dump["votes"] = [];
  if (process.env.DEV_FIXTURE_VOTES === "1") {
    SPLITS.forEach(([a, b], q) => {
      for (let i = 0; i < a + b; i++) {
        votes.push({
          id: uuid(`f2${String(q).padStart(6, "0")}`, i + 1),
          quest_id: quests[q].id,
          wallet: `FixtureWallet${q}x${i}`.padEnd(32, "1"),
          choice: (i < a ? "a" : "b") as Side,
          reason: null,
          campaign_address: campaign,
          created_at: now,
        });
      }
    });
  }
  return {
    slide_entries: [],
    slide_votes: [],
    projects,
    quests,
    votes,
    campaigns: [
      {
        address: campaign,
        kind: "operator",
        creator: null,
        reward: "100000",
        max_claims: 1000,
        ends_at: new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString(),
        vault_address: null,
        funding_owner: null,
        signature: "fixture",
        quest_ids: quests.map((q) => q.id),
        run_id: null,
        created_at: now,
      },
    ],
    claims: [],
    byte_runs: [],
    byte_leans: [],
    events: [],
    bounty_spend: [],
  };
}
