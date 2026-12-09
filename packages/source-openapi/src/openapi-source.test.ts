import { type CallContext, createRegistry, type ToolDescriptor } from "@forceps/lockgate-core";
import { describe, expect, it } from "vitest";
import type { OpenApiDocument } from "./document.js";
import { type OpenApiOptions, openapi } from "./openapi-source.js";

const petStore: OpenApiDocument = {
  openapi: "3.0.3",
  info: { title: "Pet Store" },
  servers: [
    { url: "https://{region}.pets.example.com/v1", variables: { region: { default: "eu" } } },
  ],
  paths: {
    "/pets": {
      get: {
        operationId: "list-pets",
        summary: "List pets.",
        parameters: [
          { name: "limit", in: "query", schema: { type: "integer" } },
          { name: "tag", in: "query", schema: { type: "array", items: { type: "string" } } },
        ],
        responses: {
          "200": {
            description: "The pets.",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Pet" } },
              },
            },
          },
        },
      },
      post: {
        operationId: "createPet",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/NewPet" } } },
        },
        responses: { "201": { $ref: "#/components/responses/OnePet" } },
      },
    },
    "/pets/{petId}": {
      parameters: [{ $ref: "#/components/parameters/PetId" }],
      get: { responses: { "200": { $ref: "#/components/responses/OnePet" } } },
      delete: { operationId: "deletePet", responses: { "204": { description: "Gone." } } },
      patch: {
        operationId: "archivePet",
        "x-lockgate-effects": "destructive",
        responses: { "204": { description: "Archived." } },
      },
    },
    "/pets/{petId}/photo": {
      put: {
        operationId: "uploadPhoto",
        requestBody: { content: { "image/png": {} } },
        responses: { "204": { description: "Saved." } },
      },
    },
  },
  components: {
    parameters: {
      PetId: { name: "petId", in: "path", required: true, schema: { type: "string" } },
    },
    responses: {
      OnePet: {
        description: "One pet.",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Pet" } } },
      },
    },
    schemas: {
      Pet: {
        type: "object",
        required: ["id", "name"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          tag: { type: "string", nullable: true },
          parent: { $ref: "#/components/schemas/Pet" },
        },
      },
      NewPet: {
        type: "object",
        required: ["name"],
        properties: { name: { type: "string" }, tag: { type: "string" } },
      },
    },
  },
};

