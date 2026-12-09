import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

type CallOptions = MockLanguageModelV4["doStreamCalls"][number];
type StreamResult = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>;
type StreamPart = StreamResult["stream"] extends ReadableStream<infer Part> ? Part : never;

/** The script a real model writes for "Refund Globex's damaged orders", against the typed API in its prompt. */
const DEMO_SCRIPT = `const [globex] = await codemode.shop.findCustomers({ query: "globex" });
const orders = await codemode.shop.listOrders({ customerId: globex.id });
const damaged = orders.filter((order) => order.issue === "damaged" && order.status === "delivered");
const refunds = [];
for (const order of damaged) {
  refunds.push(await codemode.shop.refundOrder({ orderId: order.id, reason: "Arrived damaged" }));
}
return { customer: globex.name, refunds };`;

/**
 * A stand-in for a real model, so the app runs without an API key. Whatever you ask,
 * it does what a real model does for "Refund Globex's damaged orders": one call to the
 * `code` tool with a script, then a reply about what the script returned.
 */
export function scriptedModel(): MockLanguageModelV4 {
  let calls = 0;
  return new MockLanguageModelV4({
    provider: "offline",
    modelId: "scripted-demo",
    doStream: async (options) => {
      calls += 1;
      const result = lastToolResult(options);
      const parts = result === undefined ? callCodeTool(`call-${calls}`) : reply(result);
      return { stream: simulateReadableStream({ chunks: parts, chunkDelayInMs: 15 }) };
    },
  });
}

function callCodeTool(toolCallId: string): StreamPart[] {
  return [
    ...text("I will look up Globex's orders and refund the damaged ones in one script."),
    {
      type: "tool-call",
      toolCallId,
      toolName: "code",
      input: JSON.stringify({ code: DEMO_SCRIPT }),
    },
    finish("tool-calls"),
  ];
}

function reply(result: ToolResult): StreamPart[] {
  const content = result.failed
    ? `The script stopped with an error:\n${result.text}`
    : `Done. The script returned:\n${result.text}`;
  return [...text(content), finish("stop")];
}

interface ToolResult {
  failed: boolean;
  text: string;
}

function lastToolResult(options: CallOptions): ToolResult | undefined {
  const last = options.prompt.at(-1);
  if (last?.role !== "tool") return undefined;
  const result = last.content.find((part) => part.type === "tool-result");
  if (result === undefined || !("value" in result.output)) return undefined;
  const { type, value } = result.output;
  const failed = type === "error-text" || type === "error-json";
  return { failed, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) };
}

function text(content: string): StreamPart[] {
  const id = "text-1";
  const words = content.split(/(?<= )/);
  return [
    { type: "text-start", id },
    ...words.map((delta): StreamPart => ({ type: "text-delta", id, delta })),
    { type: "text-end", id },
  ];
}

function finish(reason: "stop" | "tool-calls"): StreamPart {
  return {
    type: "finish",
    finishReason: { unified: reason, raw: reason },
    usage: {
      inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 0, text: 0, reasoning: 0 },
    },
  };
}
