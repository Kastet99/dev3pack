// Slide images from paying agents. Stored only after their payment is verified.
import { createClient } from "@supabase/supabase-js";
import { HttpError } from "./http";

export const MAX_IMAGE_BYTES = 1_500_000;

export interface Image {
  bytes: Buffer;
  type: "image/png" | "image/jpeg";
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** The type comes from the file's first bytes, never from the sender. */
export function readImage(base64: string): Image {
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, "image: at most 1.5 MB");
  if (bytes.subarray(0, PNG.length).equals(PNG)) return { bytes, type: "image/png" };
  if (bytes.subarray(0, JPEG.length).equals(JPEG)) return { bytes, type: "image/jpeg" };
  throw new HttpError(400, "image: base64 of a PNG or JPEG");
}

/** Returns a URL players can load. Without Supabase (development) the image is inlined. */
export async function storeImage(path: string, { bytes, type }: Image): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return `data:${type};base64,${bytes.toString("base64")}`;
  const bucket = createClient(url, key, { auth: { persistSession: false } }).storage.from("cards");
  const file = `${path}.${type === "image/png" ? "png" : "jpg"}`;
  const { error } = await bucket.upload(file, bytes, { contentType: type, upsert: true });
  if (error) throw new Error(`image upload: ${error.message}`);
  return bucket.getPublicUrl(file).data.publicUrl;
}
