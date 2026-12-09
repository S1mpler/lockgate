import { readFileSync } from "node:fs";
import {
  type Approve,
  type ApprovePlan,
  type CodeTool,
  type FinishedRun,
  type GateTool,
  modelValueOf,
  runToEnd,
} from "@forceps/lockgate-core";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { askClient, askClientAboutPlan } from "./ask-client.js";

export interface McpServerOptions<HostContext = unknown> {
  /** The server's name as MCP clients see it. Defaults to "lockgate". */
  name?: string;
  version?: string;
  /**
   * Who answers a tool call that the policy sent to a human.
   * A function answers in your process. `"ask-client"` asks the person at the MCP client,
   * so use it only when you trust the client to show the question. Without it, every such call is denied.
   */
  approve?: Approve | "ask-client";
  /**
   * Answers the whole plan of a script at once, before it runs: the script is dry-run, and
   * `allow` makes all of its planned changes without asking about each. Calls outside the plan
   * still go to `approve`. Reads run twice. `"ask-client"` shows the plan to the person at the
   * MCP client. See `code.plan`.
   */
  approvePlan?: ApprovePlan | "ask-client";
  /**
   * The host context for a run. It reaches your tools and policy rules, never the sandbox.
   * `authInfo` is the checked OAuth token when the transport authenticates requests,
   * as `mcpHttpHandler` with `auth` does.
   */
  context?: (request: { sessionId?: string; authInfo?: AuthInfo }) => HostContext;
  /** Receives every finished run with its journal, for logs and audits. */
  onRun?: (run: FinishedRun) => void;
}

/**
 * An MCP server with lockgate's code tool, and with every tool the model may call directly
 * (the tools with `direct`). Connect it to any transport of the MCP SDK.
 * A completed run returns the script's value as JSON text. A failed run returns an error result
 * with the line and the code around it, so the model can fix the script.
 */
export function mcpServer<HostContext = unknown>(
  code: CodeTool<HostContext>,
  options: McpServerOptions<HostContext> = {},
): Server {
  const server = new Server(
    { name: options.name ?? "lockgate", version: options.version ?? packageVersion() },
    { capabilities: { tools: {} } },
  );
  const approve = options.approve === "ask-client" ? askClient(server) : options.approve;
  const approvePlan =
    options.approvePlan === "ask-client" ? askClientAboutPlan(server) : options.approvePlan;

  const tools = () => [code, ...code.direct];

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: tools().map(describe) }));

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const { name, arguments: input } = request.params;
    const tool = tools().find((candidate) => candidate.name === name);
    if (tool === undefined) return failure(`No tool "${name}". ${availableTools(tools())}`);

    const run = await runToEnd(
      tool,
      input,
      { approve, approvePlan },
      {
        signal: extra.signal,
        ...(options.context && { context: options.context(extra) }),
      },
    );
    options.onRun?.(run);
    return resultOf(run);
  });

  return server;
}

function availableTools(tools: GateTool[]): string {
  const names = tools.map((tool) => `"${tool.name}"`);
  return names.length === 1
    ? `The only tool is ${names[0]}.`
    : `The tools are ${names.join(", ")}.`;
}

function describe(code: GateTool): Tool {
  return {
    name: code.name,
    description: code.description,
    inputSchema: code.inputSchema as Tool["inputSchema"],
  };
}

function resultOf(run: FinishedRun): CallToolResult {
  if (run.status === "completed") return text(JSON.stringify(modelValueOf(run)));
  const { message, codeExcerpt } = run.error;
  return failure(codeExcerpt ? `${message}\n\n${codeExcerpt}` : message);
}

function text(value: string): CallToolResult {
  return { content: [{ type: "text", text: value }] };
}

function failure(message: string): CallToolResult {
  return { ...text(message), isError: true };
}

function packageVersion(): string {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  return String(manifest.version);
}
