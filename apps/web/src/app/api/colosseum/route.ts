import { z } from "zod";
import { HttpError, json, requireOperator, route } from "@/server/http";

const directories = z.object({ hackathons: z.array(z.object({ id: z.number(), name: z.string(), slug: z.string() })).min(1) });
const listing = z.object({ projects: z.array(z.object({ name: z.string(), slug: z.string(), description: z.string().nullish(), hackathon: z.object({ name: z.string() }).nullish() })) });

export const GET = route(async (req) => {
  requireOperator(req);
  try {
    const options = { signal: AbortSignal.timeout(10_000), cache: "no-store" as const };
    const directoryResponse = await fetch("https://api.colosseum.com/api/projects/directories", options);
    if (!directoryResponse.ok) throw new Error("directory unavailable");
    const directory = directories.parse(await directoryResponse.json());
    const url = new URL("https://api.colosseum.com/api/projects");
    url.searchParams.set("sort", "RANDOM");
    for (const hackathon of directory.hackathons) url.searchParams.append("hackathonIds", String(hackathon.id));
    const response = await fetch(url, options);
    if (!response.ok) throw new Error("projects unavailable");
    const data = listing.parse(await response.json());
    return json(data.projects.slice(0, 30).map((project) => ({
      name: project.name,
      description: (project.description ?? "").slice(0, 220),
      hackathon: project.hackathon?.name ?? "Colosseum",
      url: `https://colosseum.com/arena/projects/explore/${encodeURIComponent(project.slug)}`,
    })));
  } catch (error) {
    console.error("[colosseum] directory request failed", error);
    throw new HttpError(502, "Colosseum directory is unavailable");
  }
});
