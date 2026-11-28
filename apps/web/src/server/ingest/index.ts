import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import Firecrawl, { type Document } from "@mendable/firecrawl-js";
import type { Card } from "@/contracts/api";
import { db, UniqueViolation, type ProjectRow } from "../db";
import { HttpError } from "../http";
import { toCard } from "../quests";
import { writeCard } from "./card";
import { assertPublicUrl } from "./url";

async function publicImage(url: string | undefined): Promise<string | null> {
  if (!url?.startsWith("https://") || url.length > 2000) return null;
  try {
    return (await assertPublicUrl(url)).toString();
  } catch {
    return null;
  }
}

/** Screenshot links from the scraper expire, so keep a copy in Supabase Storage when available. */
async function keepImage(url: string): Promise<string> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return url;
  try {
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpe?g|webp)/.test(type)) return url;
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > 5 * 1024 * 1024) return url;
    const storage = createClient(base, key, { auth: { persistSession: false } }).storage.from("cards");
    const path = `${randomUUID()}.${type.slice(6).split(";")[0]}`;
    const { error } = await storage.upload(path, bytes, { contentType: type });
    if (error) throw error;
    return storage.getPublicUrl(path).data.publicUrl;
  } catch (error) {
    console.warn("[ingest] could not copy the screenshot", error);
    return url;
  }
}

export async function ingest(rawUrl: string): Promise<Card> {
  const url = await assertPublicUrl(rawUrl);
  url.hash = "";
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) throw new HttpError(503, "set FIRECRAWL_API_KEY to ingest projects");

  let page: Document;
  try {
    page = await new Firecrawl({ apiKey }).scrape(url.toString(), {
      formats: ["markdown", "screenshot"],
      onlyMainContent: true,
      timeout: 40_000,
    });
  } catch (error) {
    console.error("[ingest] scrape failed", error instanceof Error ? error.message : error);
    throw new HttpError(502, "could not read that page");
  }
  // A redirect must not lead somewhere we would have refused.
  const landed = page.metadata?.url;
  if (landed) await assertPublicUrl(landed);
  if (page.metadata?.statusCode && page.metadata.statusCode >= 400) {
    throw new HttpError(422, `that page answered ${page.metadata.statusCode}`);
  }
  const markdown = page.markdown?.trim() ?? "";
  const screenshot = await publicImage(page.screenshot);
  if (markdown.length < 40 && !screenshot) throw new HttpError(422, "the page had too little to describe");

  const fields = await writeCard({
    url: url.toString(),
    title: page.metadata?.title ?? "",
    markdown,
    screenshotUrl: screenshot,
  });
  const image = screenshot ? await keepImage(screenshot) : await publicImage(page.metadata?.ogImage);

  const values = {
    name: fields.name,
    one_liner: fields.oneLiner,
    claims: fields.claims,
    image_url: image,
    description: fields.description,
    opt_in: true,
  };
  const source = url.toString();
  let row: ProjectRow | undefined;
  try {
    row = await db().insert("projects", {
      id: randomUUID(),
      source_url: source,
      is_fixture: false,
      created_at: new Date().toISOString(),
      ...values,
    });
  } catch (error) {
    if (!(error instanceof UniqueViolation)) throw error;
    [row] = await db().update("projects", { source_url: source }, values);
  }
  return toCard(row!);
}
