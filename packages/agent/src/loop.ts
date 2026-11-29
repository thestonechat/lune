/**
 * The run loop. A run is driven one step at a time, and every step is derived from the stored transcript and
 * persisted before the next begins:
 *
 *   unanswered tool calls → run them (each result stored as it completes)
 *   otherwise             → SAFE POINT: hand over user messages that arrived meanwhile, then call the model or finish
 *
 * A run with a rule's message in it (the daily brief) only reads: it gets no acting tools (transcript.ts `toolsFor`)
 * and takes no further messages, so what the user writes meanwhile is answered by the next run, which can act.
 * A rule's message is in turn only ever the first message of a run (`deliverThrough`): it never joins the user's run.
 *
 * So a run survives its driver: after a crash or a serverless timeout any instance takes the lease over and
 * continues from the transcript. Stop (interrupt) aborts the model stream, answers open tool calls with
 * "Interrupted" and ends the run; messages still waiting then start the next run.
 */
import { aiConfig } from "@lune/core/ai";
import { maybeCompact } from "./compaction";
import { deliverMessages, waitingMessages } from "./delivery";
import { type RunEndStatus, runFinished } from "./events";
import { trackRun } from "./hub";
import { errorMessage } from "./json";
import { chatCompletion } from "./model";
import { systemPrompt } from "./prompt";
import { EventSink } from "./sink";
import {
  appendAssistantMessage,
  appendToolResult,
  type DrivenRun,
  findLiveRun,
  finishRun,
  getUser,
  heartbeat,
  LeaseLostError,
  loadApprovals,
  loadSummary,
  loadTranscript,
  recordUsage,
  startRun,
  takeOverRun,
} from "./store";
import { tools as allTools } from "./tools";
import { type AgentTool, executeTool, INTERRUPTED, prepareCall, wireTools } from "./tools/registry";
import { deliverThrough, determineStep, saidByUser, standingNote, type Step, type ToolCall, toolsFor, toWire, type TranscriptMessage, turnsInRun, turnsSinceUser } from "./transcript";
import { wallet as defaultWallet, type WalletProvider } from "./wallet";

/** What a run works with. Tests and other surfaces pass their own. */
export interface AgentDeps {
  tools: readonly AgentTool[];
  wallet: WalletProvider;
}
export const defaultDeps: AgentDeps = { tools: allTools, wallet: defaultWallet };

const HEARTBEAT_MS = 2_000;
/** Model turns that may use tools per user message. After that, tool calls are refused and the model has to answer. */
const MAX_TOOL_TURNS = 8;
const TOOL_BUDGET_SPENT = "Not run: you have used all your tool calls for this message. Answer the user now with what you already have.";
/**
 * Model turns after which a run takes no more messages: they start the next run. A message that joins a run brings
 * its own MAX_TOOL_TURNS, so without this a run could be kept going for as long as messages keep coming.
 */
const MAX_RUN_TURNS = 24;
/** A call an earlier run made and never answered (that run failed) is not carried out by the run that finds it. */
const LEFT_OPEN =
  "Not run: an earlier run made this call, failed, and left it open. If it was a payment, a swap or a rule, it may or may not have gone through: " +
  "check the wallet history before trying it again.";
/** Runs one kick may drive back to back (each needs a new user message to exist). */
const MAX_RUNS_PER_KICK = 5;

interface RunEnd {
  status: RunEndStatus;
  outputText: string | null;
  error: string | null;
}

interface RunContext {
  run: DrivenRun;
  sink: EventSink;
  /** The user's stop button (or the lease being lost). */
  stop: AbortSignal;
  deps: AgentDeps;
  /** Size of the last prompt sent to the model: what compaction goes by. */
  prompt: { tokens: number | null };
}

/**
 * Makes sure the conversation is being worked on, and returns when there is nothing left to do: drives its
 * orphaned run, or starts a run if user messages are waiting, and repeats while new messages keep arriving.
 * Returns at once if another driver is alive. Safe to call from anywhere, any number of times.
 *
 * Call it AFTER storing a user message. A message is then never left behind: either this call starts a run for
 * it, or a live driver exists, and that driver looks for waiting messages again after its run has ended.
 *
 * Once nothing is left to answer, it compacts the transcript if the last prompt had grown too big.
 */
export async function driveConversation(conversationId: string, deps: AgentDeps = defaultDeps): Promise<void> {
  const driverId = crypto.randomUUID();
  let contextTokens: number | null = null;
  for (let round = 0; round < MAX_RUNS_PER_KICK; round++) {
    const live = await findLiveRun(conversationId);
    if (live && !live.orphaned) return;
    const run = live ? await takeOverRun(live.id, driverId) : await startRun(conversationId, aiConfig().model, driverId);
    if (!run) break;
    contextTokens = (await driveRun(run, live !== null, deps)) ?? contextTokens;
  }
  await maybeCompact(conversationId, contextTokens);
}

