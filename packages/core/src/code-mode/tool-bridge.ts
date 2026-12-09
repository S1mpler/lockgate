import type { Bridge, BridgeRequest, BridgeResponse, ToolCall } from "../bridge/protocol.js";
import type { CallContext, ToolDescriptor, TraceContext } from "../descriptor/descriptor.js";
import { labelsField, labelsOfEvent } from "../journal/labels.js";
import type { Recorder } from "../journal/recorder.js";
import { byteLength, type Json, toJson } from "../json.js";
import { APPROVED_PLAN, type PlanApprovals, type PlannedChange } from "../plan/plan.js";
import { type Decision, decide, HOST_ANSWER, type Policy } from "../policy/policy.js";
import { chargeQuotas, type QuotaCheck } from "../quota/charge-quotas.js";
import type { ToolRegistry } from "../registry/registry.js";
import { fillNulls } from "../typegen/nullable-inputs.js";
import type { PendingCall } from "./code-mode.js";
import { denialMessage, type Replay } from "./replay.js";

export interface ToolBridgeOptions {
  registry: ToolRegistry;
  policy: Policy;
  recorder: Recorder;
  quotas: QuotaCheck;
  maxToolCalls: number;
  maxToolOutputBytes: number;
  signal: AbortSignal;
  context: unknown;
  traceContext: TraceContext | undefined;
  replay: Replay | undefined;
  mode: BridgeMode;
  /** Gives `null` to the required properties a script leaves out and the tool lets be null. */
  fillNullInputs: boolean;
}

/**
 * A real run makes every call the policy allows, and with an approved plan also the calls in it.
 * A dry run makes the reads and only simulates the writes.
 */
export type BridgeMode =
  | { kind: "run"; approvals: PlanApprovals | undefined }
  | { kind: "dry-run" };

const SUSPEND: BridgeResponse = { status: "suspend" };

/**
 * The host side of the sandbox boundary for one run.
 * Every tool call passes here: it is recorded, decided by the policy and only then invoked.
 * On a resumed run, calls the journal already answered get the recorded answer and do not run again.
 */
export class ToolBridge {
  /** The call that waits for a human, when the run stopped for one. */
  suspendedCall: PendingCall | undefined;
  /** Set when a resumed script asks for something other than what the journal recorded. */
  divergence: string | undefined;
  /** The writes a dry run simulated, in the order the script made them. */
  readonly plannedChanges: PlannedChange[] = [];

  private callCount = 0;
  private readonly inFlight = new Set<Promise<BridgeResponse>>();
  private readonly recordedAnswers: RecordedAnswers | undefined;
  /**
   * Labels of all data the sandbox has received so far. A label is added before the output
   * reaches the script, so no call the script makes with that output can miss it.
   */
  private readonly labelsSeen: Set<string>;

  constructor(private readonly options: ToolBridgeOptions) {
    this.labelsSeen = new Set(startLabelsOf(options.recorder));
    const replay = options.replay;
    this.recordedAnswers =
      replay && new RecordedAnswers(replay, (callId) => this.see(replay.labels.get(callId) ?? []));
  }

  readonly bridge: Bridge = (request) => {
    const response = this.respond(request);
    this.inFlight.add(response);
    return response.finally(() => this.inFlight.delete(response));
  };

  /** Resolves when no tool call is still running in the host. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.inFlight]);
  }

  private get isStopping(): boolean {
    return this.suspendedCall !== undefined || this.divergence !== undefined;
  }

  private async respond(rawRequest: BridgeRequest): Promise<BridgeResponse> {
    if (this.isStopping) return SUSPEND;

    const request = { tool: rawRequest.tool, input: this.inputOf(rawRequest) };
    const callNumber = ++this.callCount;
    const callId = `call-${callNumber}`;
    const { replay, recorder } = this.options;

    const recorded = replay?.requests.get(callId);
    if (recorded === undefined) {
      recorder.record({ type: "tool.requested", callId, ...request });
    } else if (!isSameRequest(recorded, request)) {
      this.divergence = `Call ${callId} was ${describe(recorded)} before the pause and is ${describe(request)} now.`;
      return SUSPEND;
    } else {
      this.approvals?.take(recorded);
    }

    return this.recordedAnswers?.answer(callId) ?? this.handle(callId, callNumber, request);
  }

  /** The input as the journal, the policy and the tool get it. */
  private inputOf(request: BridgeRequest): Json {
    const input = toJson(request.input);
    const tool = this.options.fillNullInputs ? this.options.registry.get(request.tool) : undefined;
    return tool === undefined ? input : fillNulls(tool.input, input);
  }

