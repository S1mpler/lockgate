import type { Effects, EffectsSource } from "@forceps/lockgate-core";
import type { HttpMethod } from "./document.js";
import type { Endpoint } from "./endpoints.js";

export interface EffectOptions {
  /**
   * Effects the host declares, by `operationId` or by "METHOD /path" such as `"POST /refunds"`.
   * These always win.
   */
  effects?: Record<string, Effects>;
  /**
   * Believe the document about an operation's effect. Defaults to true:
   * `x-lockgate-effects` on the operation first, then the HTTP method. GET, HEAD and OPTIONS
   * read, DELETE is destructive, and the rest write. Pass false for a document you do not
   * control, and every undeclared operation counts as a write.
   */
  trustSpec?: boolean;
}

export interface ToolEffects {
  effects: Effects;
  effectsSource: EffectsSource;
}

const METHOD_EFFECTS: Record<HttpMethod, Effects> = {
  get: "read",
  head: "read",
  options: "read",
  post: "write",
  put: "write",
  patch: "write",
  delete: "destructive",
};

/** The host's word first, then the document if trusted, and "write" when nobody knows. */
export function effectsOf(endpoint: Endpoint, options: EffectOptions): ToolEffects {
  const declared = declaredEffects(endpoint, options);
  if (declared !== undefined) return { effects: declared, effectsSource: "declared" };
  if (options.trustSpec === false) return { effects: "write", effectsSource: "assumed" };
  return {
    effects: endpoint.effectsInSpec ?? METHOD_EFFECTS[endpoint.method],
    effectsSource: "hinted",
  };
}

/** Every name a host may use for an endpoint in `effects`. */
export function namesOf(endpoint: Endpoint): string[] {
  const route = `${endpoint.method.toUpperCase()} ${endpoint.path}`;
  return endpoint.operationId === undefined ? [route] : [endpoint.operationId, route];
}

function declaredEffects(endpoint: Endpoint, options: EffectOptions): Effects | undefined {
  for (const name of namesOf(endpoint)) {
    const effects = options.effects?.[name];
    if (effects !== undefined) return effects;
  }
  return undefined;
}
