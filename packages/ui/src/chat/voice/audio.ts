/** Voice message audio by stored id: the recording itself while it's in memory, else the stored file (fetched once). */
const urls = new Map<string, string>();

/** Keeps a just-recorded clip (its object URL) playable from memory under its stored id. */
export function rememberVoice(audioId: string, url: string) {
  if (!urls.has(audioId)) urls.set(audioId, url);
}

export async function voiceUrl(audioId: string, load: (audioId: string) => Promise<Blob>): Promise<string> {
  const cached = urls.get(audioId);
  if (cached) return cached;
  const url = URL.createObjectURL(await load(audioId));
  urls.set(audioId, url);
  return url;
}
