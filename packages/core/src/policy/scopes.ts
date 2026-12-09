import type { ToolCall } from "../bridge/protocol.js";
import type { CallContext, Effects } from "../descriptor/descriptor.js";
import type { PolicyRule } from "./policy.js";
import { matchesTool, validateToolPattern } from "./rules.js";

type Scopes = string | readonly string[];

/** Which scopes a tool call needs. A call needs the scopes of every entry that matches it. */
export interface ScopeRequirements {
  /** By tool pattern, as in `allow`: a full name, `"namespace.*"` or `"*"`. */
  tools?: Record<string, Scopes>;
  /** By the tool's effect. */
  effects?: Partial<Record<Effects, Scopes>>;
}

export interface RequireScopesOptions<HostContext> {
  /** The scopes the caller holds, usually those of the OAuth access token in the host context. */
  granted: (ctx: CallContext<HostContext>) => readonly string[] | undefined;
  /** The rule's name in the journal. Defaults to "require-scopes". */
  name?: string;
}

/**
 * A rule that refuses a tool call when the caller lacks a scope it needs, and a call that no
 * requirement covers. When the caller holds every scope, the rule has no opinion, so the rules
 * after it still decide: put it first, then allow, ask or deny as usual.
 */
export function requireScopes<HostContext = unknown>(
  required: ScopeRequirements,
  options: RequireScopesOptions<HostContext>,
): PolicyRule<HostContext> {
  for (const pattern of Object.keys(required.tools ?? {})) validateToolPattern(pattern);

  return {
    name: options.name ?? "require-scopes",
    decide(call, ctx) {
      const needed = scopesNeeded(required, call);
      if (needed === undefined) {
        return {
          kind: "deny",
          reason: `No scope is required for ${call.tool}, so no caller may use it. Add it to requireScopes.`,
        };
      }
      const granted = new Set(options.granted(ctx) ?? []);
      const missing = needed.filter((scope) => !granted.has(scope));
      if (missing.length === 0) return undefined;
      return {
        kind: "deny",
        reason: `${call.tool} needs the ${plural(missing, "scope")} ${missing.map(quoted).join(", ")}, which the caller does not have.`,
      };
    },
  };
}

/** Every scope the call needs, or nothing when no requirement covers it. */
function scopesNeeded(required: ScopeRequirements, call: ToolCall): string[] | undefined {
  const matched: Scopes[] = Object.entries(required.tools ?? {})
    .filter(([pattern]) => matchesTool(pattern, call.tool))
    .map(([, scopes]) => scopes);
  const byEffect = required.effects?.[call.effects];
  if (byEffect !== undefined) matched.push(byEffect);
  if (matched.length === 0) return undefined;
  return [...new Set(matched.flat())];
}

function plural(items: unknown[], word: string): string {
  return items.length === 1 ? word : `${word}s`;
}

function quoted(scope: string): string {
  return `"${scope}"`;
}
