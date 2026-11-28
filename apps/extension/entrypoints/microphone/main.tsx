import { Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SuccessCheck } from '@/components/ui/SuccessCheck';
import { mountPage } from '@/lib/mount';

/**
 * Chrome never shows the microphone prompt inside a side panel. This tab asks once for the extension; the grant then
 * holds for the side panel too, so the tab closes itself and the owner goes back to recording.
 */
function MicrophoneAccess() {
  const [state, setState] = useState<'asking' | 'granted' | 'denied'>('asking');
  const asked = useRef(false);

  const ask = async () => {
    setState('asking');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      setState('granted');
      setTimeout(() => window.close(), 1200);
    } catch {
      setState('denied');
    }
  };

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void ask();
  }, []);

  return (
    <main className="mx-auto grid min-h-screen max-w-sm place-items-center">
      {state === 'granted' ? (
        <EmptyState icon={<SuccessCheck />} title="Microphone on">
          Go back to the side panel and hold the mic to talk to Lune.
        </EmptyState>
      ) : state === 'denied' ? (
        <EmptyState icon={<MicOff />} title="Microphone blocked" action={<Button onClick={() => void ask()}>Try again</Button>}>
          Allow it from the mic icon in the address bar, then try again.
        </EmptyState>
      ) : (
        <EmptyState icon={<Mic />} title="Allow the microphone">
          So you can send Lune voice messages. Choose Allow in the prompt above.
        </EmptyState>
      )}
    </main>
  );
}

void mountPage(<MicrophoneAccess />);
