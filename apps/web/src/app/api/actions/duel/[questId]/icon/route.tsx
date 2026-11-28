import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { HttpError, rateLimit, route, uuid } from "@/server/http";
import { cardsFor, getQuest } from "@/server/quests";

const side = (letter: string, name: string, color: string) => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      width: 500,
      height: 520,
      padding: 30,
      background: color,
      border: "8px solid #1f211b",
      textAlign: "center",
    }}
  >
    <div style={{ display: "flex", fontSize: 150 }}>{letter}</div>
    <div style={{ display: "flex", fontSize: 54 }}>{name.slice(0, 40)}</div>
  </div>
);

/** The picture an action client shows: the two names, nothing about the votes. */
export const GET = route(async (req, ctx: RouteContext<"/api/actions/duel/[questId]/icon">) => {
  await connection();
  rateLimit(req, "action-icon", 120, 60_000);
  const { questId } = await ctx.params;
  if (!uuid.safeParse(questId).success) throw new HttpError(404, "duel not found");
  const quest = await getQuest(questId);
  const cards = await cardsFor([quest]);
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          padding: 40,
          background: "#393a2c",
          color: "#fff3d2",
        }}
      >
        <div style={{ display: "flex", fontSize: 70, color: "#f4ce82" }}>FOUNDER ARENA</div>
        <div style={{ display: "flex", width: "100%", justifyContent: "space-between" }}>
          {side("A", cards.get(quest.project_a)!.name, "#c4573a")}
          {side("B", cards.get(quest.project_b)!.name, "#47776e")}
        </div>
        <div style={{ display: "flex", fontSize: 40 }}>Solana devnet</div>
      </div>
    ),
    { width: 1120, height: 800, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } },
  );
});
