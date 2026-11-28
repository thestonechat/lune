/** Voice message playback: the recording still in memory when this panel made it, else the stored file. */
import { voiceUrl } from '@lune/ui/chat';
import { chatClient } from './transport';

export const loadVoice = (audioId: string) => voiceUrl(audioId, (id) => chatClient.audio(id));
