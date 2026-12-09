import type { CallContext, Effects, ToolDescriptor, ToolSource } from "@forceps/lockgate-core";
import { loadDocument, type OpenApiDocument, type ServerObject } from "./document.js";
import { type EffectOptions, effectsOf, namesOf } from "./effects.js";
import { type Endpoint, endpointsOf, type SkippedOperation } from "./endpoints.js";
import { inputSchemaOf, outputOfResponse, requestFor } from "./request.js";
import { identifierFrom, toolNameFor } from "./tool-name.js";

type HeaderMap = Record<string, string>;

/** An operation as `include` sees it. */
export interface OperationInfo {
  /** Upper case, such as "GET". */
  method: string;
  /** As written in the document, such as "/pets/{petId}". */
  path: string;
  operationId?: string;
}

export interface OpenApiOptions<HostContext = unknown> extends EffectOptions {
  /** The namespace scripts call the operations under. Defaults to the document's title. */
  namespace?: string;
  /** Where requests go. Defaults to the document's first server. */
  baseUrl?: string | URL;
  /**
   * Sent with every request. A function receives the call's context, with the host context of
   * the run, so each user's own token can reach the API. The script never sees these headers.
   */
  headers?: HeaderMap | ((ctx: CallContext<HostContext>) => HeaderMap | Promise<HeaderMap>);
  /**
   * The header that carries the call's `idempotencyKey` on operations that are not reads,
   * so an API that drops repeated writes drops a call that a resumed run makes again.
   * Defaults to `"Idempotency-Key"`. `false` sends none. A header of the same name in
   * `headers` wins.
   */
  idempotencyHeader?: string | false;
  /**
   * The operations the model may also call directly: all of them, or the ones named by
   * `operationId` or by method and path, such as `"GET /invoices"`.
   */
  direct?: boolean | readonly string[];
  /** Which operations become tools. Defaults to all of them. */
  include?: (operation: OperationInfo) => boolean;
  /** Defaults to the global `fetch`. Use it for a proxy, retries or tests. */
  fetch?: typeof fetch;
  /**
   * Receives what the host should know after loading: operations that cannot become tools
   * and names in `effects` the document does not have. Defaults to `console.warn`.
   */
  onWarning?: (message: string) => void;
}

/**
 * Tools from an OpenAPI 3.0 or 3.1 document: one tool per operation. Pass the document as an
 * object, or the URL of its JSON. Requests run in the host with the host's headers.
 */
export function openapi<HostContext = unknown>(
  spec: OpenApiDocument | string | URL,
  options: OpenApiOptions<HostContext> = {},
): ToolSource {
  const fetchFn = options.fetch ?? globalThis.fetch;
  return {
    name: options.namespace ?? String(isLocation(spec) ? spec : (spec.info?.title ?? "openapi")),
    async load() {
      const document = await loadDocument(spec, fetchFn);
      const namespace = options.namespace ?? namespaceOf(document);
      const baseUrl = baseUrlOf(document, spec, options);
      const { endpoints, skipped } = endpointsOf(document);
      const included = endpoints.filter((endpoint) => isIncluded(endpoint, options));

      const warn = options.onWarning ?? warnOnConsole;
      for (const warning of loadWarnings(namespace, endpoints, skipped, options)) warn(warning);

      return included.map((endpoint) =>
        descriptorOf(endpoint, { namespace, baseUrl, fetchFn, options }),
      );
    },
  };
}

interface Target<HostContext> {
  namespace: string;
  baseUrl: string;
  fetchFn: typeof fetch;
  options: OpenApiOptions<HostContext>;
}

function descriptorOf<HostContext>(
  endpoint: Endpoint,
  { namespace, baseUrl, fetchFn, options }: Target<HostContext>,
): ToolDescriptor {
  const toolEffects = effectsOf(endpoint, options);
  return {
    name: toolNameFor(namespace, endpoint),
    description: endpoint.description,
    input: inputSchemaOf(endpoint),
    ...(endpoint.output !== undefined && {
      output: endpoint.output,
      outputSource: "declared" as const,
    }),
    ...toolEffects,
    ...(isDirect(options.direct, endpoint) && { direct: true }),
    async invoke(input, ctx) {
      const hostHeaders = await headersFor(options, ctx as CallContext<HostContext>);
      const headers = {
        ...idempotencyHeaderFor(toolEffects.effects, options, ctx, hostHeaders),
        ...hostHeaders,
      };
      const response = await fetchFn(requestFor(endpoint, baseUrl, input, headers), {
        signal: ctx.signal,
      });
      return outputOfResponse(endpoint, response);
    },
  };
}