  private async handle(
    callId: string,
    callNumber: number,
    request: BridgeRequest,
  ): Promise<BridgeResponse> {
    const tool = this.options.registry.get(request.tool);
    if (tool === undefined) return this.fail(callId, `Unknown tool "${request.tool}".`);
    if (callNumber > this.options.maxToolCalls) {
      return this.fail(
        callId,
        `The script made more than ${this.options.maxToolCalls} tool calls.`,
      );
    }

    const call: ToolCall = {
      callId,
      ...request,
      effects: tool.effects,
      effectsSource: tool.effectsSource,
      labelsSeen: [...this.labelsSeen].sort(),
    };
    const ctx = this.callContext(callId);
    const decision = this.approvedByPlan(call, await this.decisionFor(call, ctx));
    if (this.options.mode.kind === "dry-run") return this.dryRun(tool, call, ctx, decision);

    if (decision.kind === "ask") return this.suspendFor(call, decision);
    this.options.recorder.record({ type: "policy.decided", callId, decision });
    if (decision.kind === "deny") return { status: "error", message: denialMessage(decision) };
    return this.chargeAndInvoke(tool, call, ctx);
  }

  private async chargeAndInvoke(
    tool: ToolDescriptor,
    call: ToolCall,
    ctx: CallContext,
  ): Promise<BridgeResponse> {
    const refusal = await chargeQuotas(this.options.quotas, call, ctx);
    if (refusal !== undefined) return this.fail(call.callId, refusal);
    return this.invoke(tool, call, ctx);
  }

  private get approvals(): PlanApprovals | undefined {
    const { mode } = this.options;
    return mode.kind === "run" ? mode.approvals : undefined;
  }

  /** An approved plan answers the policy's questions about its changes. It never overrides a denial. */
  private approvedByPlan(call: ToolCall, decision: Decision): Decision {
    const isApproved = decision.kind === "ask" && this.approvals?.take(call) === true;
    return isApproved ? { kind: "allow", rule: APPROVED_PLAN } : decision;
  }

  /**
   * Reads run as in a real run, quotas included. Writes are only simulated, cost no quota,
   * and are collected as planned changes.
   */
  private async dryRun(
    tool: ToolDescriptor,
    call: ToolCall,
    ctx: CallContext,
    decision: Decision,
  ): Promise<BridgeResponse> {
    this.options.recorder.record({ type: "policy.decided", callId: call.callId, decision });
    if (decision.kind === "deny") return { status: "error", message: denialMessage(decision) };
    if (call.effects === "read") {
      return decision.kind === "allow"
        ? this.chargeAndInvoke(tool, call, ctx)
        : this.fail(
            call.callId,
            `${call.tool} reads, but the policy asks a person first, and a dry run asks nobody. Plan without it, or run the script for real.`,
          );
    }
    this.plannedChanges.push({ ...call, effects: call.effects, decision });
    return this.simulate(tool, call, ctx);
  }

  private async simulate(
    tool: ToolDescriptor,
    call: ToolCall,
    ctx: CallContext,
  ): Promise<BridgeResponse> {
    // A preview carries the same kind of data as the real output, so data-flow rules see it alike.
    const labels = tool.labels ?? [];
    try {
      const output = toJson((await tool.simulate?.(call.input, ctx)) ?? null);
      this.see(labels);
      this.options.recorder.record({
        type: "tool.simulated",
        callId: call.callId,
        output,
        ...labelsField(labels),
      });
      return { status: "ok", output };
    } catch (error) {
      this.see(labels);
      return this.fail(call.callId, messageOf(error), 0, labels);
    }
  }

  private decisionFor(call: ToolCall, ctx: CallContext): Promise<Decision> | Decision {
    const { replay, policy } = this.options;
    const isAnsweredByHuman = replay?.pendingCallId === call.callId;
    return isAnsweredByHuman ? { ...replay.answer, rule: HOST_ANSWER } : decide(policy, call, ctx);
  }

