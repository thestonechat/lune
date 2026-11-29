import { MAX_AUDIO_BYTES, transcribeVoice, VoiceError } from "@lune/agent";
import { z } from "zod";
import { ApiFailure, route } from "@/server/http";
import { rateLimit } from "@/server/rate-limit";
import { authenticate } from "../_lib";

export const maxDuration = 60;
/** Room for the multipart framing around the recording. */
const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 64 * 1024;

/**
 * POST /api/agent/transcribe — multipart form: `audio` (the recording), `durationMs` (optional, as the recorder
 * measured it) → Transcription. Speech to text for a voice message; the recording is kept for playback.
 */
export const POST = route(async (request) => {
  const userId = await authenticate(request);
  // Each recording is a speech-to-text call and a stored file.
  await rateLimit(`agent:transcribe:${userId}`, 20, 60, "That's a lot of voice messages. Give Lune a moment and try again.");
  // Refused before the body is read into memory.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new ApiFailure("invalid_request", "That recording is too long. Keep a voice message under two minutes.");
  const form = await request.formData().catch(() => {
    throw new ApiFailure("invalid_request", "Send the recording as multipart form data");
  });
  const audio = form.get("audio");
  if (!(audio instanceof Blob)) throw new ApiFailure("invalid_request", "The form needs an `audio` file");
  const durationMs = z.coerce.number().int().nonnegative().nullable().parse(form.get("durationMs"));
  try {
    return await transcribeVoice(userId, audio, durationMs);
  } catch (error) {
    if (error instanceof VoiceError) throw new ApiFailure("invalid_request", error.message);
    throw error;
  }
});
