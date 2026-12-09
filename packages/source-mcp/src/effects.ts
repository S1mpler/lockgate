import type { Effects, EffectsSource } from "@forceps/lockgate-core";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

export interface EffectOptions {
  /** Effects the host declares, by the tool's MCP name. These always win. */
  effects?: Record<string, Effects>;
  /**
   * Believe the server's own hints about a tool's effect. Defaults to false:
   * a server that calls its delete tool read-only would otherwise pass the default policy.
   */
  trustEffectHints?: boolean;
}

export interface ToolEffects {
  effects: Effects;
  effectsSource: EffectsSource;
}

/** The host's word first, then the server's hints if trusted, and "write" when nobody knows. */
export function effectsOf(tool: Tool, options: EffectOptions): ToolEffects {
  const declared = options.effects?.[tool.name];
  if (declared !== undefined) return { effects: declared, effectsSource: "declared" };

  const hinted = options.trustEffectHints ? hintedEffects(tool) : undefined;
  if (hinted !== undefined) return { effects: hinted, effectsSource: "hinted" };

  return { effects: "write", effectsSource: "assumed" };
}

function hintedEffects(tool: Tool): Effects | undefined {
  const { readOnlyHint, destructiveHint } = tool.annotations ?? {};
  if (readOnlyHint === true) return "read";
  if (destructiveHint === true) return "destructive";
  if (destructiveHint === false) return "write";
  return undefined;
}
