import type { EventListener, Json, RunEvent } from "@forceps/lockgate-core";
import {
  type Attributes,
  context,
  type Span,
  SpanStatusCode,
  type Tracer,
  trace,
} from "@opentelemetry/api";

export interface OtelListenerOptions {
  /** Defaults to the tracer named "lockgate" of the global tracer provider. */
  tracer?: Tracer;
  /**
   * Also record tool inputs, tool outputs and the run's value as span attributes.
   * Off by default: they often hold user data, and traces usually go to a shared backend.
   */
  recordValues?: boolean;
}

/**
 * Sends every run to OpenTelemetry as it happens: a `lockgate.run` span for each run,
 * with a child span for each tool call and the policy's decision on it.
 * Pass it as `onEvent`. The run span's parent is the span active when the run starts.
 */
export function otelListener(options: OtelListenerOptions = {}): EventListener {
  const tracer = options.tracer ?? trace.getTracer("lockgate");
  const runs = new Map<string, Span>();
  const calls = new Map<string, Span>();
  const callKey = (event: RunEvent, callId: string) => `${event.runId}/${callId}`;
  const valueAttribute = (key: string, value: Json): Attributes =>
    options.recordValues ? { [key]: JSON.stringify(value) } : {};

  function startRun(event: RunEvent, attributes: Attributes): void {
    const span = tracer.startSpan("lockgate.run", { startTime: timeOf(event), attributes });
    runs.set(event.runId, span);
  }

  function callSpan(event: RunEvent, callId: string, tool: string | undefined): Span {
    const open = calls.get(callKey(event, callId));
    if (open !== undefined) return open;
    const run = runs.get(event.runId);
    const parent = run ? trace.setSpan(context.active(), run) : context.active();
    const span = tracer.startSpan(
      `lockgate.tool ${tool ?? callId}`,
      {
        startTime: timeOf(event),
        attributes: { "lockgate.call_id": callId, ...(tool && { "lockgate.tool": tool }) },
      },
      parent,
    );
    calls.set(callKey(event, callId), span);
    return span;
  }

  function endCall(event: RunEvent, callId: string, error?: string): void {
    const span = calls.get(callKey(event, callId));
    if (span === undefined) return;
    if (error !== undefined) span.setStatus({ code: SpanStatusCode.ERROR, message: error });
    span.end(timeOf(event));
    calls.delete(callKey(event, callId));
  }

  function endRun(event: RunEvent, status: string, error?: string): void {
    for (const [key, span] of calls) {
      if (!key.startsWith(`${event.runId}/`)) continue;
      span.end(timeOf(event));
      calls.delete(key);
    }
    const span = runs.get(event.runId);
    if (span === undefined) return;
    span.setAttribute("lockgate.status", status);
    if (error !== undefined) span.setStatus({ code: SpanStatusCode.ERROR, message: error });
    span.end(timeOf(event));
    runs.delete(event.runId);
  }

  return (event) => {
    switch (event.type) {
      case "run.started":
        return startRun(event, {
          "lockgate.run_id": event.runId,
          "lockgate.executor": event.executor,
          "lockgate.isolation": event.capabilities.isolation,
        });
      case "run.resumed":
        startRun(event, { "lockgate.run_id": event.runId, "lockgate.resumed": true });
        callSpan(event, event.callId, undefined).setAttribute("lockgate.answer", event.answer.kind);
        return;
      case "compile.rejected":
        runs.get(event.runId)?.addEvent("lockgate.compile_rejected", {
          "lockgate.diagnostics": event.diagnostics.map((diagnostic) => diagnostic.message),
        });
        return;
      case "tool.requested":
        callSpan(event, event.callId, event.tool).setAttributes(
          valueAttribute("lockgate.input", event.input),
        );
        return;
      case "policy.decided": {
        const { decision } = event;
        callSpan(event, event.callId, undefined).setAttributes({
          "lockgate.policy.verdict": decision.kind,
          "lockgate.policy.rule": decision.rule,
        });
        if (decision.kind === "deny") endCall(event, event.callId, decision.reason);
        return;
      }
      case "quota.charged":
      case "quota.exceeded":
        callSpan(event, event.callId, undefined).addEvent(`lockgate.${event.type}`, {
          "lockgate.quota": event.quota,
          "lockgate.quota.units": event.units,
          "lockgate.quota.used": event.used,
          "lockgate.quota.max": event.max,
          "lockgate.quota.resets_at": event.resetsAt,
        });
        return;
      case "tool.completed":
        calls
          .get(callKey(event, event.callId))
          ?.setAttributes(valueAttribute("lockgate.output", event.output));
        return endCall(event, event.callId);
      case "tool.failed":
        return endCall(event, event.callId, event.message);
      case "tool.simulated":
        calls.get(callKey(event, event.callId))?.setAttributes({
          "lockgate.simulated": true,
          ...valueAttribute("lockgate.output", event.output),
        });
        return endCall(event, event.callId);
      case "plan.applied":
        runs.get(event.runId)?.setAttributes({
          "lockgate.plan.run_id": event.planRunId,
          "lockgate.plan.changes": event.changes,
        });
        return;
      case "sandbox.log":
        runs.get(event.runId)?.addEvent(`console.${event.level}`, { message: event.message });
        return;
      case "run.suspended":
        return endRun(event, "suspended");
      case "run.completed":
        runs.get(event.runId)?.setAttributes(valueAttribute("lockgate.value", event.value));
        return endRun(event, "completed");
      case "run.planned":
        runs.get(event.runId)?.setAttributes({
          "lockgate.planned_changes": event.changes.length,
          ...valueAttribute("lockgate.value", event.value),
        });
        return endRun(event, "planned");
      case "run.failed":
        return endRun(event, "failed", event.error.message);
    }
  };
}

function timeOf(event: RunEvent): Date {
  return new Date(event.at);
}
