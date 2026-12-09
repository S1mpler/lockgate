import Anthropic from "@anthropic-ai/sdk";
import { AIMessage } from "@langchain/core/messages";
import { fakeModel } from "@langchain/core/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  Agent,
  type Model,
  type ModelRequest,
  run,
  setTracingDisabled,
  Usage,
} from "@openai/agents";
import { generateText, stepCountIs } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { createAgent } from "langchain";
import OpenAI from "openai";
import type { ResponseInput } from "openai/resources/responses/responses";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { aiSdkTools } from "./ai-sdk.js";
import { anthropicTools } from "./anthropic.js";
import {
  type CodeResult,
  codeMode,
  createRegistry,
  defaultRules,
  resumeCall,
  startCall,
  type ToolDescriptor,
} from "./index.js";
import { langchainTools } from "./langchain.js";
import { mcp } from "./mcp.js";
import { mcpServer } from "./mcp-server.js";
import { openaiTools } from "./openai.js";
import { openaiAgentsTools } from "./openai-agents.js";
import { quickjs } from "./quickjs.js";

const INVOICES = [
  { customerId: "acme", amount: 7_000, status: "overdue" },
  { customerId: "acme", amount: 5_000, status: "overdue" },
  { customerId: "globex", amount: 900, status: "paid" },
];

const listInvoices: ToolDescriptor = {
  name: "billing.listInvoices",
  description: "List a customer's invoices.",
  input: {
    type: "object",
    properties: { customerId: { type: "string" } },
    required: ["customerId"],
  },
  output: {
    type: "array",
    items: {
      type: "object",
      properties: {
        amount: { type: "number" },
        status: { enum: ["overdue", "paid"] },
      },
      required: ["amount", "status"],
    },
  },
  effects: "read",
  effectsSource: "declared",
  invoke: async (input) =>
    INVOICES.filter(
      (invoice) => invoice.customerId === (input as { customerId: string }).customerId,
    ),
};

async function billing() {
  return codeMode({
    registry: await createRegistry([listInvoices]),
    sandbox: { executor: quickjs() },
    rules: defaultRules(),
  });
}

function assertStatus<Status extends CodeResult["status"]>(
  result: CodeResult,
  status: Status,
): asserts result is Extract<CodeResult, { status: Status }> {
  if (result.status !== status) {
    throw new Error(`Expected ${status}, got ${JSON.stringify(result, null, 2)}`);
  }
}

describe("lockgate, from TypeScript to tool calls", () => {
  it("asks the model for TypeScript by default", async () => {
    const code = await billing();

    expect(code.description).toContain("Run TypeScript code");
    expect(code.typings).toContain('status: "overdue" | "paid";');
  });

  it("runs a typed script in the sandbox", async () => {
    const code = await billing();

    const result = await code.execute({
      code: `
        interface Overdue { customerId: string; total: number }
        const customers: string[] = ["acme", "globex"];
        const overdue: Overdue[] = [];
        for (const customerId of customers) {
          const invoices = await codemode.billing.listInvoices({ customerId });
          const total = invoices
            .filter((invoice) => invoice.status === "overdue")
            .reduce((sum, invoice) => sum + invoice.amount, 0);
          if (total > 0) overdue.push({ customerId, total });
        }
        return overdue;
      `,
    });

    assertStatus(result, "completed");
    expect(result.value).toEqual([{ customerId: "acme", total: 12_000 }]);
  });

  it("returns a type error to the model without calling a tool", async () => {
    const code = await billing();

    const result = await code.execute({
      code: [
        `const invoices = await codemode.billing.listInvoices({ customerId: "acme" });`,
        `return invoices.filter((invoice) => invoice.status === "late");`,
      ].join("\n"),
    });

    assertStatus(result, "failed");
    expect(result.error.line).toBe(2);
    expect(result.error.message).toContain("no overlap");
    expect(result.error.codeExcerpt).toContain(`> 2 | return invoices.filter`);
    expect(result.journal.events.map((event) => event.type)).toEqual([
      "run.started",
      "compile.rejected",
      "run.failed",
    ]);
  });

  it("points a runtime error at the line of the TypeScript the model wrote", async () => {
    const code = await billing();

    const result = await code.execute({
      code: [
        "interface Invoice {",
        "  amount: number;",
        "}",
        `const invoices: Invoice[] = await codemode.billing.listInvoices({ customerId: "nobody" });`,
        "const first = invoices[0] as Invoice;",
        "return first.amount;",
      ].join("\n"),
    });

    assertStatus(result, "failed");
    expect(result.error.line).toBe(6);
    expect(result.error.codeExcerpt).toContain("> 6 | return first.amount;");
  });
});

