/**
 * Voice messages: speech to text with Whisper on OpenRouter's transcription endpoint (same key and bill as the chat
 * model), and the recording kept so the message can be played again after a reload.
 */
import { z } from "zod";
import { MAX_AUDIO_BYTES, MAX_VOICE_MS, type Transcription, type VoiceMimeType, voiceMimeType } from "./api";
import { saveAudio } from "./store";

const TRANSCRIPTIONS_URL = "https://openrouter.ai/api/v1/audio/transcriptions";
/** Not in OpenRouter's model catalog, but served by this endpoint (checked with webm/opus, mp4/aac and ogg/opus). */
const MODEL = "openai/whisper-1";
/**
 * Whisper's `prompt`: read as what was said just before, so these words are spelled the same way in the transcript
 * (without it "SOL" comes back as "Seoul" or "soul"). Names only, never a command: a recording with no speech can
 * come back as an echo of this, and the transcript is sent as the user's message. Not ending on a word people start
 * with: ending on "DCA" dropped it from "DCA $5 into SOL".
 */
const VOCABULARY = "Lune is a Solana wallet with DCA. Its tokens are SOL, USDC, tUSD, BTC, ETH, JUP and BONK.";
const TIMEOUT_MS = 45_000;
const ATTEMPTS = 2;
/** Whisper tells the format by the file name. */
const EXTENSIONS: Record<VoiceMimeType, string> = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg" };

const responseSchema = z.object({ text: z.string(), usage: z.object({ seconds: z.number().nullish() }).nullish() });

/** A recording Lune will not take, or could not make out. The message is written for the user. */
export class VoiceError extends Error {}

const TOO_LONG = "That recording is too long. Keep a voice message under two minutes.";

async function whisper(file: File): Promise<z.infer<typeof responseSchema>> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");
  for (let attempt = 1; ; attempt++) {
    const form = new FormData();
    form.append("model", MODEL);
    form.append("file", file);
    form.append("prompt", VOCABULARY);
    const response = await fetch(TRANSCRIPTIONS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "X-Title": "Lune" },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (response?.ok) return responseSchema.parse(await response.json());
    // 400 = the file itself was refused (damaged, or not audio after all).
    if (response?.status === 400) throw new VoiceError("Lune couldn't make out that recording.");
    // Network trouble, rate limits and server errors may pass; any other refusal will not.
    const transient = response === null || response.status === 429 || response.status >= 500;
    if (!transient || attempt === ATTEMPTS) throw new Error(`Transcription failed (${response?.status ?? "network"}): ${(await response?.text())?.slice(0, 200) ?? ""}`);
  }
}

/**
 * Transcribes a recording and stores it for the user. `declaredMs` = the length the recorder measured, if it did.
 * Throws `VoiceError` for a recording that is not acceptable (not a recording, too big, too long, nothing audible).
 */
export async function transcribeVoice(userId: string, recording: Blob, declaredMs: number | null): Promise<Transcription> {
  if (recording.size > MAX_AUDIO_BYTES || (declaredMs ?? 0) > MAX_VOICE_MS) throw new VoiceError(TOO_LONG);
  const bytes = Buffer.from(await recording.arrayBuffer());
  const mimeType = voiceMimeType(bytes);
  if (!mimeType) throw new VoiceError("Lune can't read this kind of recording.");
  const heard = await whisper(new File([bytes], `voice.${EXTENSIONS[mimeType]}`, { type: mimeType }));
  const heardMs = Math.round((heard.usage?.seconds ?? 0) * 1000);
  if (heardMs > MAX_VOICE_MS) throw new VoiceError(TOO_LONG);
  const transcript = heard.text.trim();
  if (transcript === "") throw new VoiceError("Lune couldn't hear anything in that recording.");
  // The recorder's own measure is the finer one (Whisper counts whole seconds).
  const durationMs = declaredMs ?? heardMs;
  return { audioId: await saveAudio(userId, { bytes, mimeType, durationMs, transcript }), transcript, durationMs };
}
