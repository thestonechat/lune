/** Voice message playback: the recording still in memory when this tab made it, else the stored file. */
import { voiceUrl } from "@lune/ui/chat";
import { agentTransport } from "./transport";

export const loadVoice = (audioId: string) => voiceUrl(audioId, (id) => agentTransport().audio(id));
