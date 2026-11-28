// Voice reasons: audio goes to ElevenLabs and is never written anywhere by this server.
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { HttpError } from "./http";

export const MAX_AUDIO_BYTES = 1024 * 1024;
/** Contract says 15 s; the margin covers container rounding. */
const MAX_SECONDS = 16;

/** Duration from the MP4 movie header, or null if this is not a readable MP4. */
export function mp4Seconds(buf: Buffer): number | null {
  const find = (start: number, end: number, type: string): [number, number] | null => {
    for (let at = start; at + 8 <= end; ) {
      let size = buf.readUInt32BE(at);
      let header = 8;
      if (size === 1 && at + 16 <= end) {
        size = Number(buf.readBigUInt64BE(at + 8));
        header = 16;
      } else if (size === 0) size = end - at;
      if (size < header || at + size > end) return null;
      if (buf.toString("latin1", at + 4, at + 8) === type) return [at + header, at + size];
      at += size;
    }
    return null;
  };
  if (buf.length < 12 || buf.toString("latin1", 4, 8) !== "ftyp") return null;
  const moov = find(0, buf.length, "moov");
  const mvhd = moov && find(moov[0], moov[1], "mvhd");
  if (!mvhd) return null;
  const [at, end] = mvhd;
  const long = buf[at] === 1;
  if (at + (long ? 32 : 20) > end) return null;
  const scale = buf.readUInt32BE(at + (long ? 20 : 12));
  const duration = long ? Number(buf.readBigUInt64BE(at + 24)) : buf.readUInt32BE(at + 16);
  return scale ? duration / scale : null;
}

/** Global daily ceiling on paid calls, shared by all server instances. */
async function spendCredit(): Promise<void> {
  const limit = Number(process.env.TRANSCRIBE_DAILY_LIMIT) || 300;
  const day = Date.now() - 24 * 3600_000;
  const used = (await db().find("events", { eq: { type: "transcribe" } })).filter(
    (e) => Date.parse(e.created_at) >= day,
  ).length;
  if (used >= limit) throw new HttpError(429, "voice transcription limit reached for today, type your reason instead");
  await db().insert("events", {
    id: randomUUID(),
    type: "transcribe",
    quest_id: null,
    run_id: null,
    public: false,
    payload: {},
    created_at: new Date().toISOString(),
  });
}

export async function transcribe(audio: Blob): Promise<string> {
  if (audio.size === 0 || audio.size > MAX_AUDIO_BYTES) throw new HttpError(413, "audio must be under 1 MB");
  const bytes = Buffer.from(await audio.arrayBuffer());
  const seconds = mp4Seconds(bytes);
  if (seconds === null || seconds <= 0) throw new HttpError(415, "audio must be an audio/mp4 (m4a) recording");
  if (seconds > MAX_SECONDS) throw new HttpError(413, "recording is longer than 15 seconds");

  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new HttpError(503, "voice transcription is not configured, type your reason instead");
  await spendCredit();

  const form = new FormData();
  form.set("model_id", "scribe_v2");
  form.set("tag_audio_events", "false");
  form.set("file", new Blob([bytes], { type: "audio/mp4" }), "reason.m4a");
  // Zero retention on ElevenLabs' side needs an enterprise plan.
  const query = process.env.ELEVENLABS_ZERO_RETENTION === "1" ? "?enable_logging=false" : "";

  let res: Response;
  try {
    res = await fetch(`https://api.elevenlabs.io/v1/speech-to-text${query}`, {
      method: "POST",
      headers: { "xi-api-key": key },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    console.error("[transcribe] request failed", error);
    throw new HttpError(502, "transcription failed, type your reason instead");
  }
  if (!res.ok) {
    console.error("[transcribe] ElevenLabs returned", res.status);
    throw new HttpError(502, "transcription failed, type your reason instead");
  }
  const data = (await res.json()) as { text?: unknown };
  if (typeof data.text !== "string") throw new HttpError(502, "transcription failed, type your reason instead");
  return data.text.replace(/\s+/g, " ").trim().slice(0, 500);
}
