import {
  type CodeTool,
  codeMode,
  createRegistry,
  defaultRules,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { type CallToolResult, ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import { type McpServerOptions, mcpServer } from "./mcp-server.js";

type UserReply = "accept" | "decline" | "cancel";

const ARCHIVE_OR_EXPLAIN = `
  try {
    return await codemode.crm.archive({ id: "acme" });
  } catch (error) {
    return "not archived: " + error.message;
  }
`;

describe("mcpServer", () => {
  const invoked: string[] = [];
  const seenContexts: unknown[] = [];
  let client: Client | undefined;

  afterEach(async () => {
    await client?.close();
    invoked.length = 0;
    seenContexts.length = 0;
  });

  async function crm(): Promise<CodeTool> {
    const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
      name,
      description: "",
      input: { type: "object" },
      effects,
      effectsSource: "declared",
      invoke: async (_input, { context }) => {
        invoked.push(name);
        seenContexts.push(context);
        return `${name} done`;
      },
    });
    return codeMode({
      registry: await createRegistry([tool("crm.find", "read"), tool("crm.archive", "write")]),
      sandbox: { executor: fakeExecutor() },
      rules: defaultRules(),
    });
  }

  /** A real MCP client connected to the server. `user` makes the client able to ask its user. */
  async function connect(
    options?: McpServerOptions,
    user?: { replies: UserReply; asked: string[] },
  ) {
    const server = mcpServer(await crm(), options);
    client = new Client(
      { name: "test-client", version: "1.0.0" },
      { capabilities: user ? { elicitation: {} } : {} },
    );
    if (user) {
      client.setRequestHandler(ElicitRequestSchema, async (request) => {
        user.asked.push(request.params.message);
        return { action: user.replies };
      });
    }
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return client;
  }

  async function run(connected: Client, code: string) {
    const result = (await connected.callTool({
      name: "code",
      arguments: { code },
    })) as CallToolResult;
    const [first] = result.content;
    return { isError: result.isError === true, text: first?.type === "text" ? first.text : "" };
  }

  it("lists one tool with lockgate's prompt and input schema", async () => {
    const connected = await connect({ name: "acme-tools" });
    const code = await crm();

    const { tools } = await connected.listTools();

    expect(connected.getServerVersion()?.name).toBe("acme-tools");
    expect(tools).toEqual([
      { name: "code", description: code.description, inputSchema: code.inputSchema },
    ]);
  });

  it("returns the script's value as JSON text", async () => {
    const result = await run(await connect(), "return { found: await codemode.crm.find({}) };");

    expect(result).toEqual({ isError: false, text: '{"found":"crm.find done"}' });
  });

  it("returns a failed run as an error with the line and the code", async () => {
    const result = await run(await connect(), "const a = 1;\nreturn missing + a;");

    expect(result.isError).toBe(true);
    expect(result.text).toContain("missing is not defined");
    expect(result.text).toContain("> 2 | return missing + a;");
  });

  it("refuses another tool name and an input without code", async () => {
    const connected = await connect();

    const other = (await connected.callTool({ name: "shell", arguments: {} })) as CallToolResult;
    const empty = (await connected.callTool({ name: "code", arguments: {} })) as CallToolResult;

    expect(other).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining('No tool "shell"') }],
    });
    expect(empty).toMatchObject({
      isError: true,
      content: [{ text: 'The input needs a "code" string.' }],
    });
  });

  it("denies a call that needs approval when nobody is set up to answer", async () => {
    const result = await run(await connect(), ARCHIVE_OR_EXPLAIN);

    expect(result.text).toContain("nobody to ask");
    expect(invoked).toEqual([]);
  });

  it("lets the host's function approve", async () => {
    const result = await run(
      await connect({ approve: () => ({ kind: "allow" }) }),
      ARCHIVE_OR_EXPLAIN,
    );

    expect(result.text).toBe('"crm.archive done"');
  });

  it("asks the person at the client and runs the call when they accept", async () => {
    const user = { replies: "accept" as const, asked: [] as string[] };

    const result = await run(await connect({ approve: "ask-client" }, user), ARCHIVE_OR_EXPLAIN);

    expect(user.asked).toEqual([
      expect.stringMatching(
        /^Allow crm\.archive to make changes\?\ncrm\.archive \(write\) with this input:\n\{\n {2}"id": "acme"/,
      ),
    ]);
    expect(result.text).toBe('"crm.archive done"');
  });

  it.each(["decline", "cancel"] as const)(
    "does not run the call when the person answers %s",
    async (reply) => {
      const user = { replies: reply, asked: [] as string[] };

      const result = await run(await connect({ approve: "ask-client" }, user), ARCHIVE_OR_EXPLAIN);

      expect(result.text).toContain("The user did not approve this call.");
      expect(invoked).toEqual([]);
    },
  );

  it("shows the person at the client the whole plan, once, and makes its changes when they accept", async () => {
    const user = { replies: "accept" as const, asked: [] as string[] };

    const result = await run(
      await connect({ approvePlan: "ask-client", approve: "ask-client" }, user),
      ARCHIVE_OR_EXPLAIN,
    );

    expect(user.asked).toEqual([
      'The script will make 1 change:\n1. crm.archive (write) with {"id":"acme"}\n   Allow crm.archive to make changes?\n\nAllow all of these changes?',
    ]);
    expect(result.text).toBe('"crm.archive done"');
    expect(invoked).toEqual(["crm.archive"]);
  });

  it("makes no change when the person at the client declines the plan", async () => {
    const user = { replies: "decline" as const, asked: [] as string[] };

    const result = await run(
      await connect({ approvePlan: "ask-client" }, user),
      ARCHIVE_OR_EXPLAIN,
    );

    expect(result).toEqual({
      isError: true,
      text: "The person did not approve the plan: The user did not approve this plan.",
    });
    expect(invoked).toEqual([]);
  });

  it("denies when the client cannot ask its user", async () => {
    const result = await run(await connect({ approve: "ask-client" }), ARCHIVE_OR_EXPLAIN);

    expect(result.text).toContain("the MCP client cannot ask its user");
    expect(invoked).toEqual([]);
  });

  it("gives the host's context to the tools and every finished run to onRun", async () => {
    const statuses: string[] = [];
    const connected = await connect({
      context: () => ({ tenant: "acme" }),
      onRun: (finished) => statuses.push(finished.status),
    });

    await run(connected, "return await codemode.crm.find({});");
    await run(connected, "throw new Error('boom');");

    expect(seenContexts).toEqual([{ tenant: "acme" }]);
    expect(statuses).toEqual(["completed", "failed"]);
  });
});