/** Drives one run to its end. Returns the size of its last prompt in tokens, if it called the model. */
async function driveRun(run: DrivenRun, resumed: boolean, deps: AgentDeps): Promise<number | null> {
  const prompt: RunContext["prompt"] = { tokens: null };
  const sink = new EventSink(run.conversationId, run.id);
  const controller = new AbortController();
  let leaseLost = false;
  const beat = async (): Promise<void> => {
    const state = await heartbeat(run);
    if (state === "ok") return;
    leaseLost = state === "lost";
    controller.abort();
  };
  const untrack = trackRun(run.id, controller);
  // A heartbeat that fails to reach the database is simply retried on the next tick.
  const timer = setInterval(() => void beat().catch(() => undefined), HEARTBEAT_MS);

  let end: RunEnd;
  try {
    sink.emit({ type: resumed ? "run_resumed" : "run_started" });
    // A stop requested while nobody was driving is honoured before any work is done.
    if (resumed) await beat();
    end = await runSteps({ run, sink, stop: controller.signal, deps, prompt });
  } catch (error) {
    leaseLost ||= error instanceof LeaseLostError;
    // What went wrong goes to the server's log and onto the run's record; the chat gets one plain sentence (`runFinished`).
    if (!leaseLost) console.error(`agent run ${run.id} failed`, error);
    end = { status: "failed", outputText: null, error: errorMessage(error) };
  } finally {
    clearInterval(timer);
    untrack();
  }
  // Another instance owns the run now: leave without a trace.
  if (leaseLost) return null;
  sink.emit(runFinished(end.status));
  // The event goes first: if this process dies in between, the run is still "running" and gets picked up again.
  await sink.flush();
  await finishRun(run, end);
  return prompt.tokens;
}

const interrupted = (outputText: string | null): RunEnd => ({ status: "interrupted", outputText, error: null });

async function runSteps(context: RunContext): Promise<RunEnd> {
  const { run, sink, stop, deps } = context;
  const user = await getUser(run.userId);
  let emptyTurns = 0;
  /** The progress note of the model's latest tool calls, as this driver put it in the chat: there it can become the answer in place. */
  let note: { messageId: string; text: string } | null = null;

  for (;;) {
    const transcript = await loadTranscript(run.conversationId);
    const step = determineStep(transcript);
    const answer = lastAnswer(transcript, run.id);

    if (step.kind === "run_tools") {
      await runTools(context, step, transcript);
      continue;
    }
    if (stop.aborted) return interrupted(answer);

    // Safe point: no tool call is open, so user messages that arrived meanwhile can join the transcript.
    const waiting = turnsInRun(transcript, run.id) >= MAX_RUN_TURNS ? [] : await waitingMessages(run.conversationId);
    const through = deliverThrough(transcript, run.id, waiting);
    const delivered = through === null ? [] : await deliverMessages(run, through);
    if (delivered.length > 0) {
      for (const messageSeq of delivered) sink.emit({ type: "user_message_delivered", messageSeq });
      continue;
    }
    if (step.kind === "settled") return { status: "completed", outputText: answer, error: null };

    if (turnsSinceUser(transcript) >= MAX_TOOL_TURNS + 2) throw new Error("The agent kept calling tools without answering.");
    const messageId = crypto.randomUUID();
    // The summary is read after the transcript: if a compaction lands in between, the model sees a stretch twice, never not at all.
    const [approvals, { summary }] = await Promise.all([loadApprovals(run.conversationId), loadSummary(run.conversationId)]);
    const messages = toWire(systemPrompt({ user, now: new Date(), approvals, summary }), transcript, run.id);
    const turn = await chatCompletion({
      messages,
      tools: wireTools(toolsFor(transcript, run.id, deps.tools)),
      signal: stop,
      onText: (delta) => sink.emit({ type: "text_delta", messageId, delta }),
      onReasoning: (delta) => sink.emit({ type: "reasoning_delta", delta }),
    });
    await recordUsage(run.id, turn.usage, turn.provider);
    context.prompt.tokens = turn.usage?.promptTokens ?? Math.ceil(JSON.stringify(messages).length / 4);

    if (turn.interrupted) {
      // Keep what the user already saw, so the next turn knows where the answer broke off.
      if (turn.content !== null) {
        await appendAssistantMessage(run, turn.content, []);
        sink.emit({ type: "assistant_message", messageId, text: turn.content, interim: false });
      }
      return interrupted(turn.content ?? answer);
    }
    if (turn.content === null && turn.toolCalls.length === 0) {
      if (++emptyTurns <= 1) continue;
      // Nothing more to say after its tools: what it said alongside them stands as the answer. Read from the
      // transcript, so an older note is never taken for it, and a driver that took the run over finds it too.
      const said = standingNote(transcript, run.id);
      if (said === null) throw new Error("The model returned an empty answer.");
      sink.emit({ type: "assistant_message", messageId: note?.text === said ? note.messageId : messageId, text: said, interim: false });
      return { status: "completed", outputText: said, error: null };
    }
    // Providers don't guarantee unique tool call ids across turns; ours double as UI ids and idempotency keys.
    const toolCalls = turn.toolCalls.map((call): ToolCall => ({ ...call, id: `call_${crypto.randomUUID().replaceAll("-", "")}` }));
    await appendAssistantMessage(run, turn.content, toolCalls);
    emptyTurns = 0;
    // Text that comes with tool calls is a progress note; the answer is the text of a turn without them.
    note = turn.content !== null && toolCalls.length > 0 ? { messageId, text: turn.content } : null;
    if (turn.content !== null) sink.emit({ type: "assistant_message", messageId, text: turn.content, interim: note !== null });
  }
}

