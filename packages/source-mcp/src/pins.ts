import { createHash } from "node:crypto";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { listNames } from "./list-names.js";

/** A pin for each tool, by the tool's MCP name. A pin is a hash such as `sha256:3f1a…`. */
export type ToolPins = Record<string, string>;

export interface PinCheck<T extends Tool> {
  /** The tools whose pin matches. Only these load. */
  pinned: T[];
  /** What the host should review: changed, new and missing tools. */
  warnings: string[];
}

/**
 * The pin of a tool: a hash of everything the model and the policy read from it.
 * The order of keys does not change the pin.
 */
export function pinOf(tool: Tool): string {
  const pinned = {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    outputSchema: tool.outputSchema,
    annotations: tool.annotations,
  };
  return `sha256:${createHash("sha256").update(canonicalJson(pinned)).digest("hex")}`;
}

/** The pins of all the tools, ready to save next to the host's code. */
export function pinsOf(tools: ReadonlyArray<Tool>): ToolPins {
  return Object.fromEntries(tools.map((tool) => [tool.name, pinOf(tool)]));
}

/**
 * Keeps only the tools whose pin matches. A tool that changed since it was pinned,
 * or that has no pin, does not load: a server must not change what a tool claims
 * to do without the host noticing.
 */
export function checkPins<T extends Tool>(
  source: string,
  tools: ReadonlyArray<T>,
  pins: ToolPins,
): PinCheck<T> {
  const changed: string[] = [];
  const unpinned: string[] = [];
  const pinned: T[] = [];
  for (const tool of tools) {
    const expected = pins[tool.name];
    const actual = pinOf(tool);
    if (expected === undefined) unpinned.push(tool.name);
    else if (expected !== actual) changed.push(`${tool.name} (pinned ${expected}, now ${actual})`);
    else pinned.push(tool);
  }
  const names = new Set(tools.map((tool) => tool.name));
  const missing = Object.keys(pins).filter((name) => !names.has(name));

  const warnings: string[] = [];
  if (changed.length > 0) {
    warnings.push(
      `${source}: ${count(changed, "tool")} changed since the pin and did not load: ${listNames(changed)}. Review the change on the server, then update the pin.`,
    );
  }
  if (unpinned.length > 0) {
    warnings.push(
      `${source}: ${count(unpinned, "tool")} without a pin did not load: ${listNames(unpinned)}. Review the new tools, then add their pins from \`pins()\`.`,
    );
  }
  if (missing.length > 0) {
    warnings.push(
      `${source}: "pins" names tools the server does not have: ${listNames(missing)}. Remove the pins, or check the server.`,
    );
  }
  return { pinned, warnings };
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    isPlainObject(nested) ? Object.fromEntries(Object.entries(nested).sort(byKey)) : nested,
  );
}

function byKey([a]: [string, unknown], [b]: [string, unknown]): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(names: ReadonlyArray<string>, noun: string): string {
  return `${names.length} ${noun}${names.length === 1 ? "" : "s"}`;
}
