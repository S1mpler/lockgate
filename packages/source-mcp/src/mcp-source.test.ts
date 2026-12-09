import type { CallContext, ToolDescriptor } from "@forceps/lockgate-core";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { type McpOptions, type McpSource, mcp } from "./mcp-source.js";

const CUSTOMERS = [
  { id: "acme", tier: "enterprise" },
  { id: "globex", tier: "starter" },
];

function crmServer(): McpServer {
  const server = new McpServer({ name: "acme-crm", version: "1.0.0" });

  server.registerTool(
    "list-customers",
    {
      description: "List customers by tier.",
      inputSchema: { tier: z.enum(["enterprise", "starter"]) },
      outputSchema: { customers: z.array(z.object({ id: z.string(), tier: z.string() })) },
      annotations: { readOnlyHint: true },
    },
    async ({ tier }) => {
      const customers = CUSTOMERS.filter((customer) => customer.tier === tier);
      return {
        structuredContent: { customers },
        content: [{ type: "text", text: JSON.stringify({ customers }) }],
      };
    },
  );
  server.registerTool(
    "notes.add",
    { description: "Add a note.", inputSchema: { text: z.string() } },
    async ({ text }) => ({ content: [{ type: "text", text: `saved: ${text}` }] }),
  );
  server.registerTool(
    "customers/delete",
    { inputSchema: { id: z.string() }, annotations: { destructiveHint: true } },
    async () => ({ content: [{ type: "text", text: '{"deleted":true}' }] }),
  );
  server.registerTool(
    "archive",
    { inputSchema: {}, annotations: { destructiveHint: false } },
    async () => ({ isError: true, content: [{ type: "text", text: "archive is offline" }] }),
  );
  return server;
}

const callContext: CallContext = {
  runId: "run",
  callId: "call-1",
  idempotencyKey: "run/call-1",
  signal: new AbortController().signal,
  context: undefined,
};

