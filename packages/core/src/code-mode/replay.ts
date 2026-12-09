import type { BridgeRequest, BridgeResponse } from "../bridge/protocol.js";
import {
  isReadableJournalVersion,
  JOURNAL_FORMAT_VERSION,
  type Journal,
  type RunEvent,
} from "../journal/events.js";
import { labelsOfEvent } from "../journal/labels.js";
import type { Answer, Decision } from "../policy/policy.js";

/** What an earlier part of a run already did, read from its journal. */
export interface Replay {
  code: string;
  requests: ReadonlyMap<string, BridgeRequest>;
  responses: ReadonlyMap<string, BridgeResponse>;
  /** Ids of the answered calls, in the order their answers arrived before the pause. */
  answerOrder: readonly string[];
  /** The labels the host gave the run when it started. */
  startLabels: readonly string[];
  /** The labels each answered call added, by call id. */
  labels: ReadonlyMap<string, readonly string[]>;
  /** The call that waits for a human, and the human's answer. */
  pendingCallId: string;
  /** Names this one pause of this run, so it can be resumed only once. */
  pauseId: string;
  answer: Answer;
}

export function denialMessage(decision: Decision & { kind: "deny" }): string {
  return `Denied by policy rule "${decision.rule}": ${decision.reason}`;
}

export function replayOf(journal: Journal, answer: Answer): Replay {
  if (!isReadableJournalVersion(journal.formatVersion)) {
    throw new Error(
      `Cannot resume a journal of format version ${journal.formatVersion}. This version reads versions 1 to ${JOURNAL_FORMAT_VERSION}.`,
    );
  }

  const requests = new Map<string, BridgeRequest>();
  const responses = new Map<string, BridgeResponse>();
  const answerOrder: string[] = [];
  const labels = new Map<string, readonly string[]>();
  for (const event of journal.events) {
    if (event.type === "tool.requested") {
      requests.set(event.callId, { tool: event.tool, input: event.input });
    }
    if (event.type === "tool.completed" || event.type === "tool.failed") {
      labels.set(event.callId, labelsOfEvent(event));
    }
    const response = recordedResponse(event);
    if (response !== undefined && "callId" in event) {
      responses.set(event.callId, response);
      answerOrder.push(event.callId);
    }
  }

  const pause = lastPause(journal, responses);
  return {
    code: startedCode(journal),
    requests,
    responses,
    answerOrder,
    startLabels: labelsOfEvent(startedEvent(journal)),
    labels,
    pendingCallId: pause.callId,
    pauseId: `${journal.runId}/${pause.seq}`,
    answer,
  };
}

function recordedResponse(event: RunEvent): BridgeResponse | undefined {
  switch (event.type) {
    case "tool.completed":
      return { status: "ok", output: event.output };
    case "tool.failed":
      return { status: "error", message: event.message };
    case "policy.decided":
      return event.decision.kind === "deny"
        ? { status: "error", message: denialMessage(event.decision) }
        : undefined;
    default:
      return undefined;
  }
}

function startedCode(journal: Journal): string {
  return startedEvent(journal).code;
}

function startedEvent(journal: Journal): RunEvent & { type: "run.started" } {
  const started = journal.events.find((event) => event.type === "run.started");
  if (started === undefined) throw new Error("The journal has no run.started event.");
  return started;
}

function lastPause(
  journal: Journal,
  responses: ReadonlyMap<string, BridgeResponse>,
): { callId: string; seq: number } {
  const suspended = journal.events.findLast((event) => event.type === "run.suspended");
  if (suspended === undefined || responses.has(suspended.callId)) {
    throw new Error("The journal has no tool call that waits for an answer.");
  }
  return suspended;
}
