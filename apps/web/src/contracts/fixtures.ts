// Mock data so mobile and web can be built before the backend is live.
import type { Quest } from "./api";

export const FIXTURE_QUEST: Quest = {
  id: "00000000-0000-4000-8000-000000000001",
  building: "design_studio",
  prompt: "Which landing page would you try first?",
  a: {
    id: "card-a",
    name: "Sample A",
    oneLiner: "Fixture card A",
    claims: ["Fast", "Simple", "Open source"],
    imageUrl: null,
    description: "Dark page with a large green headline and one button.",
    sourceUrl: "https://example.com/a",
  },
  b: {
    id: "card-b",
    name: "Sample B",
    oneLiner: "Fixture card B",
    claims: ["Cheap", "Mobile first", "No signup"],
    imageUrl: null,
    description: "White page with a product screenshot and two buttons.",
    sourceUrl: "https://example.com/b",
  },
  campaignAddress: "11111111111111111111111111111111",
  reward: "100000",
};
