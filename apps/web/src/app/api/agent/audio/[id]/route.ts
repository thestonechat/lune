import { loadAudio } from "@lune/agent";
import { ApiFailure } from "@/server/http";
import { authenticate, resolved } from "../../_lib";

/** GET /api/agent/audio/:id → the recording of one of the caller's voice messages. It never changes, so it caches. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const audio = await resolved(request, async () => {
    const found = await loadAudio(await authenticate(request), id);
    if (!found) throw new ApiFailure("not_found", "No such recording");
    return found;
  });
  if (audio instanceof Response) return audio;
  return new Response(new Uint8Array(audio.value.bytes), { headers: { "Content-Type": audio.value.mimeType, "Cache-Control": "private, max-age=31536000, immutable" } });
}
