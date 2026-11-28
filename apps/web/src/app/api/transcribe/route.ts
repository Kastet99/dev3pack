import type { TranscribeResult } from "@/contracts/api";
import { HttpError, json, rateLimit, route } from "@/server/http";
import { MAX_AUDIO_BYTES, transcribe } from "@/server/transcribe";

export const maxDuration = 30;

export const POST = route(async (req) => {
  rateLimit(req, "transcribe", 8, 60_000);
  rateLimit(req, "transcribe-hour", 60, 60 * 60_000);
  if (!/^multipart\/form-data/i.test(req.headers.get("content-type") ?? "")) {
    throw new HttpError(415, 'send multipart/form-data with the recording in field "audio"');
  }
  // Reject before buffering. Multipart framing adds a little to the file size.
  const length = Number(req.headers.get("content-length"));
  if (!length) throw new HttpError(411, "content-length required");
  if (length > MAX_AUDIO_BYTES + 4096) throw new HttpError(413, "audio must be under 1 MB");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "could not read the upload");
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob)) throw new HttpError(400, 'missing file field "audio"');
  const result: TranscribeResult = { text: await transcribe(audio) };
  return json(result);
});
