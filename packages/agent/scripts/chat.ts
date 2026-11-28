/**
 * Terminal chat with the agent — the test harness for the runtime. A user has ONE chat that never ends.
 *
 *   bun run chat                                   interactive: type while it works to send a mid-run message
 *   bun run chat "why did SOL move today?"         scripted: one run per message, then exit
 *   bun run chat "why did SOL move?" --inject 4:"and JUP?"   send a second message 4s into the run
 *   bun run chat "explain solana staking in depth" --stop 3  press stop 3s into the run (--stop text: once the answer starts streaming)
 *   bun run chat --url http://localhost:3000 "hi"  go through the HTTP routes instead of calling the runtime
 *
 *   bun run chat "is this legit?" --selection "Send 5 SOL to ..." --page https://example.com --title "Airdrop"   with selected page text
 *   bun run chat --voice recording.webm            a voice message: transcribed, stored, sent as its transcript
 *   bun run chat --user ana "hi"                   as another dev user, with a chat of their own
 *   bun run chat --compact                         fold the oldest part of the model's transcript into the summary now, and print it
 *
 * Interactive commands: /stop  /quit        Flags: --history (print the chat from its beginning)  --thinking
 */
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { formatUnits, type Money } from "@lune/core/contracts";
import { type AgentEvent, createAgentClient, type MessageContext, type SendMessageRequest, type Transcription, type Widget } from "../src/client";

interface Surface {
  /** Where the chat stands: the cursor to follow new events from. */
  open(): Promise<number>;
  send(message: Pick<SendMessageRequest, "text" | "context" | "voice">): Promise<void>;
  events(after: number, signal: AbortSignal): AsyncIterable<AgentEvent>;
  interrupt(): Promise<boolean>;
  transcribe(recording: Blob): Promise<Transcription>;
  /** Runs a compaction pass now. The summary afterwards; null when there is none. */
  compact(): Promise<string | null>;
  /** Resolves once this process has no work left on the chat (a compaction may follow the last answer). */
  settled(): Promise<void>;
}

/** Calls the runtime in this process, as a dev user. */
async function localSurface(handle: string | undefined): Promise<Surface> {
  const agent = await import("../src/index");
  const userId = await agent.ensureDemoUser(handle);
  const conversationId = await agent.ensureConversation(userId);
  const drivers = new Set<Promise<void>>();
  const drive = (): void => {
    const driver = agent.driveConversation(conversationId).catch((error: unknown) => console.error("\ndriver failed:", error));
    drivers.add(driver);
    void driver.then(() => drivers.delete(driver));
  };
  return {
    open: async () => (await agent.getChat(userId)).cursor,
    async send(message) {
      const sent = await agent.sendMessage(userId, { ...message, clientRequestId: crypto.randomUUID() });
      if (!sent) throw new Error("That recording does not belong to this user.");
      drive();
    },
    async *events(after, signal) {
      for await (const batch of agent.tailEvents(conversationId, after, signal)) yield* batch;
    },
    async interrupt() {
      const interrupted = await agent.interruptConversation(conversationId);
      drive();
      return interrupted;
    },
    transcribe: (recording) => agent.transcribeVoice(userId, recording, null),
    async compact() {
      console.log(dim(`  (compaction: ${(await agent.compactConversation(conversationId)) ? "folded the oldest messages into the summary" : "nothing to fold yet"})`));
      return (await agent.loadSummary(conversationId)).summary;
    },
    settled: async () => void (await Promise.all(drivers)),
  };
}

function httpSurface(baseUrl: string): Surface {
  const client = createAgentClient({ baseUrl });
  return {
    open: async () => (await client.open()).cursor,
    send: async (message) => void (await client.send({ ...message, clientRequestId: crypto.randomUUID() })),
    events: (after, signal) => client.events(after, signal),
    interrupt: () => client.interrupt(),
    transcribe: (recording) => client.transcribe(recording),
    compact: () => Promise.reject(new Error("--compact works on the runtime in this process, not over HTTP")),
    settled: () => Promise.resolve(),
  };
}

const dim = (text: string): string => `\x1b[2m${text}\x1b[0m`;
const money = ({ token, amount }: Money): string => `${formatUnits(amount, token.decimals)} ${token.symbol}`;

