import {
  codeMode,
  createRegistry,
  defaultPolicy,
  deny,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { SpanStatusCode } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  type ReadableSpan,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { describe, expect, it } from "vitest";
import { type OtelListenerOptions, otelListener } from "./otel-listener.js";

function tool(name: string, effects: ToolDescriptor["effects"]): ToolDescriptor {
  return {
    name,
    description: "",
    input: { type: "object" },
    effects,
    effectsSource: "declared",
    invoke: async () => {
      if (name === "crm.sync") throw new Error("CRM is offline");
      return { customer: "acme" };
    },
  };
}

async function traced(options: Omit<OtelListenerOptions, "tracer"> = {}) {
  const exporter = new InMemorySpanExporter();
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
  const code = codeMode({
    registry: await createRegistry([
      tool("crm.find", "read"),
      tool("crm.sync", "read"),
      tool("crm.archive", "write"),
      tool("crm.purge", "destructive"),
    ]),
    executor: fakeExecutor(),
    policy: [deny("crm.purge", { reason: "Never purge." }), ...defaultPolicy()],
    onEvent: otelListener({ ...options, tracer: provider.getTracer("test") }),
  });
  const spans = () => exporter.getFinishedSpans();
  const named = (name: string): ReadableSpan => {
    const span = spans().find((candidate) => candidate.name === name);
    if (span === undefined) throw new Error(`No span ${name} in ${spans().map((s) => s.name)}`);
    return span;
  };
  return { code, spans, named };
}

describe("otelListener", () => {
  it("makes a run span with a child span for each tool call", async () => {
    const { code, named } = await traced();

    const result = await code.execute({ code: "return await codemode.crm.find({});" });

    const run = named("lockgate.run");
    const call = named("lockgate.tool crm.find");
    expect(run.attributes).toMatchObject({
      "lockgate.run_id": result.journal.runId,
      "lockgate.executor": "fake",
      "lockgate.status": "completed",
    });
    expect(call.parentSpanContext?.spanId).toBe(run.spanContext().spanId);
    expect(call.attributes).toMatchObject({
      "lockgate.tool": "crm.find",
      "lockgate.policy.verdict": "allow",
      "lockgate.policy.rule": "allow-read",
    });
  });

  it("keeps inputs, outputs and the value out of the trace unless asked", async () => {
    const quiet = await traced();
    await quiet.code.execute({ code: "return await codemode.crm.find({ id: 'secret' });" });
    const loud = await traced({ recordValues: true });
    await loud.code.execute({ code: "return await codemode.crm.find({ id: 'secret' });" });

    expect(JSON.stringify(quiet.spans().map((span) => span.attributes))).not.toContain("secret");
    expect(loud.named("lockgate.tool crm.find").attributes).toMatchObject({
      "lockgate.input": '{"id":"secret"}',
      "lockgate.output": '{"customer":"acme"}',
    });
    expect(loud.named("lockgate.run").attributes["lockgate.value"]).toBe('{"customer":"acme"}');
  });

  it("marks a denied call, a failed tool and a failed run as errors", async () => {
    const { code, named } = await traced();

    await code.execute({
      code: `
        try { await codemode.crm.purge({}); } catch {}
        try { await codemode.crm.sync({}); } catch {}
        throw new Error("gave up");
      `,
    });

    expect(named("lockgate.tool crm.purge").status).toEqual({
      code: SpanStatusCode.ERROR,
      message: "Never purge.",
    });
    expect(named("lockgate.tool crm.sync").status).toMatchObject({
      code: SpanStatusCode.ERROR,
      message: expect.stringContaining("CRM is offline"),
    });
    expect(named("lockgate.run").status).toMatchObject({ code: SpanStatusCode.ERROR });
  });

  it("ends the run span at a pause and starts another when the run resumes", async () => {
    const { code, spans } = await traced();

    const suspended = await code.execute({ code: "return await codemode.crm.archive({});" });
    const afterPause = spans().map((span) => span.name);
    await code.resume(suspended.journal, { kind: "allow" });

    expect(afterPause).toEqual(["lockgate.tool crm.archive", "lockgate.run"]);
    const runs = spans().filter((span) => span.name === "lockgate.run");
    expect(runs.map((span) => span.attributes["lockgate.status"])).toEqual([
      "suspended",
      "completed",
    ]);
    expect(runs[1]?.attributes["lockgate.resumed"]).toBe(true);
    const resumedCall = spans().at(-2);
    expect(resumedCall?.attributes).toMatchObject({
      "lockgate.answer": "allow",
      "lockgate.policy.rule": "host-answer",
    });
  });
});
