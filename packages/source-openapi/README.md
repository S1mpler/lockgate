# @forceps/lockgate-source-openapi

Turns an OpenAPI 3.0 or 3.1 document into typed functions a script can call:
one tool per operation. Your existing REST API becomes a lockgate API without
writing a tool by hand.

```ts
import { createRegistry } from "@forceps/lockgate-core";
import { openapi } from "@forceps/lockgate-source-openapi";

const shop = openapi("https://api.example.com/openapi.json", {
  namespace: "shop",
  headers: { authorization: `Bearer ${process.env.SHOP_TOKEN}` },
});

const registry = await createRegistry([shop]);
```

The request runs in your process with your headers. The script never sees them.

## The document

- An object, or the URL of a JSON document. For YAML, parse it yourself and
  pass the object.
- Local references (`#/components/...`) are inlined, so every tool's types stand
  alone. A schema that contains itself is cut at the second level.
- Requests go to `baseUrl`, or else to the document's first server, with
  `{variables}` set to their defaults. A relative server is resolved against the
  document's URL.

## Names

A script calls an operation as `codemode.<namespace>.<name>`.

| In the document            | In the script         |
| -------------------------- | --------------------- |
| `operationId: list-pets`   | `shop.listPets`       |
| `operationId: createPet`   | `shop.createPet`      |
| `GET /pets/{petId}`, no id | `shop.getPetsByPetId` |

The namespace is the document's title unless you pass `namespace`.

## Input and output

The script passes every path, query and header parameter by its name, and the
JSON request body as `body`:

```ts
await codemode.shop.createRefund({ orderId: "o_1", body: { amount: 500 } });
```

The type of the result comes from the first `2xx` response with a JSON schema.
A JSON response is parsed, an empty one is `null`, and anything else is text.
A response that is not `2xx` throws an error with the status and the start of
the body, so the model can fix its call.

Operations lockgate cannot call are left out with a warning: a request body that
is not JSON, or a required cookie.

## Effects

lockgate's default rules allow reads, ask before writes and refuse
destructive tools. An operation's effect comes from, in order:

1. **You**, by `operationId` or by `"METHOD /path"`:

   ```ts
   openapi(spec, { effects: { searchOrders: "read", "POST /orders/{id}/cancel": "destructive" } });
   ```

2. **The document**: `x-lockgate-effects: read | write | destructive` on the
   operation.
3. **The HTTP method**: `GET`, `HEAD` and `OPTIONS` read, `DELETE` is
   destructive, and the rest write.

The last two are the document's claim (`effectsSource: "hinted"`). For a
document you do not control, pass `trustSpec: false`, and every operation you
have not declared counts as a write.

## Each user's own token

`headers` can be a function of the call. It receives the run's host context, so
the API sees the user who asked, and its own permission checks still apply:

```ts
openapi<{ token: string }>(spec, {
  headers: ({ context }) => ({ authorization: `Bearer ${context.token}` }),
});
```

## Repeated writes

Every operation that is not a read sends the call's idempotency key as an
`Idempotency-Key` header. The key stays the same when a resumed run makes the
call again, so an API that drops repeated writes, as many payment APIs do, makes
the change once. Name another header with `idempotencyHeader`, or turn it off
with `idempotencyHeader: false`. A header of the same name in `headers` wins.

## Large APIs

An API with hundreds of operations is too large for one prompt. Use search
mode, `codeTool({ prompt: { discovery: "search" } })`, and the model looks up only the operations
it needs. Or load a part of the API with `include`:

```ts
openapi(spec, { include: ({ method, path }) => method === "GET" || path.startsWith("/orders") });
```

## Serve your API to agents

With `mcpHttpHandler` from `@forceps/lockgate-adapter-mcp`, the API becomes an
MCP server with OAuth that any MCP client can use. See
[the guide](https://github.com/S1mpler/lockgate/blob/main/docs-site/guide/serve-your-api.md)
and [the example](../../examples/openapi-mcp-server.ts).

## Options

| Option              | Default              | What it does                                                  |
| ------------------- | -------------------- | ------------------------------------------------------------- |
| `namespace`         | the document's title | Where the operations are in the script's API                  |
| `baseUrl`           | the first server     | Where requests go                                             |
| `headers`           | none                 | Headers for every request, or a function of the call          |
| `idempotencyHeader` | `"Idempotency-Key"`  | The header of the call's idempotency key on writes            |
| `effects`           | none                 | Effects by `operationId` or `"METHOD /path"`                  |
| `trustSpec`         | `true`               | Take effects from `x-lockgate-effects` and the method         |
| `direct`            | none                 | Operations the model may also call directly: `true`, or names |
| `include`           | every operation      | Which operations become tools                                 |
| `fetch`             | the global `fetch`   | For a proxy, retries or tests                                 |
| `onWarning`         | `console.warn`       | Receives operations left out and unknown names in effects     |
