import { z } from "zod";
import { HttpError, json, rateLimit, route } from "@/server/http";

const data = z.object({ projects: z.array(z.object({ id: z.number(), hackathonId: z.number(), name: z.string(), slug: z.string(), description: z.string().nullish(), presentationLink: z.string().nullish() })) });

function youtubeId(value: string | null | undefined): string | null {
  try {
    const url = new URL(value ?? "");
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    const id = host === "youtu.be" ? url.pathname.slice(1) : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host) && url.pathname === "/watch" ? url.searchParams.get("v") : null;
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

export const GET = route(async (req) => {
  rateLimit(req, "worldfair-pitches", 30, 60_000);
  try {
    const url = new URL("https://api.colosseum.com/api/projects");
    for (const [key, value] of [["sort", "RANDOM"], ["hackathonIds", "7"], ["hackathonIds", "7"], ["limit", "50"]]) url.searchParams.append(key, value);
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!res.ok) throw new Error(`Colosseum returned ${res.status}`);
    const page = data.parse(await res.json());
    return json({ pitches: page.projects.flatMap((p) => {
      const videoId = youtubeId(p.presentationLink);
      return p.hackathonId === 7 && videoId ? [{ id: p.id, name: p.name.slice(0, 100), description: (p.description ?? "").slice(0, 350), videoId, projectUrl: `https://colosseum.com/arena/projects/explore/${encodeURIComponent(p.slug)}` }] : [];
    }).slice(0, 15) });
  } catch (error) {
    console.error("[worldfair pitches]", error);
    throw new HttpError(502, "World’s Fair pitches are unavailable");
  }
});
