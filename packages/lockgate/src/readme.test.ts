import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { generateText, stepCountIs } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { aiSdkTools } from "./ai-sdk.js";
import { codeTool, defineTool } from "./index.js";
import { mcp } from "./mcp.js";
import { importingSources, typeErrorsOf } from "./test-support/type-errors.js";

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const README = readFileSync(join(PACKAGE_DIR, "../../README.md"), "utf8");

/** The README's usage example: the first `ts` block after "## Usage". */
function usageExample(): string {
  const usage = README.slice(README.indexOf("## Usage"));
  const block = /```ts\n([\s\S]*?)```/.exec(usage)?.[1];
  if (block === undefined) throw new Error("The README has no ts block under ## Usage.");
  return block;
}

/** What the README takes from the reader's own application. */
const HOST_APPLICATION = `
import type { LanguageModel } from "ai";
declare const fleet: { get(imo: string): Promise<{ name: string }> };
declare const model: LanguageModel;
declare const prompt: string;
`;

/** A CRM served over MCP whose tool, like most, declares no output schema. */
async function crmServer() {
  const server = new McpServer({ name: "crm", version: "1.0.0" });
  server.registerTool(
    "get-customer",
    { description: "Get a customer by id.", inputSchema: { id: z.string() } },
    async ({ id }) => ({ content: [{ type: "text", text: JSON.stringify({ id, name: "Ada" }) }] }),
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  return mcp(clientSide, { effects: { "get-customer": "read" } });
}

function modelWriting(script: string) {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  };
  const toolResults: unknown[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async ({ prompt }) => {
      const answered = prompt.some((message) => message.role === "tool");
      if (answered) {
        toolResults.push(prompt.findLast((message) => message.role === "tool"));
        return {
          content: [{ type: "text" as const, text: "Done." }],
          finishReason: { unified: "stop" as const, raw: undefined },
          usage,
          warnings: [],
        };
      }
      return {
        content: [
          {
            type: "tool-call" as const,
            toolCallId: "call-1",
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
  return { model, toolResults };
}

describe("the README's usage example", () => {
  it("type-checks against the packages", { timeout: 60_000 }, () => {
    const example = importingSources(usageExample());

    expect(
      typeErrorsOf({ "readme-example.ts": `${HOST_APPLICATION}\n${example}\nexport {};` }),
    ).toEqual([]);
  });

  it("runs a natural script against an MCP tool without an output schema", async () => {
    const getVessel = defineTool({
      name: "fleet.getVessel",
      description: "Get a vessel by its IMO number.",
      effects: "read",
      input: z.object({ imo: z.string() }),
      invoke: async ({ imo }) => ({ imo, name: "Aurora" }),
    });
    const crm = await crmServer();
    const code = await codeTool({ tools: [crm, getVessel] });
    const { model, toolResults } = modelWriting(`
      const customer = await codemode.crm.getCustomer({ id: "c-1" });
      const vessel = await codemode.fleet.getVessel({ imo: "9321483" });
      return { customer: customer.name, vessel: vessel.name };
    `);

    const result = await generateText({
      model,
      prompt: "Who is customer c-1, and which vessel is 9321483?",
      tools: aiSdkTools(code),
      stopWhen: stepCountIs(10),
    });
    await code.close();

    expect(result.text).toBe("Done.");
    expect(JSON.stringify(toolResults)).toContain('"value":{"customer":"Ada","vessel":"Aurora"}');
  });
});