describe("lockgate with tools from an MCP server", () => {
  it("types the server's tools and runs a script against them", async () => {
    const server = new McpServer({ name: "fleet", version: "1.0.0" });
    server.registerTool(
      "search-vessels",
      {
        description: "Find vessels that are open in a port.",
        inputSchema: { port: z.string() },
        outputSchema: { vessels: z.array(z.object({ name: z.string(), dwt: z.number() })) },
      },
      async ({ port }) => ({
        structuredContent: {
          vessels:
            port === "Rotterdam"
              ? [
                  { name: "Aurora", dwt: 82_000 },
                  { name: "Brisa", dwt: 31_000 },
                ]
              : [],
        },
        content: [],
      }),
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const fleet = mcp(clientSide, { effects: { "search-vessels": "read" } });
    const code = codeMode({
      registry: await createRegistry([fleet]),
      sandbox: { executor: quickjs() },
      rules: defaultRules(),
    });

    expect(code.typings).toContain("searchVessels(input: {");

    const result = await code.execute({
      code: `
        const { vessels } = await codemode.fleet.searchVessels({ port: "Rotterdam" });
        return vessels.filter((vessel) => vessel.dwt > 50_000).map((vessel) => vessel.name);
      `,
    });
    await fleet.close();

    assertStatus(result, "completed");
    expect(result.value).toEqual(["Aurora"]);
  });
});

describe("lockgate as a tool in the Vercel AI SDK", () => {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  };

  /** A model that writes the given scripts, one per step, and then answers in text. */
  function modelWriting(...scripts: string[]) {
    const prompts: unknown[] = [];
    const model = new MockLanguageModelV4({
      doGenerate: async ({ prompt }) => {
        prompts.push(structuredClone(prompt));
        const script = scripts.shift();
        return script === undefined
          ? {
              content: [{ type: "text" as const, text: "Done." }],
              finishReason: { unified: "stop" as const, raw: undefined },
              usage,
              warnings: [],
            }
          : {
              content: [
                {
                  type: "tool-call" as const,
                  toolCallId: `tool-call-${prompts.length}`,
                  toolName: "code",
                  input: JSON.stringify({ code: script }),
                },
              ],
              finishReason: { unified: "tool-calls" as const, raw: undefined },
              usage,
              warnings: [],
            };
      },
    });
    return { model, prompts };
  }

  it("lets the model fix a type error and then returns the script's value", async () => {
    const { model, prompts } = modelWriting(
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amont);`,
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amount);`,
    );

    const result = await generateText({
      model,
      prompt: "What are Acme's invoice amounts?",
      tools: aiSdkTools(await billing()),
      stopWhen: stepCountIs(5),
    });

    expect(result.text).toBe("Done.");
    expect(JSON.stringify(prompts[1])).toContain("Property 'amont' does not exist");
    expect(JSON.stringify(prompts[2])).toContain("[7000,5000]");
  });
});

