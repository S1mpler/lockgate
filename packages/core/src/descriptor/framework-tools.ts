import type { JSONSchema } from "../json.js";
import {
  type CallContext,
  type Effects,
  modelFactsOf,
  type ToolDescriptor,
  type ToolExample,
  type ToolSource,
} from "./descriptor.js";
import { scriptNameFor } from "./script-name.js";

/** A tool as an agent framework holds it, read by that framework's adapter. */
export interface FrameworkTool {
  /** The tool's name in the framework, as the host knows it. */
  name: string;
  description: string;
  input: JSONSchema;
  output?: JSONSchema;
  examples?: ToolExample[];
  invoke(input: unknown, ctx: CallContext): Promise<unknown>;
  /** What the model reads of the output when it calls the tool directly. See `ToolDescriptor`. */
  forModel?(output: unknown, input: unknown): unknown;
}

/** A tool the host cannot run, such as one the model's provider runs. */
export interface SkippedTool {
  name: string;
  /** Why, as the rest of the sentence "It was left out because …". */
  reason: string;
}

export interface FrameworkToolsOptions {
  /** The namespace scripts call the tools under: `"app"` gives `codemode.app.getVessel`. */
  namespace: string;
  /**
   * The tools that only read, by the name each has in the framework. A tool that is named
   * neither here nor in `destructive` counts as a write, so the default rules ask a human
   * before it runs.
   */
  reads?: readonly string[];
  /** The tools whose change cannot be undone, by the name each has in the framework. */
  destructive?: readonly string[];
  /** The tools the model may also call directly: all of them, or the ones named. */
  direct?: boolean | readonly string[];
  /** For a tool the model already has outside lockgate with the same input: that tool's name, by the name here. */
  alsoKnownAs?: Record<string, string>;
  /** Lets a script leave out required properties that may be `null`, for every one of these tools. */
  nullMeansUnused?: boolean;
  /** Labels for the output of every one of these tools, for data-flow rules. */
  labels?: readonly string[];
  /**
   * Receives what the host should fix after the tools load: names in the options that match
   * no tool, tools whose effect nobody declared, and tools that were left out.
   * Defaults to `console.warn`. Pass `() => {}` to silence it.
   */
  onWarning?: (message: string) => void;
}

export interface FrameworkToolsFound {
  tools: FrameworkTool[];
  skipped?: SkippedTool[];
}

/**
 * A source of tools that an agent framework already holds. Adapters use it for their
 * `from…Tools` function: they read the framework's tools, and this names them,
 * gives each its effect and tells the host what to fix.
 */
export function frameworkTools(
  framework: string,
  find: () => FrameworkToolsFound | Promise<FrameworkToolsFound>,
  options: FrameworkToolsOptions,
): ToolSource {
  return {
    name: options.namespace,
    async load() {
      const { tools, skipped = [] } = await find();
      const origin = `${framework} tools "${options.namespace}"`;
      const warn = options.onWarning ?? warnOnConsole;
      for (const warning of warningsOf(origin, tools, skipped, options)) warn(warning);
      return tools.map((tool) => descriptorOf(tool, options));
    },
  };
}

function descriptorOf(tool: FrameworkTool, options: FrameworkToolsOptions): ToolDescriptor {
  const declared = declaredEffect(tool.name, options);
  return {
    name: scriptNameFor(options.namespace, tool.name),
    description: tool.description,
    input: tool.input,
    ...(tool.output !== undefined && { output: tool.output, outputSource: "declared" as const }),
    effects: declared ?? "write",
    effectsSource: declared === undefined ? "assumed" : "declared",
    ...(tool.examples && { examples: tool.examples }),
    ...(options.labels && { labels: options.labels }),
    invoke: tool.invoke,
    ...(tool.forModel && { forModel: tool.forModel }),
    ...modelFactsOf({
      direct: isNamed(options.direct, tool.name) || undefined,
      alsoKnownAs: options.alsoKnownAs?.[tool.name],
      nullMeansUnused: options.nullMeansUnused,
    }),
  };
}

function declaredEffect(name: string, options: FrameworkToolsOptions): Effects | undefined {
  if (options.destructive?.includes(name)) return "destructive";
  if (options.reads?.includes(name)) return "read";
  return undefined;
}

function isNamed(selection: boolean | readonly string[] | undefined, name: string): boolean {
  return typeof selection === "boolean" ? selection : (selection?.includes(name) ?? false);
}

const NAMING_OPTIONS = ["reads", "destructive", "direct", "alsoKnownAs"] as const;

function namesIn(
  option: (typeof NAMING_OPTIONS)[number],
  options: FrameworkToolsOptions,
): string[] {
  const value = options[option];
  if (value === undefined || typeof value === "boolean") return [];
  return Array.isArray(value) ? [...value] : Object.keys(value);
}

function warningsOf(
  origin: string,
  tools: FrameworkTool[],
  skipped: SkippedTool[],
  options: FrameworkToolsOptions,
): string[] {
  return [
    unknownToolNames(origin, tools, options),
    assumedEffects(origin, tools, options),
    leftOut(origin, skipped),
  ].filter((warning): warning is string => warning !== undefined);
}

function unknownToolNames(
  origin: string,
  tools: FrameworkTool[],
  options: FrameworkToolsOptions,
): string | undefined {
  const names = new Set(tools.map((tool) => tool.name));
  const unknown = NAMING_OPTIONS.flatMap((option) =>
    namesIn(option, options)
      .filter((name) => !names.has(name))
      .map((name) => `${name} (in "${option}")`),
  );
  if (unknown.length === 0) return undefined;
  return `${origin}: the options name tools that are not there: ${unknown.join(", ")}. The tools are: ${listNames([...names])}.`;
}

function assumedEffects(
  origin: string,
  tools: FrameworkTool[],
  options: FrameworkToolsOptions,
): string | undefined {
  const assumed = tools
    .filter((tool) => declaredEffect(tool.name, options) === undefined)
    .map((tool) => tool.name);
  if (assumed.length === 0) return undefined;
  return `${origin}: ${assumed.length} of ${tools.length} tools have no declared effect and count as "write", so the default rules ask a human before each: ${listNames(assumed)}. Name the ones that only read in "reads".`;
}

function leftOut(origin: string, skipped: SkippedTool[]): string | undefined {
  if (skipped.length === 0) return undefined;
  const reasons = skipped.map((tool) => `${tool.name} (${tool.reason})`);
  const count = skipped.length === 1 ? "1 tool was" : `${skipped.length} tools were`;
  return `${origin}: ${count} left out, because the host cannot run ${skipped.length === 1 ? "it" : "them"}: ${reasons.join(", ")}.`;
}

const LISTED_NAMES = 10;

function listNames(names: ReadonlyArray<string>): string {
  const shown = names.slice(0, LISTED_NAMES).join(", ");
  const more = names.length - LISTED_NAMES;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

function warnOnConsole(message: string): void {
  // biome-ignore lint/suspicious/noConsole: a warning the host has not chosen a place for
  console.warn(`[lockgate] ${message}`);
}