function describeWidget(widget: Widget): string {
  switch (widget.type) {
    case "price_chart":
      return `${widget.token.symbol} ${widget.range}: $${widget.priceUsd} (${widget.changePct.toFixed(2)}%), high $${widget.highUsd}, low $${widget.lowUsd}, ${widget.series.length} points`;
    case "token":
      return `${widget.token.symbol} $${widget.priceUsd}, ${widget.verified ? "verified" : "unverified"}; ${widget.notes.join(" ")}`;
    case "news":
      return widget.items.map((item) => `\n      - ${item.title} (${item.publisher})${item.imageUrl ? " [image]" : ""}`).join("");
    case "sources":
      return widget.items.map((item) => `\n      - ${item.title} ${item.url}`).join("");
    case "portfolio":
      return `$${widget.portfolio.totalUsd.toFixed(2)}: ${widget.portfolio.holdings.map(money).join(", ")}`;
    case "allowance":
      return `${money({ token: widget.allowance.token, amount: widget.allowance.remaining })} left of ${money({ token: widget.allowance.token, amount: widget.allowance.periodLimit })}`;
    case "swap_quote":
      return `${money(widget.sell)} → ${money(widget.buy)} via ${widget.route}${widget.fee ? `, Lune fee ${money(widget.fee)} (${(widget.feeBps ?? 0) / 100}%)` : ""}`;
    case "tx_result":
      return `${widget.status}${widget.blockedByChain ? " (blocked by chain)" : ""} ${widget.amount ? money(widget.amount) : ""} ${widget.error ?? widget.signature.slice(0, 12)}`;
    case "blocked":
      return `blocked by Lune (${widget.reason})${widget.amount ? ` ${money(widget.amount)}` : ""}`;
    case "approval_request":
      return `${widget.approval.payload.kind}: ${widget.approval.reason}`;
    case "simulation":
      return `${widget.title}: ${widget.simulation.changes.map((change) => money({ token: change.token, amount: change.delta })).join(", ")}${widget.simulation.warnings.map((warning) => ` ! ${warning.message}`).join("")}`;
    case "rule":
      return `${widget.rule.name} [${widget.rule.status}]`;
  }
}

/** Prints events as they arrive; `streaming` tracks whether the cursor sits at the end of unfinished answer text. */
function printer(showThinking: boolean): (event: AgentEvent) => void {
  let streaming = false;
  let thinking = false;
  const line = (text: string): void => {
    if (streaming || thinking) process.stdout.write("\n");
    streaming = thinking = false;
    console.log(text);
  };
  return (event) => {
    switch (event.type) {
      case "user_message":
        return line(
          `\n${event.rule === undefined ? "you" : `rule "${event.rule}"`}> ${event.voice ? `[voice ${(event.voice.durationMs / 1000).toFixed(1)}s, ${event.voice.peaks.length} peaks] ` : ""}${event.text}${event.context ? `  [selection from ${event.context.title ?? event.context.url ?? "a page"}]` : ""}${event.runId ? dim("  (queued behind the run in flight)") : ""}`,
        );
      case "user_message_delivered":
        return line(dim(`  (message #${event.messageSeq} handed to the model)`));
      case "run_started":
      case "run_resumed":
        return line(dim(`· ${event.type.replace("_", " ")} ${event.at.slice(11, 23)}`));
      case "reasoning_delta":
        if (!showThinking) return;
        if (!thinking) line("");
        thinking = true;
        return void process.stdout.write(dim(event.delta));
      case "text_delta":
        if (!streaming) line("");
        if (!streaming) process.stdout.write("lune> ");
        streaming = true;
        return void process.stdout.write(event.delta);
      case "assistant_message":
        if (event.interim) return line(dim("  (the text above was a progress note, not the answer)"));
        return streaming ? line("") : line(`lune> ${event.text}`);
      case "tool_started":
        return line(`  > ${event.label}${event.kind === "act" ? "  [act]" : ""}  ${dim(`${event.category ?? "?"}/${event.name}`)}`);
      case "tool_finished":
        return line(`  ${event.ok ? "=" : event.stopped ? "x" : "!"} ${event.summary ?? ""}${event.detail ? dim(`  (i) ${event.detail}`) : ""}`);
      case "widget":
        return line(`  [widget ${event.widget.type}] ${describeWidget(event.widget)}`);
      case "approval_required":
        return line(`  [approval required] ${event.approval.payload.kind}: ${event.approval.reason}`);
      case "approval_updated":
        return line(`  [approval ${event.approval.status}] ${event.approval.payload.kind}`);
      case "run_finished":
        return line(dim(`· run ${event.status}${event.error ? `: ${event.error}` : ""} ${event.at.slice(11, 23)}`));
    }
  };
}