describe("lockgate served to an MCP client", () => {
  it("type-checks and runs a script that an MCP client sends", async () => {
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([mcpServer(await billing()).connect(serverSide), client.connect(clientSide)]);
    const send = (code: string) => client.callTool({ name: "code", arguments: { code } });

    const wrong = await send(
      `return (await codemode.billing.listInvoices({ customerId: 1 })).length;`,
    );
    const right = await send(
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).length;`,
    );
    await client.close();

    expect(wrong).toMatchObject({
      isError: true,
      content: [
        { text: expect.stringContaining("Type 'number' is not assignable to type 'string'") },
      ],
    });
    expect(right).toMatchObject({ content: [{ type: "text", text: "2" }] });
  });
});

describe("lockgate in the Anthropic SDK's tool runner", () => {
  /** An Anthropic client whose API answers with the given scripts, one per request, and then with text. */
  function clientWhoseModelWrites(...scripts: string[]) {
    const requests: Array<{ tools: unknown[]; messages: unknown[] }> = [];
    const reply = (content: unknown[], stop_reason: string) => ({
      id: `msg_${requests.length}`,
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content,
      stop_reason,
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    const client = new Anthropic({
      apiKey: "test-key",
      maxRetries: 0,
      fetch: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)));
        const script = scripts.shift();
        const message =
          script === undefined
            ? reply([{ type: "text", text: "Done." }], "end_turn")
            : reply(
                [
                  {
                    type: "tool_use",
                    id: `toolu_${requests.length}`,
                    name: "code",
                    input: { code: script },
                  },
                ],
                "tool_use",
              );
        return new Response(JSON.stringify(message), {
          headers: { "content-type": "application/json" },
        });
      },
    });
    return { client, requests };
  }

  it("lets the model fix a type error and then returns the script's value", async () => {
    const { client, requests } = clientWhoseModelWrites(
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amont);`,
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amount);`,
    );
    const tools = anthropicTools(await billing());

    const final = await client.beta.messages.toolRunner({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      tools: tools.runnables,
      messages: [{ role: "user", content: "What are Acme's invoice amounts?" }],
    });

    expect(final.content).toMatchObject([{ type: "text", text: "Done." }]);
    expect(requests[0]?.tools).toMatchObject([
      { name: "code", input_schema: { required: ["code"] } },
    ]);
    expect(requests[1]?.messages.at(-1)).toMatchObject({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_1",
          is_error: true,
          content: expect.stringContaining("Property 'amont' does not exist"),
        },
      ],
    });
    expect(requests[2]?.messages.at(-1)).toMatchObject({
      content: [{ type: "tool_result", tool_use_id: "toolu_2", content: "[7000,5000]" }],
    });
  });
});

describe("lockgate in a loop on OpenAI's Responses API", () => {
  /** An OpenAI client whose API answers with the given scripts, one per request, and then with text. */
  function clientWhoseModelWrites(...scripts: string[]) {
    const requests: Array<{ tools: unknown[]; input: unknown[]; previous_response_id?: string }> =
      [];
    const client = new OpenAI({
      apiKey: "test-key",
      maxRetries: 0,
      fetch: async (_url, init) => {
        requests.push(JSON.parse(String(init?.body)));
        const script = scripts.shift();
        const output =
          script === undefined
            ? [
                {
                  type: "message",
                  id: "msg_1",
                  role: "assistant",
                  status: "completed",
                  content: [{ type: "output_text", text: "Done.", annotations: [] }],
                },
              ]
            : [
                {
                  type: "function_call",
                  id: `fc_${requests.length}`,
                  call_id: `call_${requests.length}`,
                  name: "code",
                  arguments: JSON.stringify({ code: script }),
                  status: "completed",
                },
              ];
        const response = {
          id: `resp_${requests.length}`,
          object: "response",
          status: "completed",
          output,
        };
        return new Response(JSON.stringify(response), {
          headers: { "content-type": "application/json" },
        });
      },
    });
    return { client, requests };
  }

  it("lets the model fix a type error and then returns the script's value", async () => {
    const { client, requests } = clientWhoseModelWrites(
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amont);`,
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amount);`,
    );
    const tools = openaiTools(await billing());
    let input: ResponseInput = [{ role: "user", content: "What are Acme's invoice amounts?" }];
    let previousResponseId: string | undefined;
    let answer = "";
    while (answer === "") {
      const response = await client.responses.create({
        model: "test-model",
        tools: tools.responses.definitions,
        input,
        ...(previousResponseId && { previous_response_id: previousResponseId }),
      });
      const calls = response.output.filter((item) => item.type === "function_call");
      input = await Promise.all(calls.map((call) => tools.responses.handle(call)));
      previousResponseId = response.id;
      answer = response.output_text;
    }

    expect(answer).toBe("Done.");
    expect(requests[0]?.tools).toMatchObject([{ type: "function", name: "code", strict: false }]);
    expect(requests[1]?.input.at(-1)).toMatchObject({
      type: "function_call_output",
      call_id: "call_1",
      output: expect.stringMatching(/^Error: .*\n.*Property 'amont' does not exist/),
    });
    expect(requests[2]).toMatchObject({
      previous_response_id: "resp_2",
      input: [{ call_id: "call_2", output: "[7000,5000]" }],
    });
  });
});

describe("lockgate, with an approval that arrives in a later request", () => {
  /** A fresh code tool with QuickJS and TypeScript, as each request would build it. */
  async function billingInANewProcess() {
    const voided: unknown[] = [];
    const voidInvoice: ToolDescriptor = {
      name: "billing.voidInvoice",
      description: "Void an invoice.",
      input: { type: "object", properties: { amount: { type: "number" } }, required: ["amount"] },
      effects: "write",
      effectsSource: "declared",
      invoke: async (input) => {
        voided.push(input);
        return "voided";
      },
    };
    const code = codeMode({
      registry: await createRegistry([listInvoices, voidInvoice]),
      sandbox: { executor: quickjs() },
      rules: defaultRules(),
    });
    return { code, voided };
  }

  it("stores the waiting call as JSON and finishes it in another sandbox", async () => {
    const script = `
      const invoices = await codemode.billing.listInvoices({ customerId: "acme" });
      const largest = Math.max(...invoices.map((invoice) => invoice.amount));
      return await codemode.billing.voidInvoice({ amount: largest });
    `;

    const first = await billingInANewProcess();
    const started = await startCall(first.code, "call_1", { code: script });
    if (started.status !== "waiting") throw new Error("Expected a waiting call.");
    const inTheDatabase = JSON.stringify(started.waiting);

    const second = await billingInANewProcess();
    const finished = await resumeCall(second.code, JSON.parse(inTheDatabase), { kind: "allow" });

    expect(started.waiting.pending).toMatchObject({
      tool: "billing.voidInvoice",
      input: { amount: 7000 },
    });
    expect(finished).toMatchObject({
      status: "done",
      run: { status: "completed", value: "voided" },
    });
    expect([first.voided, second.voided]).toEqual([[], [{ amount: 7000 }]]);
  });
});

describe("lockgate as a tool of an OpenAI Agents SDK agent", () => {
  setTracingDisabled(true);

  /** A model that writes the given scripts, one per turn, and then answers in text. */
  function modelWriting(...scripts: string[]) {
    const requests: ModelRequest[] = [];
    const model: Model = {
      async getResponse(request) {
        requests.push(structuredClone(request));
        const script = scripts.shift();
        return {
          usage: new Usage(),
          output:
            script === undefined
              ? [
                  {
                    type: "message",
                    role: "assistant",
                    status: "completed",
                    content: [{ type: "output_text", text: "Done." }],
                  },
                ]
              : [
                  {
                    type: "function_call",
                    callId: `call_${requests.length}`,
                    name: "code",
                    arguments: JSON.stringify({ code: script }),
                  },
                ],
        };
      },
      getStreamedResponse() {
        throw new Error("This test does not stream.");
      },
    };
    return { model, requests };
  }

  it("lets the agent fix a type error and then returns the script's value", async () => {
    const { model, requests } = modelWriting(
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amont);`,
      `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amount);`,
    );
    const agent = new Agent({
      name: "Billing",
      model,
      tools: openaiAgentsTools(await billing()),
    });

    const result = await run(agent, "What are Acme's invoice amounts?");

    expect(result.finalOutput).toBe("Done.");
    expect(JSON.stringify(requests[0]?.tools)).toContain("codemode");
    expect(JSON.stringify(requests[1]?.input)).toContain("Property 'amont' does not exist");
    expect(JSON.stringify(requests[2]?.input)).toContain("[7000,5000]");
  });
});

describe("lockgate as a tool of a LangChain agent", () => {
  const writes = (code: string) => [{ name: "code", args: { code }, id: `call_${code.length}` }];

  it("lets the agent fix a type error and then returns the script's value", async () => {
    const model = fakeModel()
      .respondWithTools(
        writes(
          `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amont);`,
        ),
      )
      .respondWithTools(
        writes(
          `return (await codemode.billing.listInvoices({ customerId: "acme" })).map((i) => i.amount);`,
        ),
      )
      .respond(new AIMessage("Done."));
    const agent = createAgent({ model, tools: langchainTools(await billing()) });

    const result = await agent.invoke({
      messages: [{ role: "user", content: "What are Acme's invoice amounts?" }],
    });

    const toolMessages = result.messages.filter((message) => message.getType() === "tool");
    expect(result.messages.at(-1)?.content).toBe("Done.");
    expect(toolMessages.map((message) => (message as { status?: string }).status)).toEqual([
      "error",
      "success",
    ]);
    expect(toolMessages[0]?.content).toContain("Property 'amont' does not exist");
    expect(toolMessages[1]?.content).toBe("[7000,5000]");
  });
});
