import type { JSONSchema } from "@forceps/lockgate-core";
import { BODY, type Endpoint } from "./endpoints.js";

const ERROR_BODY_LIMIT = 500;

/** What a script passes: every parameter by name, and the request body as `body`. */
export function inputSchemaOf(endpoint: Endpoint): JSONSchema {
  const properties: Record<string, JSONSchema> = {};
  const required: string[] = [];
  for (const parameter of endpoint.parameters) {
    const schema = typeof parameter.schema === "object" ? parameter.schema : {};
    properties[parameter.name] = withDescription(schema as JSONSchema, parameter.description);
    if (parameter.required === true || parameter.in === "path") required.push(parameter.name);
  }
  if (endpoint.body !== undefined) {
    properties[BODY] = withDescription(endpoint.body.schema, endpoint.body.description);
    if (endpoint.body.required) required.push(BODY);
  }
  return {
    type: "object",
    properties,
    ...(required.length > 0 && { required }),
    additionalProperties: false,
  };
}

/** The HTTP request for one call. Throws a message the model can act on when the input is wrong. */
export function requestFor(
  endpoint: Endpoint,
  baseUrl: string,
  input: unknown,
  headers: Record<string, string>,
): Request {
  const values = isRecord(input) ? input : {};
  const url = new URL(baseUrl.replace(/\/+$/, "") + pathWith(endpoint, values));
  const requestHeaders = new Headers({ accept: "application/json", ...headers });

  for (const parameter of endpoint.parameters) {
    const value = values[parameter.name];
    if (value === undefined || value === null) continue;
    if (parameter.in === "query") appendQuery(url.searchParams, parameter.name, value);
    if (parameter.in === "header") requestHeaders.set(parameter.name, textOf(value));
  }

  const hasBody = endpoint.body !== undefined && values[BODY] !== undefined;
  if (hasBody) requestHeaders.set("content-type", endpoint.body?.contentType ?? "application/json");
  return new Request(url, {
    method: endpoint.method.toUpperCase(),
    headers: requestHeaders,
    ...(hasBody && { body: JSON.stringify(values[BODY]) }),
  });
}

/** The parsed body of a success. A failure throws with the status and the start of the body. */
export async function outputOfResponse(endpoint: Endpoint, response: Response): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) {
    const excerpt = text.length > ERROR_BODY_LIMIT ? `${text.slice(0, ERROR_BODY_LIMIT)}…` : text;
    throw new Error(
      `${endpoint.method.toUpperCase()} ${endpoint.path} failed with ${response.status}${excerpt ? `: ${excerpt}` : "."}`,
    );
  }
  if (text === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function pathWith(endpoint: Endpoint, values: Record<string, unknown>): string {
  return endpoint.path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined || value === null) {
      throw new Error(`${endpoint.key} needs the path parameter "${name}".`);
    }
    return encodeURIComponent(textOf(value));
  });
}

function appendQuery(search: URLSearchParams, name: string, value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) search.append(name, textOf(item));
  } else {
    search.append(name, textOf(value));
  }
}

function textOf(value: unknown): string {
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function withDescription(schema: JSONSchema, description: string | undefined): JSONSchema {
  if (description === undefined || typeof schema === "boolean") return schema;
  return { ...schema, description: schema.description ?? description };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