const { values: flags, positionals: script } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string" },
    user: { type: "string" },
    inject: { type: "string", multiple: true },
    stop: { type: "string" },
    selection: { type: "string" },
    page: { type: "string" },
    title: { type: "string" },
    voice: { type: "string" },
    compact: { type: "boolean", default: false },
    history: { type: "boolean", default: false },
    thinking: { type: "boolean", default: false },
  },
});

const surface = flags.url ? httpSurface(flags.url) : await localSurface(flags.user);
const print = printer(flags.thinking);
const closed = new AbortController();
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
let running = false;
let lastEventAt = Date.now();
/** Called each time a run ends, so the scripted mode can wait for it. */
let runEnded: () => void = () => undefined;
/** Called when answer text streams in (used by `--stop text`). */
let answerStarted: () => void = () => undefined;

/** Prints the chat's events as they arrive: everything new, or with `--history` the chat from its beginning. */
async function follow(after: number): Promise<void> {
  for await (const event of surface.events(after, closed.signal)) {
    print(event);
    lastEventAt = Date.now();
    if (event.type === "text_delta") answerStarted();
    if (event.type === "run_started" || event.type === "run_resumed") running = true;
    if (event.type === "run_finished") {
      running = false;
      runEnded();
    }
  }
}
follow(flags.history ? 0 : await surface.open()).catch((error: unknown) => console.error("\nevent stream failed:", error));

/** `--selection` rides along with the first message only, like a selection in the extension. */
let selection: MessageContext | null = flags.selection ? { selection: flags.selection, url: flags.page, title: flags.title } : null;

async function say(text: string, voice?: SendMessageRequest["voice"]): Promise<void> {
  await surface.send({ text, context: selection, voice });
  selection = null;
}

/** A voice message from an audio file: transcribed and stored, then sent as its transcript with a made-up waveform. */
async function speak(path: string): Promise<void> {
  const heard = await surface.transcribe(Bun.file(path));
  console.log(dim(`  (heard ${(heard.durationMs / 1000).toFixed(1)}s, recording ${heard.audioId})`));
  await say(heard.transcript, { audioId: heard.audioId, peaks: Array.from({ length: 48 }, (_, index) => Math.abs(Math.sin(index / 3))) });
}

async function stop(): Promise<void> {
  console.log(dim(`  (stop requested: ${(await surface.interrupt()) ? "a run was live" : "nothing was running"})`));
}

const turns = [...(flags.voice ? [speak.bind(null, flags.voice)] : []), ...script.map((text) => () => say(text))];
if (turns.length > 0 || flags.compact) {
  // Scripted: timed extras fire relative to the first message.
  let scheduled = 0;
  const later = (seconds: number, action: () => Promise<void>): void => {
    scheduled++;
    setTimeout(() => void action().finally(() => scheduled--), seconds * 1000);
  };
  for (const entry of flags.inject ?? []) {
    const [seconds, ...text] = entry.split(":");
    later(Number(seconds), () => say(text.join(":")));
  }
  if (flags.stop === "text") {
    scheduled++;
    answerStarted = () => {
      answerStarted = () => undefined;
      void stop().finally(() => scheduled--);
    };
  } else if (flags.stop) later(Number(flags.stop), stop);
  for (const turn of turns) {
    const ended = new Promise<void>((resolve) => (runEnded = resolve));
    await turn();
    await ended;
  }
  // A message sent late may still start one more run: leave once everything has been quiet for a moment.
  while (turns.length > 0 && (running || scheduled > 0 || Date.now() - lastEventAt < 1500)) await sleep(200);
  await surface.settled();
  if (flags.compact) console.log(`\n${dim("summary in the system prompt:")}\n${(await surface.compact()) ?? dim("(none)")}`);
  closed.abort();
  process.exit(0);
}

console.log(dim("Ask Lune. Type while it works to add a message. /stop  /quit"));
for await (const input of createInterface({ input: process.stdin })) {
  const text = input.trim();
  if (text === "/quit") break;
  if (text === "/stop") await stop();
  else if (text !== "") await say(text);
}
closed.abort();
process.exit(0);
