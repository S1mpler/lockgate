import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type CodeTool,
  codeMode,
  createRegistry,
  defaultRules,
  requireScopes,
  type ToolDescriptor,
} from "@forceps/lockgate-core";
import { fakeExecutor } from "@forceps/lockgate-testkit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import type { BearerAuth } from "./bearer-auth.js";
import { mcpHttpHandler } from "./mcp-http.js";

interface Caller {
  user: string;
  scopes: string[];
}

const TOKENS: Record<string, Omit<AuthInfo, "token">> = {
  reader: { clientId: "app", scopes: ["crm:read"], extra: { user: "ana" } },
  writer: { clientId: "app", scopes: ["crm:read", "crm:write"], extra: { user: "bo" } },
  expired: { clientId: "app", scopes: ["crm:read"], expiresAt: 1 },
  elsewhere: { clientId: "app", scopes: ["crm:read"], resource: new URL("https://other.example") },
};

describe("mcpHttpHandler", () => {
  let http: Server | undefined;
  let client: Client | undefined;
  const seenCallers: Caller[] = [];

  afterEach(async () => {
    await client?.close();
    http?.close();
    seenCallers.length = 0;
  });

  async function crm(): Promise<CodeTool<Caller>> {
    const tool = (name: string, effects: ToolDescriptor["effects"]): ToolDescriptor => ({
      name,
      description: "",
      input: { type: "object" },
      effects,
      effectsSource: "declared",
      invoke: async (_input, { context }) => {
        seenCallers.push(context as Caller);
        return `${name} done`;
      },
    });
    return codeMode<Caller>({
      registry: await createRegistry([tool("crm.find", "read"), tool("crm.update", "write")]),
      sandbox: { executor: fakeExecutor() },
      rules: [
        requireScopes(
          { effects: { read: "crm:read", write: "crm:write" } },
          { granted: (ctx) => ctx.context.scopes },
        ),
        ...defaultRules<Caller>(),
      ],
    });
  }

  /** Starts the handler on a free port. With `auth`, tokens are the keys of TOKENS. */
  async function listen(auth?: Pick<BearerAuth, "resource" | "requiredScopes">): Promise<string> {
    const handler = mcpHttpHandler(await crm(), {
      approve: async () => ({ kind: "allow" }),
      context: ({ authInfo }) => ({
        user: String(authInfo?.extra?.user ?? "anonymous"),
        scopes: authInfo?.scopes ?? [],
      }),
      ...(auth && {
        auth: {
          authorizationServers: ["https://auth.example.com"],
          scopesSupported: ["crm:read", "crm:write"],
          verifyToken: (token: string) => {
            const info = TOKENS[token];
            return info && { token, ...info };
          },
          ...auth,
        },
      }),
    });
    http = createServer((request, response) => void handler(request, response));
    await new Promise<void>((resolve) => http?.listen(0, "127.0.0.1", resolve));
    const { port } = http.address() as AddressInfo;
    return `http://127.0.0.1:${port}/mcp`;
  }

  async function connect(url: string, token?: string): Promise<Client> {
    client = new Client({ name: "test-client", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        ...(token && { requestInit: { headers: { authorization: `Bearer ${token}` } } }),
      }),
    );
    return client;
  }

  async function run(connected: Client, code: string): Promise<CallToolResult> {
    return (await connected.callTool({ name: "code", arguments: { code } })) as CallToolResult;
  }

  const textOf = (result: CallToolResult) =>
    result.content.map((part) => (part.type === "text" ? part.text : "")).join("");

  it("serves the code tool without auth, to a caller who holds no scopes", async () => {
    const connected = await connect(await listen());

    const result = await run(connected, "return await codemode.crm.find({});");

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('crm.find needs the scope "crm:read"');
    expect(seenCallers).toEqual([]);
  });

  it("passes the token's user and scopes to the tools and the policy", async () => {
    const url = await listen({ resource: "http://127.0.0.1/mcp" });
    const reader = await connect(url, "reader");

    const read = await run(reader, "return await codemode.crm.find({});");
    const write = await run(reader, "return await codemode.crm.update({});");

    expect(textOf(read)).toBe('"crm.find done"');
    expect(write.isError).toBe(true);
    expect(textOf(write)).toContain('crm.update needs the scope "crm:write"');
    expect(seenCallers).toEqual([{ user: "ana", scopes: ["crm:read"] }]);
  });

  it("lets a token with the scope write", async () => {
    const writer = await connect(await listen({ resource: "http://127.0.0.1/mcp" }), "writer");

    const result = await run(writer, "return await codemode.crm.update({});");

    expect(textOf(result)).toBe('"crm.update done"');
  });

  it("refuses a request without a valid token and points to the resource metadata", async () => {
    const url = await listen({ resource: "https://crm.example.com/mcp" });
    const post = (authorization?: string) =>
      fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(authorization && { authorization }),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

    const missing = await post();
    const unknown = await post("Bearer nobody");
    const expired = await post("Bearer expired");
    const elsewhere = await post("Bearer elsewhere");

    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBe(
      'Bearer error="invalid_request", error_description="This server needs a bearer token.", resource_metadata="https://crm.example.com/.well-known/oauth-protected-resource/mcp"',
    );
    expect(await unknown.json()).toEqual({
      error: "invalid_token",
      error_description: "The token is not valid.",
    });
    expect(await expired.json()).toMatchObject({ error_description: "The token has expired." });
    expect(elsewhere.status).toBe(401);
  });

  it("answers 403 when the token lacks a scope every request needs", async () => {
    const url = await listen({
      resource: "https://crm.example.com/mcp",
      requiredScopes: ["crm:write"],
    });

    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: "Bearer reader", "content-type": "application/json" },
      body: "{}",
    });

    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain(
      'error="insufficient_scope", error_description="The token needs the scopes: crm:write.", scope="crm:write"',
    );
  });

  it("publishes the protected resource metadata", async () => {
    const url = await listen({ resource: "https://crm.example.com/mcp" });
    const origin = new URL(url).origin;

    const withPath = await fetch(`${origin}/.well-known/oauth-protected-resource/mcp`);
    const withoutPath = await fetch(`${origin}/.well-known/oauth-protected-resource`);

    const expected = {
      resource: "https://crm.example.com/mcp",
      authorization_servers: ["https://auth.example.com"],
      bearer_methods_supported: ["header"],
      scopes_supported: ["crm:read", "crm:write"],
    };
    expect(await withPath.json()).toEqual(expected);
    expect(await withoutPath.json()).toEqual(expected);
  });
});