interface Recorded {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

function fakeApi(reply: (request: Request) => Response = () => Response.json({ ok: true })) {
  const requests: Recorded[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    requests.push({
      method: request.method,
      url: request.url,
      headers: Object.fromEntries(request.headers),
      body: await request.clone().text(),
    });
    return reply(request);
  };
  return { fetch, requests };
}

function callContext<HostContext>(context: HostContext): CallContext<HostContext> {
  return {
    runId: "run",
    callId: "call-1",
    idempotencyKey: "run/call-1",
    signal: new AbortController().signal,
    context,
  };
}

async function load(options: OpenApiOptions = {}) {
  const warnings: string[] = [];
  const api = fakeApi();
  const tools = await openapi(petStore, {
    fetch: api.fetch,
    onWarning: (warning) => warnings.push(warning),
    ...options,
  }).load();
  const byName = (name: string): ToolDescriptor => {
    const tool = tools.find((candidate) => candidate.name === name);
    if (tool === undefined) throw new Error(`no tool ${name}`);
    return tool;
  };
  return { tools, byName, warnings, requests: api.requests };
}

describe("openapi()", () => {
  it("makes one tool per operation, named by operationId or by method and path", async () => {
    const { tools } = await load();

    expect(tools.map((tool) => tool.name)).toEqual([
      "petStore.listPets",
      "petStore.createPet",
      "petStore.getPetsByPetId",
      "petStore.deletePet",
      "petStore.archivePet",
    ]);
  });

  it("lets the model call every operation directly when the host says so", async () => {
    const all = await load({ direct: true });
    const none = await load();

    expect(all.tools.every((tool) => tool.direct === true)).toBe(true);
    expect(none.tools.every((tool) => tool.direct === undefined)).toBe(true);
  });

  it("lets the model call directly only the operations the host names", async () => {
    const { tools } = await load({ direct: ["list-pets", "GET /pets/{petId}"] });

    expect(tools.filter((tool) => tool.direct).map((tool) => tool.name)).toEqual([
      "petStore.listPets",
      "petStore.getPetsByPetId",
    ]);
  });

  it("warns about operations it cannot call, and about unknown names in effects", async () => {
    const { warnings } = await load({ effects: { listPet: "read" } });

    expect(warnings).toEqual([
      'OpenAPI "petStore": the operation uploadPhoto is not a tool, because its request body is not JSON (content types: image/png).',
      'OpenAPI "petStore": "effects" names operations the document does not have: listPet. Use an operationId or "METHOD /path".',
    ]);
  });

  it("warns about unknown names in direct", async () => {
    const { warnings } = await load({ direct: ["listPet"] });

    expect(warnings).toContain(
      'OpenAPI "petStore": "direct" names operations the document does not have: listPet. Use an operationId or "METHOD /path".',
    );
  });

  it("takes effects from the host, then x-lockgate-effects, then the HTTP method", async () => {
    const { byName } = await load({ effects: { "POST /pets": "read" } });

    expect(byName("petStore.listPets")).toMatchObject({ effects: "read", effectsSource: "hinted" });
    expect(byName("petStore.createPet")).toMatchObject({
      effects: "read",
      effectsSource: "declared",
    });
    expect(byName("petStore.deletePet")).toMatchObject({ effects: "destructive" });
    expect(byName("petStore.archivePet")).toMatchObject({ effects: "destructive" });
  });

  it("counts every undeclared operation as a write when the host does not trust the document", async () => {
    const { tools } = await load({ trustSpec: false, effects: { "list-pets": "read" } });

    expect(tools.map((tool) => [tool.name, tool.effects, tool.effectsSource])).toEqual([
      ["petStore.listPets", "read", "declared"],
      ["petStore.createPet", "write", "assumed"],
      ["petStore.getPetsByPetId", "write", "assumed"],
      ["petStore.deletePet", "write", "assumed"],
      ["petStore.archivePet", "write", "assumed"],
    ]);
  });

  it("describes parameters and the body as one input, with references inlined", async () => {
    const { byName } = await load();

    expect(byName("petStore.createPet").input).toEqual({
      type: "object",
      properties: {
        body: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string" }, tag: { type: "string" } },
        },
      },
      required: ["body"],
      additionalProperties: false,
    });
    expect(byName("petStore.getPetsByPetId").output).toMatchObject({
      properties: {
        tag: { type: ["string", "null"] },
        parent: { description: "Recursive: see #/components/schemas/Pet." },
      },
    });
  });

  it("gives the registry types a script can call", async () => {
    const { tools } = await load();
    const registry = await createRegistry(tools);

    const typings = registry.typings();

    expect(typings).toContain("listPets(input?: {");
    expect(typings).toContain("/** POST /pets */\n    createPet(input: {");
  });

  it("sends the request with the path, the query, the body and the host's headers", async () => {
    const api = fakeApi(() => Response.json({ id: "p1", name: "Rex" }, { status: 201 }));
    const tools = await openapi<{ token: string }>(petStore, {
      fetch: api.fetch,
      headers: ({ context }) => ({ authorization: `Bearer ${context.token}` }),
    }).load();
    const createPet = tools.find((tool) => tool.name === "petStore.createPet");
    const listPets = tools.find((tool) => tool.name === "petStore.listPets");

    const created = await createPet?.invoke(
      { body: { name: "Rex" } },
      callContext({ token: "t-1" }),
    );
    await listPets?.invoke({ limit: 2, tag: ["a", "b"] }, callContext({ token: "t-2" }));

    expect(created).toEqual({ id: "p1", name: "Rex" });
    expect(api.requests).toMatchObject([
      {
        method: "POST",
        url: "https://eu.pets.example.com/v1/pets",
        headers: { authorization: "Bearer t-1", "content-type": "application/json" },
        body: '{"name":"Rex"}',
      },
      {
        method: "GET",
        url: "https://eu.pets.example.com/v1/pets?limit=2&tag=a&tag=b",
        headers: { authorization: "Bearer t-2" },
      },
    ]);
  });

  it("sends the call's idempotency key on writes, unless the host sets the header or turns it off", async () => {
    const load = async (options: OpenApiOptions<undefined>) => {
      const api = fakeApi();
      const tools = await openapi(petStore, { fetch: api.fetch, ...options }).load();
      const call = (name: string, input: object) =>
        tools.find((tool) => tool.name === name)?.invoke(input, callContext(undefined));
      await call("petStore.createPet", { body: { name: "Rex" } });
      await call("petStore.listPets", {});
      return api.requests.map((request) => request.headers["idempotency-key"]);
    };

    expect(await load({})).toEqual(["run/call-1", undefined]);
    expect(await load({ headers: { "IDEMPOTENCY-KEY": "host-key" } })).toEqual([
      "host-key",
      "host-key",
    ]);
    expect(await load({ idempotencyHeader: false })).toEqual([undefined, undefined]);
    expect(await load({ idempotencyHeader: "X-Request-Id" })).toEqual([undefined, undefined]);
  });

  it("encodes path parameters and refuses a call without one", async () => {
    const api = fakeApi();
    const tools = await openapi(petStore, {
      fetch: api.fetch,
      baseUrl: "http://localhost:3000",
    }).load();
    const getPet = tools.find((tool) => tool.name === "petStore.getPetsByPetId");

    await getPet?.invoke({ petId: "a/b" }, callContext(undefined));

    expect(api.requests[0]?.url).toBe("http://localhost:3000/pets/a%2Fb");
    await expect(getPet?.invoke({}, callContext(undefined))).rejects.toThrow(
      'GET /pets/{petId} needs the path parameter "petId".',
    );
  });

  it("throws the status and the start of the body when the API fails", async () => {
    const api = fakeApi(() => new Response('{"error":"not found"}', { status: 404 }));
    const tools = await openapi(petStore, { fetch: api.fetch }).load();
    const deletePet = tools.find((tool) => tool.name === "petStore.deletePet");

    await expect(deletePet?.invoke({ petId: "nope" }, callContext(undefined))).rejects.toThrow(
      'DELETE /pets/{petId} failed with 404: {"error":"not found"}',
    );
  });

  it("returns null for an empty success and text for a body that is not JSON", async () => {
    const replies = [new Response(null, { status: 204 }), new Response("plain", { status: 200 })];
    const api = fakeApi(() => replies.shift() ?? Response.json(null));
    const tools = await openapi(petStore, { fetch: api.fetch }).load();
    const deletePet = tools.find((tool) => tool.name === "petStore.deletePet");

    expect(await deletePet?.invoke({ petId: "1" }, callContext(undefined))).toBeNull();
    expect(await deletePet?.invoke({ petId: "2" }, callContext(undefined))).toBe("plain");
  });

  it("loads only the operations the host includes", async () => {
    const { tools } = await load({ include: (operation) => operation.method === "GET" });

    expect(tools.map((tool) => tool.name)).toEqual([
      "petStore.listPets",
      "petStore.getPetsByPetId",
    ]);
  });

  it("fetches the document from a URL and resolves a relative server against it", async () => {
    const document = { ...petStore, servers: [{ url: "/api" }] };
    const api = fakeApi(() => Response.json(document));
    const tools = await openapi("https://pets.example.com/openapi.json", {
      fetch: api.fetch,
    }).load();
    await tools[0]?.invoke({}, callContext(undefined));

    expect(api.requests.map((request) => request.url)).toEqual([
      "https://pets.example.com/openapi.json",
      "https://pets.example.com/api/pets",
    ]);
  });

  it("refuses a Swagger 2.0 document", async () => {
    const swagger = { swagger: "2.0" } as unknown as OpenApiDocument;

    await expect(openapi(swagger).load()).rejects.toThrow("Only OpenAPI 3.0 and 3.1 documents");
  });
});
