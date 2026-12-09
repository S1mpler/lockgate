/** The parts of an OpenAPI 3.0 or 3.1 document that lockgate reads. */
export interface OpenApiDocument {
  openapi: string;
  info?: { title?: string };
  servers?: ServerObject[];
  paths?: Record<string, PathItem | undefined>;
  components?: Record<string, unknown>;
}

export interface ServerObject {
  url: string;
  variables?: Record<string, { default: string }>;
}

export const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch"] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export type PathItem = Partial<Record<HttpMethod, Operation>> & {
  parameters?: Array<Parameter | Reference>;
};

export interface Operation {
  operationId?: string;
  summary?: string;
  description?: string;
  deprecated?: boolean;
  parameters?: Array<Parameter | Reference>;
  requestBody?: RequestBody | Reference;
  responses?: Record<string, ResponseObject | Reference>;
  /** Read by lockgate: what the operation does, "read", "write" or "destructive". */
  "x-lockgate-effects"?: string;
  [extension: `x-${string}`]: unknown;
}

export interface Parameter {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  required?: boolean;
  description?: string;
  schema?: unknown;
}

export interface RequestBody {
  required?: boolean;
  description?: string;
  content?: Record<string, { schema?: unknown }>;
}

export interface ResponseObject {
  description?: string;
  content?: Record<string, { schema?: unknown }>;
}

export interface Reference {
  $ref: string;
}

/** Reads a document the host passed, or fetches it from a URL. Only JSON: parse YAML yourself. */
export async function loadDocument(
  spec: OpenApiDocument | string | URL,
  fetchJson: typeof fetch,
): Promise<OpenApiDocument> {
  const document = isLocation(spec) ? await fetchDocument(new URL(spec), fetchJson) : spec;
  assertOpenApi3(document);
  return document;
}

function isLocation(spec: OpenApiDocument | string | URL): spec is string | URL {
  return typeof spec === "string" || spec instanceof URL;
}

async function fetchDocument(url: URL, fetchJson: typeof fetch): Promise<unknown> {
  const response = await fetchJson(url, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`Fetching the OpenAPI document ${url} failed with ${response.status}.`);
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `The OpenAPI document at ${url} is not JSON. Parse YAML yourself and pass the object.`,
    );
  }
}

function assertOpenApi3(document: unknown): asserts document is OpenApiDocument {
  const version = (document as { openapi?: unknown } | null)?.openapi;
  if (typeof version !== "string" || !version.startsWith("3.")) {
    throw new Error(
      "Only OpenAPI 3.0 and 3.1 documents are supported. Convert a Swagger 2.0 document first.",
    );
  }
}
