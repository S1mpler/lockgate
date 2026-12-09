import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import type { EffectOptions, ToolEffects } from "./effects.js";

const LISTED_NAMES = 10;

/**
 * What a host should know after loading a server's tools: names in `effects` the server
 * does not have, and tools that count as "write" because nobody declared their effect.
 */
export function loadWarnings(
  source: string,
  tools: ReadonlyArray<Tool & ToolEffects>,
  options: EffectOptions,
): string[] {
  return [unknownEffectNames(source, tools, options), assumedEffects(source, tools)].filter(
    (warning): warning is string => warning !== undefined,
  );
}

function unknownEffectNames(
  source: string,
  tools: ReadonlyArray<Tool>,
  options: EffectOptions,
): string | undefined {
  const names = new Set(tools.map((tool) => tool.name));
  const unknown = Object.keys(options.effects ?? {}).filter((name) => !names.has(name));
  if (unknown.length === 0) return undefined;
  return `${source}: "effects" names tools the server does not have: ${list(unknown)}. Its tools are: ${list([...names])}. Use the server's own tool names.`;
}

function assumedEffects(
  source: string,
  tools: ReadonlyArray<Tool & ToolEffects>,
): string | undefined {
  const assumed = tools.filter((tool) => tool.effectsSource === "assumed").map((tool) => tool.name);
  if (assumed.length === 0) return undefined;
  return `${source}: ${assumed.length} of ${tools.length} tools have no known effect and count as "write", so the default policy asks a human before each: ${list(assumed)}. Declare them in "effects", or pass "trustEffectHints: true" if you trust the server.`;
}

function list(names: string[]): string {
  const shown = names.slice(0, LISTED_NAMES).join(", ");
  const more = names.length - LISTED_NAMES;
  return more > 0 ? `${shown} and ${more} more` : shown;
}
