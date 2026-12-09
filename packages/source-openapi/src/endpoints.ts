import type { Effects, JSONSchema } from "@forceps/lockgate-core";
import {
  HTTP_METHODS,
  type HttpMethod,
  type OpenApiDocument,
  type Operation,
  type Parameter,
  type PathItem,
  type RequestBody,
  type ResponseObject,
} from "./document.js";
import { resolve, toJsonSchema } from "./schema.js";

/** One operation of the API, ready to become a tool. */
export interface Endpoint {
  method: HttpMethod;
  path: string;
  /** The operation's `operationId`, or "GET /pets/{id}" when it has none. Hosts name operations by it. */
  key: string;
  operationId?: string;
  description: string;
  /** Path, query and header parameters. A script passes them by name, next to `body`. */
  parameters: Parameter[];
  body?: JsonBody;
  output?: JSONSchema;
  /** What the document's `x-lockgate-effects` says the operation does. */
  effectsInSpec?: Effects;
}

export interface JsonBody {
  contentType: string;
  required: boolean;
  schema: JSONSchema;
  description?: string;
}

/** An operation that cannot become a tool, and why. */
export interface SkippedOperation {
  key: string;
  reason: string;
}

export const BODY = "body";

const EFFECTS_EXTENSION = "x-lockgate-effects";

export function endpointsOf(document: OpenApiDocument): {
  endpoints: Endpoint[];
  skipped: SkippedOperation[];
} {
  const endpoints: Endpoint[] = [];
  const skipped: SkippedOperation[] = [];
  for (const located of operationsOf(document)) {
    try {
      endpoints.push(endpointOf(document, located));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      skipped.push({ key: located.key, reason });
    }
  }
  return { endpoints, skipped };
}

function operationsOf(document: OpenApiDocument): Located[] {
  return Object.entries(document.paths ?? {}).flatMap(([path, item]) =>
    HTTP_METHODS.flatMap((method) => {
      const operation = item?.[method];
      if (item === undefined || operation === undefined) return [];
      const key = operation.operationId ?? `${method.toUpperCase()} ${path}`;
      return [{ method, path, item, operation, key }];
    }),
  );
}

interface Located {
  method: HttpMethod;
  path: string;
  item: PathItem;
  operation: Operation;
  key: string;
}

function endpointOf(document: OpenApiDocument, located: Located): Endpoint {
  const { method, path, operation, key } = located;
  const parameters = parametersOf(document, located);
  const body =
    operation.requestBody && jsonBodyOf(document, resolve(document, operation.requestBody));
  if (body !== undefined && parameters.some((parameter) => parameter.name === BODY)) {
    throw new Error(`a parameter named "${BODY}" collides with the request body`);
  }
  const output = outputOf(document, operation);
  const effectsInSpec = effectsInSpecOf(operation);
  return {
    method,
    path,
    key,
    ...(operation.operationId !== undefined && { operationId: operation.operationId }),
    description: descriptionOf(operation) || `${method.toUpperCase()} ${path}`,
    parameters,
    ...(body !== undefined && { body }),
    ...(output !== undefined && { output }),
    ...(effectsInSpec !== undefined && { effectsInSpec }),
  };
}

function effectsInSpecOf(operation: Operation): Effects | undefined {
  const value: unknown = Reflect.get(operation, EFFECTS_EXTENSION);
  if (value === undefined) return undefined;
  if (value === "read" || value === "write" || value === "destructive") return value;
  throw new Error(`${EFFECTS_EXTENSION} must be "read", "write" or "destructive"`);
}

/** Path-level parameters, replaced by operation-level ones with the same name and place. */
function parametersOf(document: OpenApiDocument, { item, operation }: Located): Parameter[] {
  const byPlace = new Map<string, Parameter>();
  for (const value of [...(item.parameters ?? []), ...(operation.parameters ?? [])]) {
    const parameter = resolve(document, value);
    byPlace.set(`${parameter.in}:${parameter.name}`, {
      ...parameter,
      ...(parameter.schema !== undefined && { schema: toJsonSchema(document, parameter.schema) }),
    });
  }
  const parameters = [...byPlace.values()];
  const requiredCookie = parameters.find((p) => p.in === "cookie" && p.required === true);
  if (requiredCookie !== undefined) {
    throw new Error(`it needs the cookie "${requiredCookie.name}", which lockgate does not send`);
  }
  assertUniqueNames(parameters.filter((parameter) => parameter.in !== "cookie"));
  return parameters.filter((parameter) => parameter.in !== "cookie");
}

function assertUniqueNames(parameters: Parameter[]): void {
  const seen = new Set<string>();
  for (const { name } of parameters) {
    if (seen.has(name)) throw new Error(`two parameters are named "${name}"`);
    seen.add(name);
  }
}

function jsonBodyOf(document: OpenApiDocument, body: RequestBody): JsonBody {
  const contentType = Object.keys(body.content ?? {}).find(isJson);
  if (contentType === undefined) {
    const types = Object.keys(body.content ?? {}).join(", ") || "none";
    throw new Error(`its request body is not JSON (content types: ${types})`);
  }
  const schema = body.content?.[contentType]?.schema;
  return {
    contentType,
    required: body.required === true,
    schema: schema === undefined ? {} : toJsonSchema(document, schema),
    ...(body.description !== undefined && { description: body.description }),
  };
}

/** The JSON schema of the first success response that has one. */
function outputOf(document: OpenApiDocument, operation: Operation): JSONSchema | undefined {
  const successes = Object.entries(operation.responses ?? {})
    .filter(([status]) => /^2(\d\d|XX)$/i.test(status))
    .sort(([a], [b]) => a.localeCompare(b));
  for (const [, value] of successes) {
    const response = resolve<ResponseObject>(document, value);
    const contentType = Object.keys(response.content ?? {}).find(isJson);
    const schema = contentType && response.content?.[contentType]?.schema;
    if (schema) return toJsonSchema(document, schema);
  }
  return undefined;
}

function descriptionOf(operation: Operation): string {
  const text = [operation.summary, operation.description]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .filter((part, index, parts) => parts.indexOf(part) === index)
    .join("\n\n");
  return operation.deprecated ? `Deprecated. ${text}`.trim() : text;
}

function isJson(contentType: string): boolean {
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return type === "application/json" || type.endsWith("+json");
}
