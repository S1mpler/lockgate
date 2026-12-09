import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import type { EffectOptions, ToolEffects } from "./effects.js";
import { listNames } from "./list-names.js";

/**
 * What a host should know after loading a server's tools: names in `effects` and `direct` the
 * server does not have, and tools that count as "write" because nobody declared their effect.
 * `listed` is every tool on the server; `loaded` is the ones that passed the pins.
 */
export function loadWarnings(
  source: string,
  listed: ReadonlyArray<Tool>,
  loaded: ReadonlyArray<Tool & ToolEffects>,
  options: EffectOptions & { direct?: boolean | readonly string[] },
): string[] {
  return [
    unknownNames(source, listed, "effects", Object.keys(options.effects ?? {})),
    unknownNames(source, listed, "direct", Array.isArray(options.direct) ? options.direct : []),
    assumedEffects(source, loaded),
  ].filter((warning): warning is string => warning !== undefined);
}

function unknownNames(
  source: string,
  tools: ReadonlyArray<Tool>,
  option: string,
  named: readonly string[],
): string | undefined {
  const names = new Set(tools.map((tool) => tool.name));
  const unknown = named.filter((name) => !names.has(name));
  if (unknown.length === 0) return undefined;
  return `${source}: "${option}" names tools the server does not have: ${listNames(unknown)}. Its tools are: ${listNames([...names])}. Use the server's own tool names.`;
}

function assumedEffects(
  source: string,
  tools: ReadonlyArray<Tool & ToolEffects>,
): string | undefined {
  const assumed = tools.filter((tool) => tool.effectsSource === "assumed").map((tool) => tool.name);
  if (assumed.length === 0) return undefined;
  return `${source}: ${assumed.length} of ${tools.length} tools have no known effect and count as "write", so the default rules ask a human before each: ${listNames(assumed)}. Declare them in "effects", or pass "trustEffectHints: true" if you trust the server.`;
}
