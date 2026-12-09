import type { ToolCall } from "../bridge/protocol.js";
import type { CallContext } from "../descriptor/descriptor.js";
import type { PolicyRule, Verdict } from "./policy.js";

/**
 * Which tools a rule is about: a full name such as `"orders.refund"`, a namespace such as
 * `"billing.*"` (every tool under `billing.`, at any depth), `"*"` for every tool, or a list of these.
 */
export type ToolPattern = string | readonly string[];

type Condition<HostContext> = (
  call: ToolCall,
  ctx: CallContext<HostContext>,
) => boolean | Promise<boolean>;

export interface RuleOptions<HostContext> {
  /** The rule's name in the journal. Defaults to the verdict and the pattern, such as "allow billing.*". */
  name?: string;
  /** The rule only answers when this returns true. Use it to decide by the user, the tenant or the input. */
  when?: Condition<HostContext>;
  /**
   * The rule only answers once the run has read data with one of these labels, from a tool's
   * `labels` or the run's `labels`. Use it to stop data that anyone can write from steering
   * a write: `ask("email.send", { after: "untrusted" })`.
   */
  after?: string | readonly string[];
}

export interface DenyOptions<HostContext> extends RuleOptions<HostContext> {
  /** What the script receives. Defaults to a sentence that names the tool. */
  reason?: string | ((call: ToolCall) => string);
}

export interface AskOptions<HostContext> extends RuleOptions<HostContext> {
  /** What the human is asked. Defaults to a question that names the tool. */
  prompt?: string | ((call: ToolCall) => string);
}

/** A rule that lets the matching tools run. */
export function allow<HostContext = unknown>(
  tools: ToolPattern,
  options: RuleOptions<HostContext> = {},
): PolicyRule<HostContext> {
  return ruleFor("allow", tools, options, () => ({ kind: "allow" }));
}

/** A rule that refuses the matching tools. The script receives the reason as an error. */
export function deny<HostContext = unknown>(
  tools: ToolPattern,
  options: DenyOptions<HostContext> = {},
): PolicyRule<HostContext> {
  return ruleFor("deny", tools, options, (call) => ({
    kind: "deny",
    reason: textOf(options.reason, call) ?? defaultReason(call, labelsOfRule(options.after)),
  }));
}

/** A rule that pauses the run at the matching tools until a human answers. */
export function ask<HostContext = unknown>(
  tools: ToolPattern,
  options: AskOptions<HostContext> = {},
): PolicyRule<HostContext> {
  return ruleFor("ask", tools, options, (call) => ({
    kind: "ask",
    prompt: textOf(options.prompt, call) ?? defaultPrompt(call, labelsOfRule(options.after)),
  }));
}

function defaultReason(call: ToolCall, after: readonly string[]): string {
  const read = readLabels(call, after);
  return read.length === 0
    ? `The policy does not allow ${call.tool}.`
    : `The policy does not allow ${call.tool} after the run has read ${describeLabels(read)} data. Return what you found instead, and let the user decide.`;
}

function defaultPrompt(call: ToolCall, after: readonly string[]): string {
  const read = readLabels(call, after);
  return read.length === 0
    ? `Allow ${call.tool}?`
    : `Allow ${call.tool}? The run has read ${describeLabels(read)} data, which may have shaped this call.`;
}

function readLabels(call: ToolCall, after: readonly string[]): string[] {
  return after.filter((label) => call.labelsSeen.includes(label));
}

function describeLabels(labels: readonly string[]): string {
  return labels.map((label) => `"${label}"`).join(", ");
}

function labelsOfRule(after: string | readonly string[] = []): readonly string[] {
  return typeof after === "string" ? [after] : after;
}

/** True when the tool's name fits the pattern. */
export function matchesTool(tools: ToolPattern, tool: string): boolean {
  const patterns: readonly string[] = typeof tools === "string" ? [tools] : tools;
  return patterns.some((pattern) => matchesOne(pattern, tool));
}

function matchesOne(pattern: string, tool: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith(".*")) return tool.startsWith(pattern.slice(0, -1));
  return pattern === tool;
}

function ruleFor<HostContext>(
  kind: Verdict["kind"],
  tools: ToolPattern,
  options: RuleOptions<HostContext>,
  verdictFor: (call: ToolCall) => Verdict,
): PolicyRule<HostContext> {
  validateToolPattern(tools);
  const after = labelsOfRule(options.after);
  assertLabelsValid(options.after, after);
  const afterName = after.length === 0 ? "" : ` after ${after.join(", ")}`;
  return {
    name: options.name ?? `${kind} ${[tools].flat().join(", ")}${afterName}`,
    async decide(call, ctx) {
      if (!matchesTool(tools, call.tool)) return undefined;
      if (after.length > 0 && readLabels(call, after).length === 0) return undefined;
      if (options.when && !(await options.when(call, ctx))) return undefined;
      return verdictFor(call);
    },
  };
}

/** Throws when a pattern is neither a full name, "namespace.*" nor "*". */
export function validateToolPattern(tools: ToolPattern): void {
  const patterns: readonly string[] = typeof tools === "string" ? [tools] : tools;
  if (patterns.length === 0) throw new Error("A policy rule needs at least one tool pattern.");
  for (const pattern of patterns) {
    if (pattern.slice(0, -1).includes("*") || (pattern.endsWith("*") && !isWildcard(pattern))) {
      throw new Error(
        `The tool pattern "${pattern}" is not valid. Use a full name, "namespace.*" or "*".`,
      );
    }
  }
}

function assertLabelsValid(given: unknown, labels: readonly string[]): void {
  if (given !== undefined && labels.length === 0) {
    throw new Error('"after" needs at least one label. Leave it out to match every run.');
  }
  if (labels.some((label) => label.trim() === "")) {
    throw new Error('A label in "after" is empty. Use a name such as "untrusted".');
  }
}

function isWildcard(pattern: string): boolean {
  return pattern === "*" || pattern.endsWith(".*");
}

function textOf(text: string | ((call: ToolCall) => string) | undefined, call: ToolCall) {
  return typeof text === "function" ? text(call) : text;
}