/** The last thing the assistant said in this run. */
function lastAnswer(transcript: readonly TranscriptMessage[], runId: string): string | null {
  for (let index = transcript.length - 1; index >= 0; index--) {
    const message = transcript[index];
    if (message?.runId !== runId) break;
    if (message.role === "assistant" && message.content !== null) return message.content;
  }
  return null;
}

/**
 * Answers every open tool call. Read-only batches run in parallel; a batch with an acting tool runs in the
 * model's order, one at a time. After a stop, calls that have not started are answered with "Interrupted".
 * Calls another run left open are answered, never run: that run failed and told the user so, and what it was about
 * to do is not carried out unasked by whatever run comes next (a brief, which only reads, least of all).
 */
async function runTools(context: RunContext, step: Extract<Step, { kind: "run_tools" }>, transcript: readonly TranscriptMessage[]): Promise<void> {
  const { run, sink, stop, deps } = context;
  const leftOpen = step.runId !== run.id;
  const overBudget = turnsSinceUser(transcript) > MAX_TOOL_TURNS;
  const toolOutputs = transcript.flatMap((message) => (message.role === "tool" ? [message.content] : []));
  const userTexts = saidByUser(transcript);
  const tools = toolsFor(transcript, run.id, deps.tools);
  const batch = step.calls.map((call) => ({ call, prepared: prepareCall(tools, call) }));

  const answer = async ({ call, prepared }: (typeof batch)[number]): Promise<void> => {
    if (leftOpen) return appendToolResult(run, call, LEFT_OPEN);
    if (overBudget) return appendToolResult(run, call, TOOL_BUDGET_SPENT);
    // The model's mistake, not something the user needs to watch: the error goes back to the model only.
    if (!prepared.ok) return appendToolResult(run, call, prepared.error);
    if (stop.aborted) return appendToolResult(run, call, INTERRUPTED);

    const { name, kind, category } = prepared.tool;
    sink.emit({ type: "tool_started", toolCallId: call.id, name, label: prepared.label, kind, category });
    let widgets = 0;
    const outcome = await executeTool(
      prepared,
      {
        userId: run.userId,
        conversationId: run.conversationId,
        runId: run.id,
        toolCallId: call.id,
        wallet: deps.wallet,
        toolOutputs,
        userTexts,
        approvals: () => loadApprovals(run.conversationId),
        show: (widget, id) => sink.emit({ type: "widget", widgetId: id ?? `${call.id}:${widgets++}`, widget }),
        requestApproval: (approval) => sink.emit({ type: "approval_required", approval }),
      },
      stop,
    );
    await appendToolResult(run, call, outcome.content);
    sink.emit({
      type: "tool_finished",
      toolCallId: call.id,
      ok: outcome.ok,
      stopped: outcome.stopped,
      summary: outcome.summary,
      ...(outcome.detail === null ? {} : { detail: outcome.detail }),
    });
  };

  if (batch.every(({ prepared }) => !prepared.ok || prepared.tool.kind === "read")) {
    // Wait for all of them even if one fails to store its result, so nothing keeps writing after the run ends.
    const settled = await Promise.allSettled(batch.map(answer));
    const failed = settled.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  } else {
    for (const entry of batch) await answer(entry);
  }
}