describe("mcp()", () => {
  let source: McpSource | undefined;
  let warnings: string[] = [];
  afterEach(async () => {
    await source?.close();
    warnings = [];
  });

  async function crmTools(options?: McpOptions): Promise<Map<string, ToolDescriptor>> {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await crmServer().connect(serverSide);
    source = mcp(clientSide, { onWarning: (warning) => warnings.push(warning), ...options });
    const tools = await source.load();
    return new Map(tools.map((tool) => [tool.name, tool]));
  }

  function toolNamed(tools: Map<string, ToolDescriptor>, name: string): ToolDescriptor {
    const tool = tools.get(name);
    if (tool === undefined) throw new Error(`No tool ${name} in ${[...tools.keys()].join(", ")}`);
    return tool;
  }

  it("names the tools after the server, as JavaScript paths", async () => {
    const tools = await crmTools();

    expect([...tools.keys()]).toEqual([
      "acmeCrm.listCustomers",
      "acmeCrm.notes.add",
      "acmeCrm.customers.delete",
      "acmeCrm.archive",
    ]);
  });

  it("uses the namespace the host chooses", async () => {
    const tools = await crmTools({ namespace: "crm" });

    expect(tools.has("crm.listCustomers")).toBe(true);
  });

  it("carries the description and the schemas", async () => {
    const listCustomers = toolNamed(await crmTools(), "acmeCrm.listCustomers");

    expect(listCustomers.description).toBe("List customers by tier.");
    expect(listCustomers.input).toMatchObject({
      type: "object",
      properties: { tier: { enum: ["enterprise", "starter"] } },
      required: ["tier"],
    });
    expect(listCustomers.output).toMatchObject({
      properties: { customers: { type: "array" } },
    });
    expect(listCustomers.outputSource).toBe("declared");
  });

  it("labels the output of every tool with the host's labels", async () => {
    const labeled = await crmTools({ labels: ["untrusted"] });
    for (const tool of labeled.values()) expect(tool.labels).toEqual(["untrusted"]);

    const unlabeled = await crmTools();
    for (const tool of unlabeled.values()) expect(tool.labels).toBeUndefined();
  });

  it("lets the model call every tool directly when the host says so", async () => {
    const all = await crmTools({ direct: true });
    for (const tool of all.values()) expect(tool.direct).toBe(true);

    const none = await crmTools();
    for (const tool of none.values()) expect(tool.direct).toBeUndefined();
  });

  it("lets the model call directly only the tools the host names, as the server names them", async () => {
    const tools = await crmTools({ direct: ["list-customers"] });

    const direct = [...tools.values()].filter((tool) => tool.direct).map((tool) => tool.name);
    expect(direct).toEqual(["acmeCrm.listCustomers"]);
  });

  it("warns about names in direct that the server does not have", async () => {
    await crmTools({ direct: ["list-customer"], trustEffectHints: true });

    expect(warnings.filter((warning) => warning.includes('"direct"'))).toEqual([
      expect.stringContaining(
        'MCP server "acmeCrm": "direct" names tools the server does not have: list-customer.',
      ),
    ]);
  });

  it("assumes every tool writes until the host says otherwise", async () => {
    const tools = await crmTools();

    for (const tool of tools.values()) {
      expect(tool).toMatchObject({ effects: "write", effectsSource: "assumed" });
    }
  });

  it("warns once about the tools whose effect it assumed", async () => {
    await crmTools({ effects: { "list-customers": "read" } });

    expect(warnings).toEqual([
      'MCP server "acmeCrm": 3 of 4 tools have no known effect and count as "write", so the default rules ask a human before each: notes.add, customers/delete, archive. Declare them in "effects", or pass "trustEffectHints: true" if you trust the server.',
    ]);
  });

  it("warns about names in effects that the server does not have", async () => {
    await crmTools({
      effects: {
        "list-customer": "read",
        "notes.add": "write",
        "customers/delete": "destructive",
        archive: "write",
      },
    });

    expect(warnings).toEqual([
      'MCP server "acmeCrm": "effects" names tools the server does not have: list-customer. Its tools are: list-customers, notes.add, customers/delete, archive. Use the server\'s own tool names.',
      expect.stringContaining("1 of 4 tools have no known effect"),
    ]);
  });

  it("warns about nothing when every effect is declared", async () => {
    await crmTools({
      effects: {
        "list-customers": "read",
        "notes.add": "write",
        "customers/delete": "destructive",
        archive: "write",
      },
    });

    expect(warnings).toEqual([]);
  });

  it("uses the server's hints only when the host trusts them", async () => {
    const tools = await crmTools({ trustEffectHints: true });

    expect(toolNamed(tools, "acmeCrm.listCustomers")).toMatchObject({
      effects: "read",
      effectsSource: "hinted",
    });
    expect(toolNamed(tools, "acmeCrm.customers.delete")).toMatchObject({
      effects: "destructive",
      effectsSource: "hinted",
    });
    expect(toolNamed(tools, "acmeCrm.archive")).toMatchObject({
      effects: "write",
      effectsSource: "hinted",
    });
    expect(toolNamed(tools, "acmeCrm.notes.add")).toMatchObject({
      effects: "write",
      effectsSource: "assumed",
    });
  });

  it("puts the host's declaration above the server's hint", async () => {
    const tools = await crmTools({
      trustEffectHints: true,
      effects: { "list-customers": "destructive", "notes.add": "read" },
    });

    expect(toolNamed(tools, "acmeCrm.listCustomers")).toMatchObject({
      effects: "destructive",
      effectsSource: "declared",
    });
    expect(toolNamed(tools, "acmeCrm.notes.add")).toMatchObject({
      effects: "read",
      effectsSource: "declared",
    });
  });

  it("returns structured content from a call", async () => {
    const listCustomers = toolNamed(await crmTools(), "acmeCrm.listCustomers");

    const output = await listCustomers.invoke({ tier: "enterprise" }, callContext);

    expect(output).toEqual({ customers: [{ id: "acme", tier: "enterprise" }] });
  });

  it("returns text, and parses it when it is JSON", async () => {
    const tools = await crmTools();

    expect(
      await toolNamed(tools, "acmeCrm.notes.add").invoke({ text: "call back" }, callContext),
    ).toBe("saved: call back");
    expect(
      await toolNamed(tools, "acmeCrm.customers.delete").invoke({ id: "acme" }, callContext),
    ).toEqual({ deleted: true });
  });

  it("throws the server's message when a tool reports an error", async () => {
    const archive = toolNamed(await crmTools(), "acmeCrm.archive");

    await expect(archive.invoke({}, callContext)).rejects.toThrow("archive is offline");
  });

  it("throws when the server rejects the input", async () => {
    const listCustomers = toolNamed(await crmTools(), "acmeCrm.listCustomers");

    await expect(listCustomers.invoke({ tier: "platinum" }, callContext)).rejects.toThrow(/tier/);
  });
});
