import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { generateText, stepCountIs } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { aiSdkTool } from "./ai-sdk.js";
import {
  type CodeResult,
  codeMode,
  createRegistry,
  defaultPolicy,
  type ToolDescriptor,
} from "./index.js";
import { mcp } from "./mcp.js";
import { mcpServer } from "./mcp-server.js";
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
    executor: quickjs(),
    policy: defaultPolicy(),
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
      executor: quickjs(),
      policy: defaultPolicy(),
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
      tools: { code: aiSdkTool(await billing()) },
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
