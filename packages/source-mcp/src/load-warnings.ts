import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import type { EffectOptions, ToolEffects } from "./effects.js";
import { listNames } from "./list-names.js";

/**
 * What a host should know after loading a server's tools: names in `effects` the server
 * does not have, and tools that count as "write" because nobody declared their effect.
 * `listed` is every tool on the server; `loaded` is the ones that passed the pins.
 */
export function loadWarnings(
  source: string,
  listed: ReadonlyArray<Tool>,
  loaded: ReadonlyArray<Tool & ToolEffects>,
  options: EffectOptions,
): string[] {
  return [unknownEffectNames(source, listed, options), assumedEffects(source, loaded)].filter(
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
  return `${source}: "effects" names tools the server does not have: ${listNames(unknown)}. Its tools are: ${listNames([...names])}. Use the server's own tool names.`;
}

function assumedEffects(
  source: string,
  tools: ReadonlyArray<Tool & ToolEffects>,
): string | undefined {
  const assumed = tools.filter((tool) => tool.effectsSource === "assumed").map((tool) => tool.name);
  if (assumed.length === 0) return undefined;
  return `${source}: ${assumed.length} of ${tools.length} tools have no known effect and count as "write", so the default policy asks a human before each: ${listNames(assumed)}. Declare them in "effects", or pass "trustEffectHints: true" if you trust the server.`;
}
