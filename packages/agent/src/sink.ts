import type { AgentEventBody } from "./events";
import { notifyConversation } from "./hub";
import { appendEvents } from "./store";

/**
 * Tokens arrive every few milliseconds; they are stored as one event per batch. A batch of answer text waits
 * this long for more text; model thinking (only a "working on it" signal) is batched much more coarsely.
 */
const TEXT_BATCH_MS = 60;
const REASONING_BATCH_MS = 500;

/**
 * A run's ordered event writer. `emit` is synchronous and never throws; events are appended to the event log in
 * order, one insert at a time, with consecutive deltas merged while they wait (so a slow database means bigger
 * batches, not a growing backlog). Anything that is not a delta is written right away.
 */
export class EventSink {
  private queue: AgentEventBody[] = [];
  /** When the queue last went from empty to non-empty. */
  private queuedAt = 0;
  private draining = false;
  private pumping: Promise<void> | null = null;
  private failure: unknown = null;

  constructor(
    private readonly conversationId: string,
    private readonly runId: string,
  ) {}

  emit(body: AgentEventBody): void {
    if (this.queue.length === 0) this.queuedAt = Date.now();
    const last = this.queue.at(-1);
    if (body.type === "text_delta" && last?.type === "text_delta" && last.messageId === body.messageId) {
      last.delta += body.delta;
    } else if (body.type === "reasoning_delta" && last?.type === "reasoning_delta") {
      last.delta += body.delta;
    } else {
      this.queue.push({ ...body });
    }
    this.start();
  }

  /** Resolves once everything emitted so far is stored; rejects if a write failed. */
  async flush(): Promise<void> {
    this.draining = true;
    try {
      while (this.pumping) await this.pumping;
    } finally {
      this.draining = false;
    }
    if (this.failure !== null) throw this.failure;
  }

  private start(): void {
    if (this.pumping || this.failure !== null) return;
    this.pumping = this.pump().finally(() => {
      this.pumping = null;
      if (this.queue.length > 0) this.start();
    });
  }

  /** How much longer the queue should wait for more deltas to merge: only while it holds a single young delta. */
  private holdMs(): number {
    const [only, ...rest] = this.queue;
    if (this.draining || !only || rest.length > 0) return 0;
    const batchMs = only.type === "reasoning_delta" ? REASONING_BATCH_MS : only.type === "text_delta" ? TEXT_BATCH_MS : 0;
    return Math.max(0, this.queuedAt + batchMs - Date.now());
  }

  private async pump(): Promise<void> {
    try {
      while (this.queue.length > 0) {
        const hold = this.holdMs();
        if (hold > 0) {
          // Short naps, so a tool event or the first answer text is not stuck behind a long thinking batch.
          await new Promise((resolve) => setTimeout(resolve, Math.min(hold, TEXT_BATCH_MS)));
          continue;
        }
        const batch = this.queue;
        this.queue = [];
        await appendEvents(this.conversationId, batch.map((body) => ({ runId: this.runId, body })));
        notifyConversation(this.conversationId);
      }
    } catch (error) {
      this.failure = error;
    }
  }
}