  private suspendFor(call: ToolCall, decision: Decision & { kind: "ask" }): BridgeResponse {
    const anotherCallAlreadyWaits = this.isStopping;
    if (!anotherCallAlreadyWaits) {
      this.options.recorder.record({ type: "policy.decided", callId: call.callId, decision });
      this.options.recorder.record({ type: "run.suspended", callId: call.callId });
      this.suspendedCall = { ...call, prompt: decision.prompt, rule: decision.rule };
    }
    return SUSPEND;
  }

  private async invoke(
    tool: ToolDescriptor,
    call: ToolCall,
    ctx: CallContext,
  ): Promise<BridgeResponse> {
    const startedAt = performance.now();
    const elapsed = () => Math.round(performance.now() - startedAt);
    const labels = tool.labels ?? [];
    try {
      const output = toJson(await tool.invoke(call.input, ctx));
      const tooLarge = this.tooLargeMessage(call, output);
      if (tooLarge !== undefined) return this.fail(call.callId, tooLarge, elapsed());
      this.see(labels);
      this.options.recorder.record({
        type: "tool.completed",
        callId: call.callId,
        output,
        durationMs: elapsed(),
        ...labelsField(labels),
      });
      return { status: "ok", output };
    } catch (error) {
      // The tool wrote the message, so it can carry the same data as its output.
      this.see(labels);
      return this.fail(call.callId, messageOf(error), elapsed(), labels);
    }
  }

  private see(labels: readonly string[]): void {
    for (const label of labels) this.labelsSeen.add(label);
  }

  private tooLargeMessage(call: ToolCall, output: Json): string | undefined {
    const size = byteLength(output);
    const limit = this.options.maxToolOutputBytes;
    if (size <= limit) return undefined;
    const alreadyChanged =
      call.effects === "read"
        ? ""
        : " Do not call it again for the output: its change is already made.";
    return `${call.tool} ran, but returned ${size} bytes and the limit for one tool output is ${limit}, so the output was dropped. Ask for less, for example with a filter or a smaller page.${alreadyChanged}`;
  }

  private fail(
    callId: string,
    message: string,
    durationMs = 0,
    labels: readonly string[] = [],
  ): BridgeResponse {
    this.options.recorder.record({
      type: "tool.failed",
      callId,
      message,
      durationMs,
      ...labelsField(labels),
    });
    return { status: "error", message };
  }

  private callContext(callId: string): CallContext {
    const { recorder, signal, context, traceContext } = this.options;
    return {
      runId: recorder.journal.runId,
      callId,
      idempotencyKey: `${recorder.journal.runId}/${callId}`,
      signal,
      context,
      ...(traceContext && { traceContext }),
    };
  }
}

/**
 * Gives a resumed script the answers its calls got before the pause, in the order they arrived then.
 * Answered all at once, parallel calls could finish in another order,
 * and the script would make its next calls in another order too.
 */
class RecordedAnswers {
  private next = 0;
  private readonly waiting = new Map<string, (response: BridgeResponse) => void>();

  constructor(
    private readonly replay: Replay,
    private readonly onAnswer: (callId: string) => void,
  ) {}

  /** Nothing when the call was not answered before the pause. */
  answer(callId: string): Promise<BridgeResponse> | undefined {
    if (!this.replay.responses.has(callId)) return undefined;
    const { promise, resolve } = Promise.withResolvers<BridgeResponse>();
    this.waiting.set(callId, resolve);
    this.releaseInOrder();
    return promise;
  }

  private releaseInOrder(): void {
    let callId = this.replay.answerOrder[this.next];
    while (callId !== undefined && this.waiting.has(callId)) {
      this.onAnswer(callId);
      this.waiting.get(callId)?.(this.replay.responses.get(callId) as BridgeResponse);
      this.waiting.delete(callId);
      callId = this.replay.answerOrder[++this.next];
    }
  }
}

function startLabelsOf(recorder: Recorder): readonly string[] {
  const started = recorder.journal.events.find((event) => event.type === "run.started");
  return started === undefined ? [] : labelsOfEvent(started);
}

function isSameRequest(a: BridgeRequest, b: BridgeRequest): boolean {
  return a.tool === b.tool && JSON.stringify(a.input) === JSON.stringify(b.input);
}

function describe(request: BridgeRequest): string {
  return `${request.tool}(${JSON.stringify(request.input)})`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
