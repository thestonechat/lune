/**
 * unlock-frame.html → the in-page card (window.postMessage). Any page can post look-alikes, so the card checks the
 * sender is its own frame and treats `confirmed` as a hint only (the real status comes from the background).
 */
export type FrameMessage = { lune: 'confirmed'; approvalId: string } | { lune: 'frame-size'; height: number };

export function isFrameMessage(data: unknown): data is FrameMessage {
  if (typeof data !== 'object' || data === null) return false;
  const message = data as Record<string, unknown>;
  return (message.lune === 'confirmed' && typeof message.approvalId === 'string') || (message.lune === 'frame-size' && typeof message.height === 'number');
}