async function headersFor<HostContext>(
  options: OpenApiOptions<HostContext>,
  ctx: CallContext<HostContext>,
): Promise<HeaderMap> {
  const { headers } = options;
  return typeof headers === "function" ? await headers(ctx) : (headers ?? {});
}

const DEFAULT_IDEMPOTENCY_HEADER = "Idempotency-Key";

function idempotencyHeaderFor<HostContext>(
  effects: Effects,
  options: OpenApiOptions<HostContext>,
  ctx: CallContext,
  hostHeaders: HeaderMap,
): HeaderMap {
  const name = options.idempotencyHeader ?? DEFAULT_IDEMPOTENCY_HEADER;
  if (effects === "read" || name === false) return {};
  const hostSetsIt = Object.keys(hostHeaders).some(
    (header) => header.toLowerCase() === name.toLowerCase(),
  );
  return hostSetsIt ? {} : { [name]: ctx.idempotencyKey };
}

function isIncluded<HostContext>(endpoint: Endpoint, options: OpenApiOptions<HostContext>) {
  if (options.include === undefined) return true;
  return options.include({
    method: endpoint.method.toUpperCase(),
    path: endpoint.path,
    ...(endpoint.operationId !== undefined && { operationId: endpoint.operationId }),
  });
}

function namespaceOf(document: OpenApiDocument): string {
  const title = document.info?.title;
  if (title === undefined) {
    throw new Error("The OpenAPI document has no title. Pass a `namespace` for its operations.");
  }
  return identifierFrom(title);
}

function baseUrlOf<HostContext>(
  document: OpenApiDocument,
  spec: OpenApiDocument | string | URL,
  options: OpenApiOptions<HostContext>,
): string {
  if (options.baseUrl !== undefined) return String(options.baseUrl);
  const [server] = document.servers ?? [];
  if (server === undefined) {
    throw new Error("The OpenAPI document names no server. Pass a `baseUrl`.");
  }
  const url = urlWithVariables(server);
  if (/^https?:\/\//i.test(url)) return url;
  if (isLocation(spec)) return new URL(url, spec).toString();
  throw new Error(`The document's server "${server.url}" is relative. Pass a \`baseUrl\`.`);
}

/** A server URL with each `{variable}` replaced by its default. */
function urlWithVariables(server: ServerObject): string {
  return server.url.replace(/\{([^}]+)\}/g, (match, name: string) => {
    return server.variables?.[name]?.default ?? match;
  });
}

function loadWarnings<HostContext>(
  namespace: string,
  endpoints: Endpoint[],
  skipped: SkippedOperation[],
  options: OpenApiOptions<HostContext>,
): string[] {
  const source = `OpenAPI "${namespace}"`;
  const warnings = skipped.map(
    ({ key, reason }) => `${source}: the operation ${key} is not a tool, because ${reason}.`,
  );
  const names = new Set(endpoints.flatMap(namesOf));
  const named = {
    effects: Object.keys(options.effects ?? {}),
    direct: Array.isArray(options.direct) ? options.direct : [],
  };
  for (const [option, optionNames] of Object.entries(named)) {
    const unknown = optionNames.filter((name) => !names.has(name));
    if (unknown.length > 0) {
      warnings.push(
        `${source}: "${option}" names operations the document does not have: ${unknown.join(", ")}. Use an operationId or "METHOD /path".`,
      );
    }
  }
  return warnings;
}

function isLocation(spec: OpenApiDocument | string | URL): spec is string | URL {
  return typeof spec === "string" || spec instanceof URL;
}

function warnOnConsole(message: string): void {
  // biome-ignore lint/suspicious/noConsole: a host that passes no onWarning reads warnings on the console
  console.warn(`[lockgate] ${message}`);
}

function isDirect(selection: boolean | readonly string[] | undefined, endpoint: Endpoint): boolean {
  if (typeof selection === "boolean") return selection;
  return namesOf(endpoint).some((name) => selection?.includes(name) ?? false);
}
